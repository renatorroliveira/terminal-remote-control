//! What MSAA and IAccessible2 report for the focused element (A11Y-13): the calls NVDA and JAWS make to read the
//! terminal, its caret and its selection, and the system caret that magnifiers and other MSAA clients follow.

use std::time::{Duration, Instant};

use windows::Win32::Foundation::HWND;
use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx, IDispatch};
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::UI::Accessibility::{AccessibleObjectFromWindow, IAccessible};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, GUITHREADINFO, GetGUIThreadInfo, GetWindowThreadProcessId, OBJECT_IDENTIFIER, OBJID_CARET,
    OBJID_CLIENT,
};
use windows::core::{Interface, Result, w};

use crate::accessible_text::{AccessibleText, Boundary};
use crate::json::{Object, quote, rects};
use crate::msaa::{describe, role_id};
use crate::probe::{Report, error_text, outcome};

/// How much of the text the report holds.
const TEXT_PREFIX: i32 = 200;
/// The deepest chain of `accFocus` answers the probe follows.
const FOCUS_DEPTH: usize = 32;
/// MSAA's state bit of the focused object.
const STATE_SYSTEM_FOCUSED: i32 = 0x4;

/// The focused object of `pid`'s window, once it has text, within `timeout`: its role, name and state, its IAccessible2
/// text, caret and selection, and the MSAA caret of the focused window and of its page (`Chrome_RenderWidgetHostHWND`).
pub fn focused(pid: u32, timeout: Duration) -> Report {
    // SAFETY: initializes COM for this thread once; the probe exits right after.
    if let Err(error) = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok() } {
        return outcome(Err(error));
    }
    let deadline = Instant::now() + timeout;
    loop {
        let read = read_focus(pid);
        if read.ok || Instant::now() >= deadline {
            return read;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

fn read_focus(pid: u32) -> Report {
    let Some(window) = focused_window(pid) else {
        return Report {
            ok: false,
            text: error_text("the process has no window with keyboard focus"),
        };
    };
    // SAFETY: a plain query for a child window by its class.
    let page = unsafe { FindWindowExW(Some(window), None, w!("Chrome_RenderWidgetHostHWND"), None) }.ok();
    let Some(object) = object_of(page.unwrap_or(window), OBJID_CLIENT).and_then(|client| focus_in(client).ok()) else {
        return Report {
            ok: false,
            text: error_text("the window has no focused object"),
        };
    };
    let Some(text) = AccessibleText::of(&object) else {
        return Report {
            ok: false,
            text: error_text("the focused object has no IAccessibleText"),
        };
    };
    let own = VARIANT::from(0i32);
    let mut report = Object::default();
    describe(&mut report, &object, &own);
    // SAFETY: a plain property read on a valid IAccessible.
    let state = unsafe { object.get_accState(&own) }
        .ok()
        .and_then(|state| i32::try_from(&state).ok());
    report
        .boolean("focused", state.is_some_and(|state| state & STATE_SYSTEM_FOCUSED != 0))
        .raw("windowCaret", &caret_of(window))
        .raw("pageCaret", &page.map_or_else(|| String::from("null"), caret_of));
    outcome(text_fields(&mut report, &text).map(|()| report.finish()))
}

/// The window of `pid` with keyboard focus, when `pid`'s thread is the foreground one.
fn focused_window(pid: u32) -> Option<HWND> {
    let mut info = GUITHREADINFO {
        cbSize: u32::try_from(size_of::<GUITHREADINFO>()).ok()?,
        ..Default::default()
    };
    // SAFETY: thread 0 is the foreground thread; the struct is valid for the call and knows its size.
    unsafe { GetGUIThreadInfo(0, &mut info) }.ok()?;
    let mut owner = 0;
    // SAFETY: a plain query; the out-pointer is valid for the call.
    unsafe { GetWindowThreadProcessId(info.hwndFocus, Some(&mut owner)) };
    (owner == pid && !info.hwndFocus.is_invalid()).then_some(info.hwndFocus)
}

/// An object of a window, as the window answers WM_GETOBJECT for it.
fn object_of(window: HWND, id: OBJECT_IDENTIFIER) -> Option<IAccessible> {
    let mut raw = std::ptr::null_mut();
    // SAFETY: the out-pointer is valid for the call.
    unsafe { AccessibleObjectFromWindow(window, id.0 as u32, &IAccessible::IID, &mut raw) }.ok()?;
    // SAFETY: on success `raw` is an IAccessible reference this function owns.
    (!raw.is_null()).then(|| unsafe { IAccessible::from_raw(raw) })
}

/// The innermost focused object, found from `client` down as MSAA clients do.
fn focus_in(client: IAccessible) -> Result<IAccessible> {
    let mut current = client;
    for _ in 0..FOCUS_DEPTH {
        // SAFETY: a plain COM call on a valid IAccessible.
        let focus = unsafe { current.accFocus() }?;
        match IDispatch::try_from(&focus).and_then(|dispatch| dispatch.cast::<IAccessible>()) {
            Ok(inner) if inner != current => current = inner,
            _ => break,
        }
    }
    Ok(current)
}

fn text_fields(report: &mut Object, text: &AccessibleText) -> Result<()> {
    let (count, caret) = (text.character_count()?, text.caret_offset()?);
    let selections: Vec<String> = text.selections()?.iter().map(|selected| quote(selected)).collect();
    report
        .string("text", &text.text(0, count.min(TEXT_PREFIX))?)
        .number("characterCount", f64::from(count))
        .number("caret", f64::from(caret))
        .string("caretLine", &text.unit_at(caret, Boundary::Line))
        .raw(
            "caretBounds",
            &rects(
                &text
                    .character_bounds(caret)
                    .map_or_else(|_| Vec::new(), |bounds| vec![bounds]),
            ),
        )
        .raw("selections", &format!("[{}]", selections.join(",")));
    Ok(())
}

/// A window's MSAA caret object: its role, whether it is hidden (its state is not 0) and its place on screen.
fn caret_of(window: HWND) -> String {
    let own = VARIANT::from(0i32);
    let Some(caret) = object_of(window, OBJID_CARET) else {
        return String::from("null");
    };
    let (mut x, mut y, mut width, mut height) = (0, 0, 0, 0);
    // SAFETY: every out-pointer is valid for the call.
    if unsafe { caret.accLocation(&mut x, &mut y, &mut width, &mut height, &own) }.is_err() {
        return String::from("null");
    }
    // SAFETY: a plain property read on a valid IAccessible.
    let state = unsafe { caret.get_accState(&own) }
        .ok()
        .and_then(|state| i32::try_from(&state).ok());
    let mut report = Object::default();
    report
        .number("roleId", f64::from(role_id(&caret, &own)))
        .number("state", f64::from(state.unwrap_or(-1)))
        .raw("bounds", &rects(&[[x, y, width, height].map(f64::from)]));
    report.finish()
}
