//! Shell profiles a host offers: the login shell first, then shells from `/etc/shells` and a PATH probe for bash,
//! zsh, fish and pwsh (US-1.7.2, TECH_STACK §8). On Windows: the default shell, pwsh when installed and Windows
//! PowerShell otherwise, then Windows PowerShell, cmd and each WSL distribution (US-6.2.2, P-101).

use std::path::{Path, PathBuf};

use trc_protocol::{Integration, ProfileOrigin, ShellKind, ShellProfile};

/// Programs some systems list in `/etc/shells` that are not interactive shells.
const NOT_SHELLS: [&str; 6] = [
    "tmux",
    "screen",
    "nologin",
    "false",
    "git-shell",
    "systemd-home-fallback-shell",
];

/// The shells a host may offer, before deduplication.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShellCandidates {
    /// The account's login shell.
    pub login: String,
    /// Entries of `/etc/shells`.
    pub listed: Vec<String>,
    /// bash, zsh, fish and pwsh found on PATH.
    pub on_path: Vec<String>,
}

/// The shell family a path names; on Windows without regard to case or a `.exe` extension.
pub fn shell_kind(path: &str) -> ShellKind {
    let name = file_name(path);
    let lowered = name.to_ascii_lowercase();
    let name = if cfg!(windows) {
        lowered.strip_suffix(".exe").unwrap_or(&lowered)
    } else {
        name
    };
    match name {
        "powershell" if cfg!(windows) => ShellKind::Powershell,
        "cmd" if cfg!(windows) => ShellKind::Cmd,
        "wsl" if cfg!(windows) => ShellKind::Wsl,
        "bash" => ShellKind::Bash,
        "zsh" => ShellKind::Zsh,
        "fish" => ShellKind::Fish,
        "pwsh" => ShellKind::Pwsh,
        "sh" | "dash" | "ash" | "ksh" | "mksh" => ShellKind::Sh,
        _ => ShellKind::Other,
    }
}

/// The absolute paths listed in an `/etc/shells` file.
pub fn parse_etc_shells(text: &str) -> Vec<String> {
    text.lines()
        .map(str::trim)
        .filter(|line| line.starts_with('/'))
        .map(str::to_owned)
        .collect()
}

/// Builds the profiles: the login shell, then every other executable candidate once. `resolve` returns a
/// candidate's canonical path when it is an executable file. Where `sh` is a link to another shell, as to bash on
/// Fedora and Gentoo, it never hides that shell, which behaves differently under its own name; `sh` itself is left out
/// when the shell it links to is already listed.
pub fn build_profiles(candidates: &ShellCandidates, resolve: impl Fn(&str) -> Option<PathBuf>) -> Vec<ShellProfile> {
    let login_name = file_name(&candidates.login);
    let mut profiles = vec![profile(
        "login".into(),
        format!("{login_name} (login shell)"),
        ProfileOrigin::Login,
        &candidates.login,
    )];
    let login_kind = shell_kind(&candidates.login);
    let mut seen: Vec<(PathBuf, ShellKind)> = resolve(&candidates.login)
        .into_iter()
        .map(|canonical| (canonical, login_kind))
        .collect();
    let others = candidates
        .listed
        .iter()
        .chain(&candidates.on_path)
        .filter(|path| !NOT_SHELLS.contains(&file_name(path)));
    for path in others {
        let kind = shell_kind(path);
        let Some(canonical) = resolve(path).filter(|canonical| !already_listed(&seen, canonical, kind)) else {
            continue;
        };
        seen.push((canonical, kind));
        profiles.push(detected(path, &profiles));
    }
    profiles
}

/// Whether a shell of `kind` at `canonical` is offered already; one offered only under the name `sh` counts for `sh`.
fn already_listed(seen: &[(PathBuf, ShellKind)], canonical: &Path, kind: ShellKind) -> bool {
    seen.iter()
        .any(|(path, listed)| path == canonical && (*listed == kind || *listed != ShellKind::Sh))
}

/// Detects this host's profiles for an account whose login shell is `login`.
#[cfg(unix)]
pub fn detect_profiles(login: &str) -> Vec<ShellProfile> {
    let listed = std::fs::read_to_string("/etc/shells")
        .map(|text| parse_etc_shells(&text))
        .unwrap_or_default();
    let on_path = probe_path(&std::env::var("PATH").unwrap_or_default());
    build_profiles(
        &ShellCandidates {
            login: login.to_owned(),
            listed,
            on_path,
        },
        executable,
    )
}

