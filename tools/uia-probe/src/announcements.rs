//! What an app asks a screen reader to say (A11Y-02, A11Y-12.1): the UI Automation notification events that Chromium
//! raises for `ariaNotify`, heard as NVDA hears them, by listening on the desktop for every app's.

use std::sync::mpsc::{Sender, channel};
use std::time::{Duration, Instant};

use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx};
use windows::Win32::UI::Accessibility::{
    CUIAutomation8, IUIAutomation5, IUIAutomationElement, IUIAutomationNotificationEventHandler,
    IUIAutomationNotificationEventHandler_Impl, NotificationKind, NotificationProcessing, TreeScope_Subtree,
};
use windows::core::{BSTR, Ref, Result, implement};

use crate::json::Object;
use crate::probe::{Report, outcome};

/// One notification, and the process that raised it.
struct Notification {
    pid: i32,
    /// UI Automation's `NotificationProcessing`: 2 for `ariaNotify`'s normal priority, 0 for its high one.
    processing: i32,
    text: String,
}

/// Passes on each notification from UI Automation's own thread.
#[implement(IUIAutomationNotificationEventHandler)]
struct Listener(Sender<Notification>);

impl IUIAutomationNotificationEventHandler_Impl for Listener_Impl {
    fn HandleNotificationEvent(
        &self,
        sender: Ref<IUIAutomationElement>,
        _kind: NotificationKind,
        processing: NotificationProcessing,
        text: &BSTR,
        _activity: &BSTR,
    ) -> Result<()> {
        // SAFETY: a plain property read on the element UI Automation passed, valid during this call.
        let pid = unsafe { sender.ok()?.CurrentProcessId() }?;
        // A closed channel means the probe has stopped listening.
        let _ = self.0.send(Notification {
            pid,
            processing: processing.0,
            text: text.to_string(),
        });
        Ok(())
    }
}

/// What process `pid` says within `time`, in order; an empty list when it says nothing.
pub fn announcements(pid: i32, time: Duration) -> Report {
    outcome(listen(time).map(|heard| {
        let items: Vec<String> = heard
            .iter()
            .filter(|notification| notification.pid == pid)
            .map(|Notification { processing, text, .. }| {
                Object::default()
                    .string("text", text)
                    .number("processing", f64::from(*processing))
                    .finish()
            })
            .collect();
        Object::default()
            .raw("announcements", &format!("[{}]", items.join(",")))
            .finish()
    }))
}

fn listen(time: Duration) -> Result<Vec<Notification>> {
    let (sender, heard) = channel();
    let listener: IUIAutomationNotificationEventHandler = Listener(sender).into();
    // SAFETY: initializes COM for this thread once; then plain COM calls on valid objects. The handler lives until it
    // is removed, and may be called on any thread, as it only sends to the channel.
    let automation: IUIAutomation5 = unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
        let automation: IUIAutomation5 = CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER)?;
        let desktop = automation.GetRootElement()?;
        automation.AddNotificationEventHandler(&desktop, TreeScope_Subtree, None, &listener)?;
        automation
    };
    let deadline = Instant::now() + time;
    let mut notifications = Vec::new();
    while let Ok(notification) = heard.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
        notifications.push(notification);
    }
    // SAFETY: a plain COM call; the handlers removed are this probe's own.
    unsafe { automation.RemoveAllEventHandlers() }?;
    Ok(notifications)
}
