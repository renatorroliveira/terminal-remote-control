//! `trcd`: the per-user daemon. One binary with the `core`, `holder` and `bridge` subcommands on every OS, the
//! app's SSH helpers and private folders on Windows (D-66, D-68), and on Windows the local `bootstrap` that installs
//! the daemon on This computer (US-6.2).

pub mod accept_backoff;
#[cfg(windows)]
pub mod autostart;
#[cfg(windows)]
pub mod bootstrap;
pub mod bridge;
pub mod command;
pub mod core;
pub mod digest;
pub mod frame_io;
pub mod fsx;
pub mod holder;
pub mod install;
pub mod ipc;
#[cfg(unix)]
pub mod launchd;
pub mod lock;
pub mod logging;
#[cfg(unix)]
pub mod peer;
pub mod private_dir;
#[cfg(unix)]
pub mod registration;
pub mod reported_folder;
pub mod run_dir;
#[cfg(unix)]
pub mod service;
pub mod session_id;
pub mod shell_integration;
#[cfg(unix)]
pub mod socket;
pub mod ssh_helper;
pub mod time;
pub mod upgrade;
pub mod user;
#[cfg(windows)]
pub mod win;
#[cfg(windows)]
pub mod windows_acl;

#[cfg(test)]
mod test_support;
