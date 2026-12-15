//! The few registry values the daemon reads and writes: its per-user Run value (P-100), the boot ID, and the WSL
//! distributions (TECH_STACK §8). Nothing outside `HKEY_CURRENT_USER` is ever written.

use std::io;
use std::ptr::{null, null_mut};

use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_MORE_DATA, ERROR_NO_MORE_ITEMS, ERROR_SUCCESS};
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, REG_SZ, RRF_RT_REG_BINARY, RRF_RT_REG_DWORD, RRF_RT_REG_SZ,
    RegCloseKey, RegDeleteKeyValueW, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, RegSetKeyValueW,
};

/// Where Windows keeps the programs it starts at the user's sign-in.
pub const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
/// Where Settings' startup apps records whether the user turned a Run value off.
const STARTUP_APPROVED_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
/// Where Windows keeps the per-user WSL distributions.
const LXSS_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Lxss";

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}

fn status(code: u32) -> io::Result<()> {
    if code == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(io::Error::from_raw_os_error(code as i32))
    }
}

/// Reads `name` under `key\subkey` as `flags` asks, growing the buffer until it fits.
fn read_value(key: HKEY, subkey: &str, name: &str, flags: u32) -> Option<Vec<u8>> {
    let (subkey, name) = (wide(subkey), wide(name));
    let mut buffer = vec![0_u8; 256];
    loop {
        let mut length = buffer.len() as u32;
        // SAFETY: both names are NUL-terminated and `buffer` holds `length` bytes, which the call updates.
        let code = unsafe {
            RegGetValueW(
                key,
                subkey.as_ptr(),
                name.as_ptr(),
                flags,
                null_mut(),
                buffer.as_mut_ptr().cast(),
                &raw mut length,
            )
        };
        match code {
            ERROR_SUCCESS => {
                buffer.truncate(length as usize);
                return Some(buffer);
            }
            ERROR_MORE_DATA => buffer.resize(length as usize, 0),
            _ => return None,
        }
    }
}

fn read_string(key: HKEY, subkey: &str, name: &str) -> Option<String> {
    let bytes = read_value(key, subkey, name, RRF_RT_REG_SZ)?;
    let units: Vec<u16> = bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| u16::from_le_bytes(*pair))
        .take_while(|&unit| unit != 0)
        .collect();
    Some(String::from_utf16_lossy(&units))
}

fn read_dword(key: HKEY, subkey: &str, name: &str) -> Option<u32> {
    let bytes = read_value(key, subkey, name, RRF_RT_REG_DWORD)?;
    Some(u32::from_le_bytes(bytes.get(..4)?.try_into().ok()?))
}

/// The command Windows runs at sign-in for the Run value `name`, if there is one.
pub fn run_value(name: &str) -> Option<String> {
    read_string(HKEY_CURRENT_USER, RUN_KEY, name)
}

/// Sets the Run value `name` to `command`, which Windows runs at the user's next sign-in.
pub fn set_run_value(name: &str, command: &str) -> io::Result<()> {
    let (key, name, data) = (wide(RUN_KEY), wide(name), wide(command));
    let length = u32::try_from(data.len() * 2).map_err(io::Error::other)?;
    // SAFETY: the names are NUL-terminated and `data` is a NUL-terminated string of `length` bytes.
    status(unsafe {
        RegSetKeyValueW(
            HKEY_CURRENT_USER,
            key.as_ptr(),
            name.as_ptr(),
            REG_SZ,
            data.as_ptr().cast(),
            length,
        )
    })
}

/// Deletes the Run value `name`; one already gone is no error.
pub fn delete_run_value(name: &str) -> io::Result<()> {
    let (key, name) = (wide(RUN_KEY), wide(name));
    // SAFETY: both names are NUL-terminated.
    let code = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr()) };
    if code == ERROR_FILE_NOT_FOUND {
        return Ok(());
    }
    status(code)
}

/// Whether the user turned the Run value `name` off in Settings' startup apps or Task Manager: Windows marks a
/// disabled entry with an odd first byte.
pub fn run_value_disabled(name: &str) -> bool {
    read_value(HKEY_CURRENT_USER, STARTUP_APPROVED_KEY, name, RRF_RT_REG_BINARY)
        .and_then(|bytes| bytes.first().copied())
        .is_some_and(|first| first & 1 == 1)
}

/// The boot ID Windows counts up at every boot, which a sign-out keeps.
pub fn boot_id() -> Option<u32> {
    read_dword(
        HKEY_LOCAL_MACHINE,
        r"SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management\PrefetchParameters",
        "BootId",
    )
}