fn detected(path: &str, existing: &[ShellProfile]) -> ShellProfile {
    let name = file_name(path);
    let short_id = format!("detected:{name}");
    if existing.iter().any(|profile| profile.id == short_id) {
        profile(
            format!("detected:{path}"),
            format!("{name} ({path})"),
            ProfileOrigin::Detected,
            path,
        )
    } else {
        profile(short_id, name.to_owned(), ProfileOrigin::Detected, path)
    }
}

fn profile(id: String, name: String, origin: ProfileOrigin, path: &str) -> ShellProfile {
    ShellProfile {
        id,
        name,
        origin,
        kind: shell_kind(path),
        path: path.to_owned(),
        args: Vec::new(),
        login: true,
        env: std::collections::BTreeMap::new(),
        cwd: None,
        integration: Integration::Auto,
    }
}

fn file_name(path: &str) -> &str {
    Path::new(path).file_name().and_then(|name| name.to_str()).unwrap_or("")
}

#[cfg(unix)]
fn probe_path(path: &str) -> Vec<String> {
    ["bash", "zsh", "fish", "pwsh"]
        .iter()
        .filter_map(|name| {
            path.split(':')
                .filter(|dir| dir.starts_with('/'))
                .map(|dir| Path::new(dir).join(name))
                .find(|candidate| executable(&candidate.to_string_lossy()).is_some())
                .map(|found| found.to_string_lossy().into_owned())
        })
        .collect()
}

#[cfg(unix)]
fn executable(path: &str) -> Option<PathBuf> {
    use std::os::unix::fs::PermissionsExt;
    let canonical = std::fs::canonicalize(path).ok()?;
    let metadata = std::fs::metadata(&canonical).ok()?;
    (metadata.is_file() && metadata.permissions().mode() & 0o111 != 0).then_some(canonical)
}

/// The shells Windows offers, found from where they install (TECH_STACK §8).
#[cfg(windows)]
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WindowsShells {
    /// PowerShell 7, when installed.
    pub pwsh: Option<String>,
    /// Windows PowerShell 5.1.
    pub powershell: String,
    /// cmd.
    pub cmd: String,
    /// `wsl.exe`, when WSL is installed.
    pub wsl: Option<String>,
    /// The WSL distributions, the default first.
    pub distributions: Vec<String>,
}

#[cfg(windows)]
impl WindowsShells {
    /// Finds this computer's shells where the user's new programs would: by the environment Windows gives them, as
    /// sessions get it, not by this process's own, which differs as the core started at sign-in or from the app.
    pub fn find() -> Self {
        let user = crate::win::account::user_environment().unwrap_or_default();
        Self::find_in(&|name: &str| {
            user.iter()
                .find(|(key, _)| key.eq_ignore_ascii_case(name))
                .map(|(_, value)| value.clone())
                .or_else(|| std::env::var(name).ok())
        })
    }

