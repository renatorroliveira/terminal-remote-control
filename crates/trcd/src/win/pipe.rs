//! The daemon's named pipes (P-99, SEC-01, SEC-02): each name is taken by its first instance, refuses remote clients,
//! and has a DACL that allows the user alone; each end checks the other's process token SID before trusting it.

use std::ffi::{OsStr, c_void};
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::AsRawHandle;
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::ptr::null_mut;
use std::sync::OnceLock;
use std::task::{Context, Poll};
use std::time::Duration;

use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
use tokio::net::windows::named_pipe::{ClientOptions, NamedPipeClient, NamedPipeServer, ServerOptions};
use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_PIPE_BUSY, HLOCAL, INVALID_HANDLE_VALUE, LocalFree};
use windows_sys::Win32::Security::Authorization::{
    ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1,
};
use windows_sys::Win32::Security::{PSECURITY_DESCRIPTOR, SECURITY_ATTRIBUTES};
use windows_sys::Win32::Storage::FileSystem::SECURITY_IDENTIFICATION;
use windows_sys::Win32::Storage::FileSystem::{FindClose, FindFirstFileW, FindNextFileW, WIN32_FIND_DATAW};
use windows_sys::Win32::System::Pipes::{GetNamedPipeClientProcessId, GetNamedPipeServerProcessId};

use super::sid::Sid;

/// Where every named pipe lives.
pub const PIPE_NAMESPACE: &str = r"\\.\pipe\";
/// How long a client waits for a busy pipe, between one connection and the server's next instance.
const BUSY_WAIT: Duration = Duration::from_secs(2);
const BUSY_RETRY: Duration = Duration::from_millis(5);
/// Why [`connect`] refused a pipe.
const ANOTHER_ACCOUNT: &str = "another account serves the pipe";

/// A security descriptor whose protected DACL allows the user full access and no one else anything.
struct UserOnly {
    descriptor: PSECURITY_DESCRIPTOR,
}

// SAFETY: the descriptor is only read after it is built, and freed once, on drop.
unsafe impl Send for UserOnly {}
// SAFETY: as above, no thread ever writes it.
unsafe impl Sync for UserOnly {}

impl UserOnly {
    fn new(user: &Sid) -> io::Result<Self> {
        let sddl: Vec<u16> = format!("D:P(A;;GA;;;{user})").encode_utf16().chain(Some(0)).collect();
        let mut descriptor: PSECURITY_DESCRIPTOR = null_mut();
        // SAFETY: `sddl` is NUL-terminated and `descriptor` a valid out-pointer; it is freed on drop.
        let ok = unsafe {
            ConvertStringSecurityDescriptorToSecurityDescriptorW(
                sddl.as_ptr(),
                SDDL_REVISION_1,
                &raw mut descriptor,
                null_mut(),
            )
        };
        if ok == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(Self { descriptor })
    }

    fn attributes(&self) -> SECURITY_ATTRIBUTES {
        SECURITY_ATTRIBUTES {
            nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: self.descriptor,
            bInheritHandle: 0,
        }
    }
}

impl Drop for UserOnly {
    fn drop(&mut self) {
        // SAFETY: the descriptor was allocated by ConvertStringSecurityDescriptorToSecurityDescriptorW.
        unsafe { LocalFree(self.descriptor as HLOCAL) };
    }
}

/// The user this process runs as, read once.
fn own_user() -> io::Result<&'static Sid> {
    static USER: OnceLock<Option<Sid>> = OnceLock::new();
    USER.get_or_init(|| Sid::current().ok())
        .as_ref()
        .ok_or_else(|| io::Error::other("the process token's user could not be read"))
}

/// A pipe server that keeps one instance waiting for the next client.
pub struct PipeListener {
    name: PathBuf,
    security: UserOnly,
    waiting: NamedPipeServer,
}

impl PipeListener {
    /// Takes the pipe `name`, failing when another process already serves it, as binding a socket path that exists
    /// fails. Must run inside a Tokio runtime.
    pub fn bind(name: &Path) -> io::Result<Self> {
        let security = UserOnly::new(own_user()?)?;
        let waiting = create(name, &security, true)?;
        Ok(Self {
            name: name.to_path_buf(),
            security,
            waiting,
        })
    }

