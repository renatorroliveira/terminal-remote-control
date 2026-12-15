//! The Windows platform layer under the daemon (US-6.2, P-99 to P-101): SIDs and DACLs, named pipes, processes and
//! job objects, the registry and the account.

pub mod account;
pub mod job;
pub mod pipe;
pub mod process;
pub mod registry;
pub mod security;
pub mod sid;