    /// Finds the shells by the environment `variable` reads.
    fn find_in(variable: &dyn Fn(&str) -> Option<String>) -> Self {
        let system_root = variable("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
        let system32 = Path::new(&system_root).join("System32");
        let program_files = variable("ProgramFiles").unwrap_or_else(|| r"C:\Program Files".into());
        let installed = Path::new(&program_files).join(r"PowerShell\7\pwsh.exe");
        let pwsh = Some(installed)
            .filter(|path| path.is_file())
            .or_else(|| on_path(variable("PATH").as_deref(), "pwsh.exe"))
            .map(|path| path.to_string_lossy().into_owned());
        let wsl = Some(system32.join("wsl.exe"))
            .filter(|path| path.is_file())
            .map(|path| path.to_string_lossy().into_owned());
        let distributions = if wsl.is_some() {
            crate::win::registry::wsl_distributions()
        } else {
            Vec::new()
        };
        Self {
            pwsh,
            powershell: system32
                .join(r"WindowsPowerShell\v1.0\powershell.exe")
                .to_string_lossy()
                .into_owned(),
            cmd: variable("ComSpec")
                .filter(|path| Path::new(path).is_file())
                .unwrap_or_else(|| system32.join("cmd.exe").to_string_lossy().into_owned()),
            wsl,
            distributions,
        }
    }

    /// The default shell: pwsh when installed, Windows PowerShell otherwise (P-101).
    pub fn default_shell(&self) -> &str {
        self.pwsh.as_deref().unwrap_or(&self.powershell)
    }

    /// The profiles: the default shell first, then every other shell once (US-6.2.2).
    pub fn profiles(&self) -> Vec<ShellProfile> {
        let default = self.default_shell();
        let mut profiles = vec![windows_profile(
            "login".into(),
            format!("{} (default)", windows_name(default)),
            ProfileOrigin::Login,
            default,
            Vec::new(),
        )];
        let others = [Some(self.powershell.as_str()), Some(self.cmd.as_str())];
        for path in others.into_iter().flatten().filter(|path| *path != default) {
            let id = format!(
                "detected:{}",
                file_name(path).to_ascii_lowercase().trim_end_matches(".exe")
            );
            profiles.push(windows_profile(
                id,
                windows_name(path).into(),
                ProfileOrigin::Detected,
                path,
                Vec::new(),
            ));
        }
        if let Some(wsl) = &self.wsl {
            for distribution in &self.distributions {
                profiles.push(windows_profile(
                    format!("detected:wsl:{distribution}"),
                    format!("{distribution} (WSL)"),
                    ProfileOrigin::Detected,
                    wsl,
                    vec!["-d".into(), distribution.clone(), "--cd".into(), "~".into()],
                ));
            }
        }
        profiles
    }
}

/// What a Windows shell is called.
#[cfg(windows)]
fn windows_name(path: &str) -> &'static str {
    match shell_kind(path) {
        ShellKind::Pwsh => "PowerShell",
        ShellKind::Powershell => "Windows PowerShell",
        ShellKind::Cmd => "Command Prompt",
        _ => "Shell",
    }
}

#[cfg(windows)]
fn windows_profile(id: String, name: String, origin: ProfileOrigin, path: &str, args: Vec<String>) -> ShellProfile {
    ShellProfile {
        login: false,
        args,
        ..profile(id, name, origin, path)
    }
}

#[cfg(windows)]
fn on_path(path: Option<&str>, name: &str) -> Option<PathBuf> {
    path.and_then(|path| {
        std::env::split_paths(path)
            .map(|dir| dir.join(name))
            .find(|candidate| candidate.is_file())
    })
}

/// The default shell on this computer: pwsh when installed, Windows PowerShell otherwise.
#[cfg(windows)]
pub fn default_shell() -> String {
    WindowsShells::find().default_shell().to_owned()
}

/// Detects this computer's profiles; `_login`, the account's shell, is the default the detection finds again.
#[cfg(windows)]
pub fn detect_profiles(_login: &str) -> Vec<ShellProfile> {
    WindowsShells::find().profiles()
}

#[cfg(all(test, windows))]
mod windows_tests {
    use super::*;

    fn shells(pwsh: bool, distributions: &[&str]) -> WindowsShells {
        WindowsShells {
            pwsh: pwsh.then(|| r"C:\Program Files\PowerShell\7\pwsh.exe".into()),
            powershell: r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe".into(),
            cmd: r"C:\Windows\System32\cmd.exe".into(),
            wsl: Some(r"C:\Windows\System32\wsl.exe".into()),
            distributions: distributions.iter().map(|name| (*name).to_owned()).collect(),
        }
    }

    #[test]
    fn names_windows_shell_kinds_without_regard_to_case() {
        assert_eq!(shell_kind(r"C:\Program Files\PowerShell\7\pwsh.exe"), ShellKind::Pwsh);
        assert_eq!(
            shell_kind(r"C:\WINDOWS\System32\WindowsPowerShell\v1.0\PowerShell.EXE"),
            ShellKind::Powershell
        );
        assert_eq!(shell_kind(r"C:\Windows\system32\cmd.exe"), ShellKind::Cmd);
        assert_eq!(shell_kind(r"C:\Windows\System32\wsl.exe"), ShellKind::Wsl);
        assert_eq!(shell_kind(r"C:\Program Files\Git\bin\bash.exe"), ShellKind::Bash);
    }