    /// Waits for the next client, then leaves a new instance waiting for the one after it. A client that went away
    /// before it was accepted fails this call and leaves a fresh instance waiting.
    pub async fn accept(&mut self) -> io::Result<PipeStream> {
        let connected = self.waiting.connect().await;
        let next = create(&self.name, &self.security, false);
        match (connected, next) {
            (Ok(()), Ok(next)) => Ok(PipeStream::Server(std::mem::replace(&mut self.waiting, next))),
            (Err(error), Ok(next)) => {
                self.waiting = next;
                Err(error)
            }
            (_, Err(error)) => Err(error),
        }
    }
}

fn create(name: &Path, security: &UserOnly, first: bool) -> io::Result<NamedPipeServer> {
    let mut attributes = security.attributes();
    // SAFETY: `attributes` is a valid SECURITY_ATTRIBUTES whose descriptor lives as long as `security`.
    unsafe {
        ServerOptions::new()
            .first_pipe_instance(first)
            .reject_remote_clients(true)
            .create_with_security_attributes_raw(name, (&raw mut attributes).cast::<c_void>())
    }
}

/// Connects to the pipe `name`, waiting while every instance is busy. Fails at once when no process serves it, and
/// with [`io::ErrorKind::PermissionDenied`] when the process serving it runs as another account: the pipe namespace is
/// shared by every account, so another one may have taken a name first, and nothing is sent to it or read from it
/// (SEC-02.2).
pub async fn connect(name: &Path) -> io::Result<PipeStream> {
    let deadline = tokio::time::Instant::now() + BUSY_WAIT;
    loop {
        match ClientOptions::new()
            .security_qos_flags(SECURITY_IDENTIFICATION)
            .open(name)
        {
            Ok(client) => {
                let stream = PipeStream::Client(client);
                if !stream.is_same_user() {
                    return Err(io::Error::new(io::ErrorKind::PermissionDenied, ANOTHER_ACCOUNT));
                }
                return Ok(stream);
            }
            Err(error)
                if error.raw_os_error() == Some(ERROR_PIPE_BUSY as i32) && tokio::time::Instant::now() < deadline =>
            {
                tokio::time::sleep(BUSY_RETRY).await;
            }
            Err(error) => return Err(error),
        }
    }
}

/// Whether some process serves the pipe `name`, without connecting to it.
pub fn is_served(name: &Path) -> bool {
    let wide: Vec<u16> = name.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: `wide` is NUL-terminated; a zero timeout only asks whether the pipe exists.
    let waited = unsafe { windows_sys::Win32::System::Pipes::WaitNamedPipeW(wide.as_ptr(), 1) };
    waited != 0 || io::Error::last_os_error().raw_os_error() != Some(ERROR_FILE_NOT_FOUND as i32)
}

/// One end of a connected pipe: the server's, from [`PipeListener::accept`], or the client's, from [`connect`].
#[derive(Debug)]
pub enum PipeStream {
    /// The server's end.
    Server(NamedPipeServer),
    /// The client's end.
    Client(NamedPipeClient),
}

impl PipeStream {
    /// Splits the stream into a read half and a write half.
    pub fn into_split(self) -> (tokio::io::ReadHalf<Self>, tokio::io::WriteHalf<Self>) {
        tokio::io::split(self)
    }

    /// The process at the other end, as the pipe recorded it when it connected.
    fn peer_process(&self) -> io::Result<u32> {
        let mut pid = 0_u32;
        // SAFETY: the handle is an open pipe and `pid` a valid out-pointer.
        let ok = unsafe {
            match self {
                Self::Server(server) => GetNamedPipeClientProcessId(server.as_raw_handle(), &raw mut pid),
                Self::Client(client) => GetNamedPipeServerProcessId(client.as_raw_handle(), &raw mut pid),
            }
        };
        if ok == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(pid)
    }

    /// Whether the process at the other end runs as the user this process runs as.
    pub fn is_same_user(&self) -> bool {
        let Ok(user) = own_user() else {
            return false;
        };
        self.peer_process()
            .and_then(Sid::of_process)
            .is_ok_and(|peer| peer == *user)
    }
}

impl AsyncRead for PipeStream {
    fn poll_read(self: Pin<&mut Self>, context: &mut Context<'_>, buffer: &mut ReadBuf<'_>) -> Poll<io::Result<()>> {
        match self.get_mut() {
            Self::Server(server) => Pin::new(server).poll_read(context, buffer),
            Self::Client(client) => Pin::new(client).poll_read(context, buffer),
        }
    }
}

impl AsyncWrite for PipeStream {
    fn poll_write(self: Pin<&mut Self>, context: &mut Context<'_>, bytes: &[u8]) -> Poll<io::Result<usize>> {
        match self.get_mut() {
            Self::Server(server) => Pin::new(server).poll_write(context, bytes),
            Self::Client(client) => Pin::new(client).poll_write(context, bytes),
        }
    }

