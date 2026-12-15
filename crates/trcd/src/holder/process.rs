//! The `trcd holder` process: takes the session's private endpoint and serves it until the session shuts down.

use std::io;
use std::path::Path;

use super::service::Holder;
use crate::ipc::{Listener, remove_endpoint};

/// Serves one session on a new private endpoint at `path`, a socket created with mode 0600 or a pipe only the user may
/// open, and removes a socket on shutdown.
///
/// Fails without touching `path` when something already holds it. On Unix the shell inherits the process's umask
/// unchanged.
pub fn serve(path: &Path) -> io::Result<()> {
    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build()?;
    runtime.block_on(async {
        let listener = Listener::bind(path)?;
        Holder::new().run(listener).await;
        remove_endpoint(path)
    })
}