    #[test]
    fn puts_pwsh_first_when_installed_then_the_other_shells_and_wsl() {
        let profiles = shells(true, &["Ubuntu", "Debian"]).profiles();
        let summary: Vec<(&str, &str, ShellKind)> = profiles
            .iter()
            .map(|profile| (profile.id.as_str(), profile.name.as_str(), profile.kind))
            .collect();
        assert_eq!(
            summary,
            [
                ("login", "PowerShell (default)", ShellKind::Pwsh),
                ("detected:powershell", "Windows PowerShell", ShellKind::Powershell),
                ("detected:cmd", "Command Prompt", ShellKind::Cmd),
                ("detected:wsl:Ubuntu", "Ubuntu (WSL)", ShellKind::Wsl),
                ("detected:wsl:Debian", "Debian (WSL)", ShellKind::Wsl),
            ]
        );
        assert_eq!(profiles[3].args, ["-d", "Ubuntu", "--cd", "~"]);
        assert!(profiles.iter().all(|profile| !profile.login));
    }

    #[test]
    fn defaults_to_windows_powershell_without_pwsh() {
        let profiles = shells(false, &[]).profiles();
        assert_eq!(profiles[0].name, "Windows PowerShell (default)");
        assert_eq!(profiles[0].kind, ShellKind::Powershell);
        assert_eq!(profiles.len(), 2);
        let found = WindowsShells::find();
        assert!(Path::new(found.default_shell()).is_file());
        assert_eq!(detect_profiles("")[0].path, found.default_shell());
    }

    /// A pwsh the user installed outside Program Files, on their PATH, is the default whatever this process's own
    /// environment holds, as a core the app started gets only a few variables.
    #[test]
    fn finds_pwsh_on_the_users_path_outside_program_files() {
        let base = std::env::temp_dir().join(format!("trcd-shells-{}", std::process::id()));
        let tools = base.join("tools");
        std::fs::create_dir_all(&tools).unwrap();
        std::fs::create_dir_all(base.join("empty")).unwrap();
        std::fs::write(tools.join("pwsh.exe"), b"").unwrap();
        let path = format!(r"{};C:\nowhere", tools.display());
        let empty = base.join("empty").to_string_lossy().into_owned();
        let shells = WindowsShells::find_in(&|name: &str| match name {
            "PATH" => Some(path.clone()),
            "ProgramFiles" => Some(empty.clone()),
            _ => None,
        });
        let _ = std::fs::remove_dir_all(&base);
        assert_eq!(
            shells.pwsh.as_deref().map(Path::new),
            Some(tools.join("pwsh.exe").as_path())
        );
        assert_eq!(shells.default_shell(), shells.pwsh.as_deref().unwrap_or_default());
    }
}

#[cfg(all(test, unix))]
mod tests {
    use std::collections::BTreeMap;

    use super::*;

    fn resolver(table: &[(&str, &str)]) -> impl Fn(&str) -> Option<PathBuf> {
        let map: BTreeMap<String, PathBuf> = table
            .iter()
            .map(|(from, to)| ((*from).to_owned(), PathBuf::from(to)))
            .collect();
        move |path| map.get(path).cloned()
    }

    #[test]
    fn names_shell_kinds_by_file_name() {
        assert_eq!(shell_kind("/bin/bash"), ShellKind::Bash);
        assert_eq!(shell_kind("/usr/local/bin/zsh"), ShellKind::Zsh);
        assert_eq!(shell_kind("/usr/bin/fish"), ShellKind::Fish);
        assert_eq!(shell_kind("/opt/microsoft/powershell/7/pwsh"), ShellKind::Pwsh);
        assert_eq!(shell_kind("/bin/dash"), ShellKind::Sh);
        assert_eq!(shell_kind("/bin/ash"), ShellKind::Sh);
        assert_eq!(shell_kind("/bin/sh"), ShellKind::Sh);
        assert_eq!(shell_kind("/bin/tcsh"), ShellKind::Other);
    }

    #[test]
    fn parses_etc_shells() {
        let text = "# /etc/shells: valid login shells\n/bin/sh\n\n  /usr/bin/bash  \nrelative\n#/bin/zsh\n";
        assert_eq!(
            parse_etc_shells(text),
            vec!["/bin/sh".to_owned(), "/usr/bin/bash".to_owned()]
        );
    }

