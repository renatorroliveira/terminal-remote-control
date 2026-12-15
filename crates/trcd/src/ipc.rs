//! The daemon's private local channels, the same to every caller: Unix sockets bound with mode 0600 on Unix, named
//! pipes with a user-only DACL on Windows (SEC-01, SEC-02). Either way a peer is trusted only once the OS says it runs
//! as the same user, and nothing listens on a network.

use std::io;
use std::path::Path;
use std::time::Duration;

use tokio::time::{Instant, sleep};

/// How long to wait between connection attempts.
const RETRY_INTERVAL: Duration = Duration::from_millis(10);

/// A connected stream to or from a peer.
#[cfg(unix)]
pub type Stream = tokio::net::UnixStream;
/// The read half of a [`Stream`].
#[cfg(unix)]
pub type ReadHalf = tokio::net::unix::OwnedReadHalf;
/// The write half of a [`Stream`].
#[cfg(unix)]
pub type WriteHalf = tokio::net::unix::OwnedWriteHalf;

/// A connected stream to or from a peer.
#[cfg(windows)]
pub type Stream = crate::win::pipe::PipeStream;
/// The read half of a [`Stream`].
#[cfg(windows)]
pub type ReadHalf = tokio::io::ReadHalf<Stream>;
/// The write half of a [`Stream`].
#[cfg(windows)]
pub type WriteHalf = tokio::io::WriteHalf<Stream>;

/// A private endpoint that accepts peers: a socket file or a pipe name.
pub struct Listener {
    #[cfg(unix)]
    inner: tokio::net::UnixListener,
    #[cfg(windows)]
    inner: crate::win::pipe::PipeListener,
}

impl Listener {
    /// Takes `endpoint` with access for the user alone; fails without touching it when something already holds it.
    /// Must run inside a Tokio runtime.
    pub fn bind(endpoint: &Path) -> io::Result<Self> {
        #[cfg(unix)]
        {
            let listener = crate::socket::bind_private(endpoint)?;
            listener.set_nonblocking(true)?;
            Ok(Self {
                inner: tokio::net::UnixListener::from_std(listener)?,
            })
        }
        #[cfg(windows)]
        {
            Ok(Self {
                inner: crate::win::pipe::PipeListener::bind(endpoint)?,
            })
        }
    }

    /// Waits for the next peer. Cancel-safe, so it can sit in a `select!`.
    pub async fn accept(&mut self) -> io::Result<Stream> {
        #[cfg(unix)]
        {
            self.inner.accept().await.map(|(stream, _)| stream)
        }
        #[cfg(windows)]
        {
            self.inner.accept().await
        }
    }
}

/// Connects to `endpoint` once.
pub async fn connect(endpoint: &Path) -> io::Result<Stream> {
    #[cfg(unix)]
    {
        tokio::net::UnixStream::connect(endpoint).await
    }
    #[cfg(windows)]
    {
        crate::win::pipe::connect(endpoint).await
    }
}

/// Connects to `endpoint`, retrying until `timeout` passes, for a server that is still starting.
pub async fn connect_with_retry(endpoint: &Path, timeout: Duration) -> io::Result<Stream> {
    let deadline = Instant::now() + timeout;
    loop {
        match connect(endpoint).await {
            Ok(stream) => return Ok(stream),
            Err(error) if Instant::now() >= deadline => return Err(error),
            Err(_) => sleep(RETRY_INTERVAL).await,
        }
    }
}

/// Whether the process at the other end of `stream` runs as this process's user.
pub fn is_same_user(stream: &Stream) -> bool {
    #[cfg(unix)]
    {
        crate::peer::is_same_user(stream)
    }
    #[cfg(windows)]
    {
        stream.is_same_user()
    }
}

/// Removes what a listener at `endpoint` left behind: a socket file on Unix, nothing on Windows, where a pipe goes
/// away with its last instance.
pub fn remove_endpoint(endpoint: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        match std::fs::remove_file(endpoint) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        }
    }
    #[cfg(windows)]
    {
        let _ = endpoint;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    use super::*;

    fn endpoint(label: &str) -> std::path::PathBuf {
        #[cfg(unix)]
        {
            crate::test_support::temp_dir("ipc").join(format!("{label}.sock"))
        }
        #[cfg(windows)]
        {
            let nanos = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            std::path::PathBuf::from(format!(r"\\.\pipe\trcd-ipc-{label}-{}-{nanos}", std::process::id()))
        }
    }

    #[tokio::test]
    async fn retries_until_the_server_appears_and_trusts_the_same_user() {
        let path = endpoint("late");
        let server_path = path.clone();
        let server = tokio::spawn(async move {
            sleep(Duration::from_millis(100)).await;
            let mut listener = Listener::bind(&server_path).unwrap();
            let mut stream = listener.accept().await.unwrap();
            assert!(is_same_user(&stream));
            let mut byte = [0_u8; 1];
            stream.read_exact(&mut byte).await.unwrap();
            byte[0]
        });
        let mut stream = connect_with_retry(&path, Duration::from_secs(5)).await.unwrap();
        assert!(is_same_user(&stream));
        stream.write_all(&[7]).await.unwrap();
        assert_eq!(server.await.unwrap(), 7);
        let missing = endpoint("never");
        assert!(connect_with_retry(&missing, Duration::from_millis(50)).await.is_err());
    }
}
