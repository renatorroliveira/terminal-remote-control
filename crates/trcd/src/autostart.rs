//! The core's start at sign-in on Windows (P-100, US-6.2.1): a value under the user's `Run` key, which Windows runs
//! outside any job object and console, and which Settings' startup apps lists and lets the user switch off. A logout
//! ends the core and its holders; the core the next sign-in starts brings the sessions back (US-6.2.3).

use std::path::Path;

use sha2::{Digest, Sha256};

use crate::win::registry;

/// The Run value's name for the install at `root`: one per install, as two roots each run their own core.
pub fn value_name(root: &Path) -> String {
    let digest = Sha256::digest(crate::run_dir::normalized_root(root).as_bytes());
    let hash: String = digest[..4].iter().map(|byte| format!("{byte:02x}")).collect();
    format!("TRC daemon {hash}")
}

/// The command the Run value holds: the binary, quoted and without the `\\\\?\\` prefix of a canonical path, and `core`.
pub fn command_for(binary: &Path) -> String {
    let path = binary.display().to_string();
    let path = path.strip_prefix(r"\\?\").unwrap_or(&path);
    format!("\"{path}\" core")
}

/// Points the Run value at `binary`, unless it already does; the user's choice to switch it off in Settings is kept,
/// as that lives in another key.
pub fn register(binary: &Path, root: &Path) -> std::io::Result<()> {
    let name = value_name(root);
    let command = command_for(binary);
    if registry::run_value(&name).as_deref() == Some(command.as_str()) {
        return Ok(());
    }
    registry::set_run_value(&name, &command)
}

/// Removes the Run value, as Remove daemon does (US-3.3.3).
pub fn unregister(root: &Path) -> std::io::Result<()> {
    registry::delete_run_value(&value_name(root))
}

/// Whether Windows will start a core at the next sign-in: the value exists and the user has not switched it off.
pub fn starts_at_sign_in(root: &Path) -> bool {
    let name = value_name(root);
    registry::run_value(&name).is_some() && !registry::run_value_disabled(&name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_the_value_after_the_root_and_quotes_the_binary() {
        let name = value_name(Path::new(r"C:\Accounts\u\.trc"));
        assert!(
            name.starts_with("TRC daemon ") && name.len() == "TRC daemon ".len() + 8,
            "{name}"
        );
        assert_eq!(value_name(Path::new(r"c:\accounts\U\.TRC")), name);
        assert_ne!(value_name(Path::new(r"C:\Accounts\u\other")), name);
        assert_eq!(
            command_for(Path::new(r"C:\Accounts\A B\.trc\versions\0a\trcd.exe")),
            r#""C:\Accounts\A B\.trc\versions\0a\trcd.exe" core"#
        );
        assert_eq!(
            command_for(Path::new(r"\\?\C:\Accounts\u\.trc\versions\0a\trcd.exe")),
            r#""C:\Accounts\u\.trc\versions\0a\trcd.exe" core"#
        );
    }

    #[test]
    fn registers_once_and_unregisters() {
        let root = crate::test_support::temp_dir("autostart");
        let binary = root.join(r"versions\0a\trcd.exe");
        let _guard = registry::tests::RunValueGuard(value_name(&root));
        assert!(!starts_at_sign_in(&root));
        register(&binary, &root).unwrap();
        assert!(starts_at_sign_in(&root));
        assert_eq!(registry::run_value(&value_name(&root)), Some(command_for(&binary)));
        register(&binary, &root).unwrap();
        unregister(&root).unwrap();
        assert!(!starts_at_sign_in(&root));
    }
}