    #[test]
    fn offers_bash_where_sh_is_a_link_to_it_and_comes_first() {
        let candidates = ShellCandidates {
            login: "/bin/zsh".into(),
            listed: vec![
                "/bin/sh".into(),
                "/bin/bash".into(),
                "/usr/bin/sh".into(),
                "/usr/bin/bash".into(),
                "/usr/bin/systemd-home-fallback-shell".into(),
            ],
            on_path: vec!["/usr/bin/bash".into()],
        };
        let resolve = resolver(&[
            ("/bin/zsh", "/usr/bin/zsh"),
            ("/bin/sh", "/usr/bin/bash"),
            ("/bin/bash", "/usr/bin/bash"),
            ("/usr/bin/sh", "/usr/bin/bash"),
            ("/usr/bin/bash", "/usr/bin/bash"),
            (
                "/usr/bin/systemd-home-fallback-shell",
                "/usr/bin/systemd-home-fallback-shell",
            ),
        ]);
        let ids: Vec<String> = build_profiles(&candidates, resolve).into_iter().map(|p| p.id).collect();
        assert_eq!(ids, vec!["login", "detected:sh", "detected:bash"]);
    }

    #[test]
    fn offers_bash_to_an_account_whose_login_shell_is_sh_linked_to_it() {
        let candidates = ShellCandidates {
            login: "/bin/sh".into(),
            listed: vec!["/bin/bash".into(), "/bin/sh".into()],
            on_path: vec![],
        };
        let resolve = resolver(&[("/bin/sh", "/usr/bin/bash"), ("/bin/bash", "/usr/bin/bash")]);
        let ids: Vec<String> = build_profiles(&candidates, resolve).into_iter().map(|p| p.id).collect();
        assert_eq!(ids, vec!["login", "detected:bash"]);
    }

    #[test]
    fn hides_sh_where_it_is_a_link_to_a_shell_already_listed() {
        let candidates = ShellCandidates {
            login: "/bin/bash".into(),
            listed: vec!["/bin/sh".into()],
            on_path: vec![],
        };
        let resolve = resolver(&[("/bin/sh", "/usr/bin/bash"), ("/bin/bash", "/usr/bin/bash")]);
        assert_eq!(build_profiles(&candidates, resolve).len(), 1);
    }

    #[test]
    fn lists_the_login_shell_first_and_every_other_shell_once() {
        let candidates = ShellCandidates {
            login: "/bin/bash".into(),
            listed: vec![
                "/bin/sh".into(),
                "/bin/bash".into(),
                "/usr/bin/bash".into(),
                "/usr/bin/tmux".into(),
            ],
            on_path: vec![
                "/usr/bin/zsh".into(),
                "/usr/bin/bash".into(),
                "/usr/local/bin/zsh".into(),
            ],
        };
        let resolve = resolver(&[
            ("/bin/bash", "/usr/bin/bash"),
            ("/usr/bin/bash", "/usr/bin/bash"),
            ("/bin/sh", "/usr/bin/dash"),
            ("/usr/bin/tmux", "/usr/bin/tmux"),
            ("/usr/bin/zsh", "/usr/bin/zsh"),
            ("/usr/local/bin/zsh", "/usr/local/bin/zsh"),
        ]);
        let profiles = build_profiles(&candidates, resolve);
        let summary: Vec<(&str, &str, &str)> = profiles
            .iter()
            .map(|p| (p.id.as_str(), p.name.as_str(), p.path.as_str()))
            .collect();
        assert_eq!(
            summary,
            vec![
                ("login", "bash (login shell)", "/bin/bash"),
                ("detected:sh", "sh", "/bin/sh"),
                ("detected:zsh", "zsh", "/usr/bin/zsh"),
                (
                    "detected:/usr/local/bin/zsh",
                    "zsh (/usr/local/bin/zsh)",
                    "/usr/local/bin/zsh"
                ),
            ]
        );
        assert_eq!(profiles[0].origin, ProfileOrigin::Login);
        assert_eq!(profiles[1].origin, ProfileOrigin::Detected);
        assert!(
            profiles
                .iter()
                .all(|p| p.login && p.args.is_empty() && p.integration == Integration::Auto)
        );
        assert_eq!(profiles[2].kind, ShellKind::Zsh);
    }

    #[test]
    fn skips_candidates_that_are_missing_or_not_executable() {
        let candidates = ShellCandidates {
            login: "/bin/sh".into(),
            listed: vec!["/bin/gone".into()],
            on_path: vec![],
        };
        let profiles = build_profiles(&candidates, resolver(&[("/bin/sh", "/bin/sh")]));
        assert_eq!(profiles.len(), 1);
    }

    #[test]
    fn detects_at_least_the_login_shell_on_this_host() {
        let profiles = detect_profiles("/bin/sh");
        assert_eq!(profiles[0].id, "login");
        assert_eq!(profiles[0].path, "/bin/sh");
    }
}