    fn poll_flush(self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<io::Result<()>> {
        match self.get_mut() {
            Self::Server(server) => Pin::new(server).poll_flush(context),
            Self::Client(client) => Pin::new(client).poll_flush(context),
        }
    }

    fn poll_shutdown(self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<io::Result<()>> {
        match self.get_mut() {
            Self::Server(server) => Pin::new(server).poll_shutdown(context),
            Self::Client(client) => Pin::new(client).poll_shutdown(context),
        }
    }
}

/// The names of every pipe whose name starts with `prefix`, under [`PIPE_NAMESPACE`].
pub fn pipes_named(prefix: &str) -> Vec<PathBuf> {
    let pattern: Vec<u16> = OsStr::new(&format!("{PIPE_NAMESPACE}*"))
        .encode_wide()
        .chain(Some(0))
        .collect();
    // SAFETY: WIN32_FIND_DATAW is plain data, filled in by the calls below.
    let mut found: WIN32_FIND_DATAW = unsafe { std::mem::zeroed() };
    // SAFETY: `pattern` is NUL-terminated and `found` a valid out-pointer.
    let search = unsafe { FindFirstFileW(pattern.as_ptr(), &raw mut found) };
    if search == INVALID_HANDLE_VALUE {
        return Vec::new();
    }
    let mut names = Vec::new();
    loop {
        let length = found
            .cFileName
            .iter()
            .position(|&unit| unit == 0)
            .unwrap_or(found.cFileName.len());
        let name = String::from_utf16_lossy(&found.cFileName[..length]);
        if name.starts_with(prefix) {
            names.push(PathBuf::from(format!("{PIPE_NAMESPACE}{name}")));
        }
        // SAFETY: `search` is the open search and `found` a valid out-pointer.
        if unsafe { FindNextFileW(search, &raw mut found) } == 0 {
            break;
        }
    }
    // SAFETY: `search` came from FindFirstFileW and is closed once.
    unsafe { FindClose(search) };
    names
}

#[cfg(test)]
mod tests {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    use super::*;

    fn unique_name(label: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        PathBuf::from(format!(
            r"{PIPE_NAMESPACE}trcd-test-{label}-{}-{nanos}",
            std::process::id()
        ))
    }

    #[tokio::test]
    async fn serves_one_client_after_another_and_checks_both_ends() {
        let name = unique_name("serve");
        let mut listener = PipeListener::bind(&name).unwrap();
        assert!(PipeListener::bind(&name).is_err(), "a second server took the name");
        assert!(is_served(&name));
        assert_eq!(
            pipes_named(name.file_name().unwrap().to_str().unwrap()),
            std::slice::from_ref(&name)
        );
        for round in 0..3_u8 {
            let client = tokio::spawn({
                let name = name.clone();
                async move {
                    let mut stream = connect(&name).await.unwrap();
                    assert!(stream.is_same_user());
                    stream.write_all(&[round]).await.unwrap();
                    let mut echoed = [0_u8; 1];
                    stream.read_exact(&mut echoed).await.unwrap();
                    echoed[0]
                }
            });
            let mut server = listener.accept().await.unwrap();
            assert!(server.is_same_user());
            let mut byte = [0_u8; 1];
            server.read_exact(&mut byte).await.unwrap();
            server.write_all(&byte).await.unwrap();
            assert_eq!(client.await.unwrap(), round);
        }
    }

    /// The RPC endpoint mapper's pipe, which the system serves as Network Service and every user may open: a pipe
    /// another account serves, as one another user took first would be.
    #[tokio::test]
    async fn refuses_a_pipe_another_account_serves() {
        let name = PathBuf::from(format!("{PIPE_NAMESPACE}epmapper"));
        assert!(is_served(&name), "the endpoint mapper's pipe is missing");
        let refused = connect(&name).await.unwrap_err();
        assert_eq!(refused.kind(), io::ErrorKind::PermissionDenied);
        assert_eq!(refused.to_string(), ANOTHER_ACCOUNT);
    }

    #[tokio::test]
    async fn fails_at_once_when_nothing_serves_the_name() {
        let name = unique_name("missing");
        assert!(!is_served(&name));
        let started = std::time::Instant::now();
        assert!(connect(&name).await.is_err());
        assert!(started.elapsed() < Duration::from_secs(1));
    }
}