/// The user's installed WSL distributions, by name: the default first, then in the registry's order.
pub fn wsl_distributions() -> Vec<String> {
    let default = read_string(HKEY_CURRENT_USER, LXSS_KEY, "DefaultDistribution");
    let mut found: Vec<(bool, String)> = subkeys(HKEY_CURRENT_USER, LXSS_KEY)
        .into_iter()
        .filter_map(|id| {
            let path = format!(r"{LXSS_KEY}\{id}");
            let name = read_string(HKEY_CURRENT_USER, &path, "DistributionName")?;
            let installed = read_dword(HKEY_CURRENT_USER, &path, "State").is_none_or(|state| state == 1);
            (installed && is_distribution_name(&name) && !is_tool_distribution(&name))
                .then(|| (default.as_deref() == Some(id.as_str()), name))
        })
        .collect();
    found.sort_by_key(|(is_default, _)| !is_default);
    found.into_iter().map(|(_, name)| name).collect()
}

/// Whether `name` is a distribution a tool runs for itself, such as Docker Desktop's engine, rather than a shell for
/// the user; Windows Terminal leaves the same ones out of its profiles.
fn is_tool_distribution(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    name.starts_with("docker-desktop") || name.starts_with("rancher-desktop")
}

/// Whether `name` looks like a distribution name `wsl.exe -d` accepts, so nothing else reaches its command line.
fn is_distribution_name(name: &str) -> bool {
    !name.is_empty()
        && name
            .chars()
            .all(|character| character.is_alphanumeric() || matches!(character, '-' | '_' | '.'))
}

fn subkeys(key: HKEY, path: &str) -> Vec<String> {
    let path = wide(path);
    let mut opened: HKEY = null_mut();
    // SAFETY: `path` is NUL-terminated and `opened` a valid out-pointer; the key is closed below.
    if unsafe { RegOpenKeyExW(key, path.as_ptr(), 0, KEY_READ, &raw mut opened) } != ERROR_SUCCESS {
        return Vec::new();
    }
    let mut names = Vec::new();
    for index in 0.. {
        let mut name = [0_u16; 256];
        let mut length = name.len() as u32;
        // SAFETY: `opened` is an open key and `name` holds `length` units, which the call updates.
        let code = unsafe {
            RegEnumKeyExW(
                opened,
                index,
                name.as_mut_ptr(),
                &raw mut length,
                null(),
                null_mut(),
                null_mut(),
                null_mut(),
            )
        };
        if code == ERROR_NO_MORE_ITEMS || code != ERROR_SUCCESS {
            break;
        }
        names.push(String::from_utf16_lossy(&name[..length as usize]));
    }
    // SAFETY: `opened` came from RegOpenKeyExW and is closed once.
    unsafe { RegCloseKey(opened) };
    names
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// Deletes a test's Run value when the test ends, passed or failed, so no sign-in entry outlives it.
    pub(crate) struct RunValueGuard(pub(crate) String);

    impl Drop for RunValueGuard {
        fn drop(&mut self) {
            let _ = delete_run_value(&self.0);
        }
    }

    #[test]
    fn writes_reads_and_deletes_a_run_value() {
        let name = format!("trcd-test-{}", std::process::id());
        let _guard = RunValueGuard(name.clone());
        assert_eq!(run_value(&name), None);
        set_run_value(&name, r#""C:\x\trcd.exe" core"#).unwrap();
        assert_eq!(run_value(&name).as_deref(), Some(r#""C:\x\trcd.exe" core"#));
        assert!(!run_value_disabled(&name));
        delete_run_value(&name).unwrap();
        assert_eq!(run_value(&name), None);
        delete_run_value(&name).unwrap();
    }

    #[test]
    fn reads_the_boot_id() {
        assert!(boot_id().is_some());
    }

    #[test]
    fn accepts_only_plain_distribution_names() {
        assert!(is_distribution_name("Ubuntu-24.04"));
        assert!(is_distribution_name("kali-linux"));
        assert!(!is_distribution_name("Ubuntu & calc"));
        assert!(!is_distribution_name(""));
        let _ = wsl_distributions();
    }

    #[test]
    fn leaves_out_the_distributions_tools_run_for_themselves() {
        for name in ["docker-desktop", "docker-desktop-data", "Rancher-Desktop"] {
            assert!(is_tool_distribution(name), "{name}");
        }
        assert!(!is_tool_distribution("Ubuntu"));
        assert!(wsl_distributions().iter().all(|name| !is_tool_distribution(name)));
    }
}
