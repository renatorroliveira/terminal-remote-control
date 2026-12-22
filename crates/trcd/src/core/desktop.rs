//! The variables that let a program reach the desktop it was started on (US-7.2.2, P-129). The app on This computer
//! sends them when it connects, as a core that Linux started at login has none of its own. The core keeps them in
//! memory only, never in a session's record or the log.

use std::collections::BTreeMap;

/// Every variable the app may send: the display, the session bus and runtime folder, the folders desktop programs find
/// their data in, what the XDG session says of itself, KDE's marks that `xdg-open` reads, the input methods, the ssh
/// agent and the locale. `desktop-variables.ts` lists the same.
const NAMES: [&str; 39] = [
    "DBUS_SESSION_BUS_ADDRESS",
    "DESKTOP_SESSION",
    "DISPLAY",
    "GTK_IM_MODULE",
    "KDE_FULL_SESSION",
    "KDE_SESSION_VERSION",
    "LANG",
    "LANGUAGE",
    "LC_ADDRESS",
    "LC_ALL",
    "LC_COLLATE",
    "LC_CTYPE",
    "LC_IDENTIFICATION",
    "LC_MEASUREMENT",
    "LC_MESSAGES",
    "LC_MONETARY",
    "LC_NAME",
    "LC_NUMERIC",
    "LC_PAPER",
    "LC_TELEPHONE",
    "LC_TIME",
    "QT_IM_MODULE",
    "QT_IM_MODULES",
    "SDL_IM_MODULE",
    "SSH_AUTH_SOCK",
    "WAYLAND_DISPLAY",
    "XAUTHORITY",
    "XDG_CONFIG_DIRS",
    "XDG_CURRENT_DESKTOP",
    "XDG_DATA_DIRS",
    "XDG_MENU_PREFIX",
    "XDG_RUNTIME_DIR",
    "XDG_SEAT",
    "XDG_SESSION_CLASS",
    "XDG_SESSION_DESKTOP",
    "XDG_SESSION_ID",
    "XDG_SESSION_TYPE",
    "XDG_VTNR",
    "XMODIFIERS",
];

/// The variables among `sent` that sessions get: those the list names, with a value a program can be given.
pub fn desktop_variables(sent: BTreeMap<String, String>) -> BTreeMap<String, String> {
    sent.into_iter()
        .filter(|(name, value)| NAMES.contains(&name.as_str()) && !value.contains('\0'))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_the_variables_it_names_and_values_a_program_can_get() {
        let sent = [
            ("WAYLAND_DISPLAY", "wayland-0"),
            ("LC_TIME", "de_DE.UTF-8"),
            ("LD_PRELOAD", "/tmp/other.so"),
            ("PATH", "/tmp"),
            ("DISPLAY", ":0\0"),
        ];
        let sent = sent
            .into_iter()
            .map(|(name, value)| (name.into(), value.into()))
            .collect();
        let kept: Vec<String> = desktop_variables(sent).into_keys().collect();
        assert_eq!(kept, ["LC_TIME", "WAYLAND_DISPLAY"]);
    }

    #[test]
    fn names_nothing_a_session_sets_itself() {
        for own in ["HOME", "LOGNAME", "PATH", "SHELL", "TERM", "USER"] {
            assert!(!NAMES.contains(&own), "{own}");
        }
        assert!(NAMES.is_sorted());
    }
}
