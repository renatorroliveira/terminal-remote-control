//! The account facts the daemon needs on Windows: the user's name and profile folder, the environment Windows gives
//! the user's programs (TECH_STACK §8), the computer's names, and random bytes.

use std::ffi::c_void;
use std::io;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr::null_mut;

use windows_sys::Win32::Security::Cryptography::{BCRYPT_USE_SYSTEM_PREFERRED_RNG, BCryptGenRandom};
use windows_sys::Win32::Security::{TOKEN_DUPLICATE, TOKEN_QUERY};
use windows_sys::Win32::System::Environment::{CreateEnvironmentBlock, DestroyEnvironmentBlock};
use windows_sys::Win32::System::SystemInformation::{ComputerNameDnsHostname, ComputerNameNetBIOS, GetComputerNameExW};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
use windows_sys::Win32::System::WindowsProgramming::GetUserNameW;
use windows_sys::Win32::UI::Shell::GetUserProfileDirectoryW;

fn own_token() -> io::Result<OwnedHandle> {
    let mut token = null_mut();
    // SAFETY: the pseudo-handle of the current process needs no closing, and `token` is a valid out-pointer.
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY | TOKEN_DUPLICATE, &raw mut token) } == 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: OpenProcessToken returned a handle this function now owns.
    Ok(unsafe { OwnedHandle::from_raw_handle(token) })
}

/// The user's name, as Windows signed them in.
pub fn user_name() -> Option<String> {
    let mut buffer = [0_u16; 257];
    let mut length = buffer.len() as u32;
    // SAFETY: `buffer` holds `length` units, which the call updates to the length written with the NUL.
    if unsafe { GetUserNameW(buffer.as_mut_ptr(), &raw mut length) } == 0 {
        return None;
    }
    Some(String::from_utf16_lossy(&buffer[..(length as usize).saturating_sub(1)]))
}

/// The user's profile folder, such as `C:\Users\name`.
pub fn profile_folder() -> Option<String> {
    let token = own_token().ok()?;
    let mut buffer = vec![0_u16; 1024];
    let mut length = buffer.len() as u32;
    // SAFETY: `token` is an open token and `buffer` holds `length` units, which the call updates.
    if unsafe { GetUserProfileDirectoryW(token.as_raw_handle(), buffer.as_mut_ptr(), &raw mut length) } == 0 {
        return None;
    }
    let end = buffer.iter().position(|&unit| unit == 0).unwrap_or(buffer.len());
    Some(String::from_utf16_lossy(&buffer[..end]))
}

/// The environment Windows gives the user's new programs: the system's and the user's variables from the registry,
/// never this process's own, as a new console window would get (TECH_STACK §8).
pub fn user_environment() -> io::Result<Vec<(String, String)>> {
    let token = own_token()?;
    let mut block: *mut c_void = null_mut();
    // SAFETY: `token` is an open token with query and duplicate access, and `block` a valid out-pointer; the block is
    // destroyed below.
    if unsafe { CreateEnvironmentBlock(&raw mut block, token.as_raw_handle(), 0) } == 0 {
        return Err(io::Error::last_os_error());
    }
    let mut variables = Vec::new();
    let mut cursor = block.cast::<u16>();
    loop {
        // SAFETY: the block is a sequence of NUL-terminated strings ended by an empty one.
        let length = (0..).take_while(|&index| unsafe { *cursor.add(index) } != 0).count();
        if length == 0 {
            break;
        }
        // SAFETY: `cursor` holds `length` units before its NUL.
        let entry = String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(cursor, length) });
        if let Some((name, value)) = entry.split_once('=').filter(|(name, _)| !name.is_empty()) {
            variables.push((name.to_owned(), value.to_owned()));
        }
        // SAFETY: the next string starts after this one's NUL.
        cursor = unsafe { cursor.add(length + 1) };
    }
    // SAFETY: the block came from CreateEnvironmentBlock and is destroyed once.
    unsafe { DestroyEnvironmentBlock(block) };
    Ok(variables)
}

/// This computer's names: its DNS host name and its NetBIOS name, which a shell may report.
pub fn computer_names() -> Vec<String> {
    [ComputerNameDnsHostname, ComputerNameNetBIOS]
        .into_iter()
        .filter_map(|format| {
            let mut buffer = [0_u16; 256];
            let mut length = buffer.len() as u32;
            // SAFETY: `buffer` holds `length` units, which the call updates to the length written.
            let ok = unsafe { GetComputerNameExW(format, buffer.as_mut_ptr(), &raw mut length) };
            (ok != 0).then(|| String::from_utf16_lossy(&buffer[..length as usize]))
        })
        .collect()
}

/// Fills `bytes` from the system's random number generator.
pub fn random_bytes(bytes: &mut [u8]) -> io::Result<()> {
    let length = u32::try_from(bytes.len()).map_err(io::Error::other)?;
    // SAFETY: `bytes` is writable for `length` bytes; the system-preferred generator needs no algorithm handle.
    let status = unsafe { BCryptGenRandom(null_mut(), bytes.as_mut_ptr(), length, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
    if status < 0 {
        return Err(io::Error::other(format!(
            "the random number generator failed ({status:#x})"
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_account() {
        assert!(!user_name().unwrap().is_empty());
        let profile = profile_folder().unwrap();
        assert!(std::path::Path::new(&profile).is_dir(), "{profile}");
        let environment = user_environment().unwrap();
        assert!(
            environment
                .iter()
                .any(|(name, _)| name.eq_ignore_ascii_case("SystemRoot"))
        );
        assert!(
            environment
                .iter()
                .any(|(name, value)| name.eq_ignore_ascii_case("USERPROFILE") && *value == profile)
        );
        assert!(!computer_names().is_empty());
        let (mut first, mut second) = ([0_u8; 16], [0_u8; 16]);
        random_bytes(&mut first).unwrap();
        random_bytes(&mut second).unwrap();
        assert_ne!(first, second);
    }
}
