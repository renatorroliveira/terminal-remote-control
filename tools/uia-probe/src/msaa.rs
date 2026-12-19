//! The MSAA and IAccessible2 reads behind a screen reader's mouse tracking (A11Y-06.5): NVDA and JAWS find the object
//! under the pointer with `AccessibleObjectFromPoint`, then read its text there through `IAccessibleText`.

use std::ffi::c_void;

use windows::Win32::Foundation::{HWND, POINT};
use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx, IDispatch, IServiceProvider};
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::UI::Accessibility::{
    AccessibleObjectFromPoint, AccessibleObjectFromWindow, GetRoleTextW, IAccessible, WindowFromAccessibleObject,
};
use windows::Win32::UI::WindowsAndMessaging::{GetClassNameW, OBJID_CLIENT, WindowFromPoint};
use windows::core::{BSTR, GUID, HRESULT, IUnknown, IUnknown_Vtbl, Interface, Result};

use crate::json::Object;
use crate::probe::{Report, error_text, outcome};

/// IAccessible2's coordinate type for screen coordinates.
const IA2_COORDTYPE_SCREEN_RELATIVE: i32 = 0;
/// IAccessible2's text boundaries.
const IA2_TEXT_BOUNDARY_WORD: i32 = 1;
const IA2_TEXT_BOUNDARY_LINE: i32 = 4;
/// How many ancestors the report names, enough to see where a hit test stopped.
const ANCESTORS: usize = 8;

/// IAccessible2's `IAccessibleText` (AccessibleText.idl), declared by hand up to the last method the probe calls.
#[repr(transparent)]
#[derive(Clone)]
struct AccessibleText(IUnknown);

// SAFETY: a transparent IUnknown whose vtable is IAccessibleText's, in the IDL's order, behind the IID it answers to.
unsafe impl Interface for AccessibleText {
    type Vtable = AccessibleTextVtbl;
    const IID: GUID = GUID::from_u128(0x24fd2ffb_3aad_4a08_8335_a3ad89c0fb4b);
}

type Unused = *const c_void;

#[repr(C)]
struct AccessibleTextVtbl {
    base: IUnknown_Vtbl,
    add_selection: Unused,
    get_attributes: Unused,
    get_caret_offset: Unused,
    get_character_extents: Unused,
    get_n_selections: Unused,
    get_offset_at_point: unsafe extern "system" fn(*mut c_void, i32, i32, i32, *mut i32) -> HRESULT,
    get_selection: Unused,
    get_text: Unused,
    get_text_before_offset: Unused,
    get_text_after_offset: Unused,
    get_text_at_offset: unsafe extern "system" fn(*mut c_void, i32, i32, *mut i32, *mut i32, *mut BSTR) -> HRESULT,
}

/// The object under the screen point `(x, y)` as MSAA hit-tests it from the top-level window, with its ancestors and
/// the word and line of text IAccessible2 reports there (`hit`); and the same read starting from the client object of
/// the window under the point (`contentHit`), which tells a hit test that stops in the window's frame from content
/// that exposes nothing there.
pub fn at(x: i32, y: i32) -> Report {
    outcome(read_at(x, y))
}

fn read_at(x: i32, y: i32) -> Result<String> {
    let point = POINT { x, y };
    // SAFETY: initializes COM for this thread once; the probe exits right after.
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok()? };
    let mut found = None;
    let mut child = VARIANT::default();
    // SAFETY: both out-pointers are valid for the call.
    unsafe { AccessibleObjectFromPoint(point, &mut found, &mut child) }?;
    let Some(accessible) = found else {
        return Ok(error_text("no accessible object under the point"));
    };
    let mut hit = Object::default();
    hit.string("windowClass", &class_of(window_of(&accessible)))
        .number("childId", f64::from(i32::try_from(&child).unwrap_or(-1)));
    object_fields(&mut hit, &accessible, &child, point);
    hit.raw("ancestors", &ancestors(&accessible));
    let window = window_at(point);
    let mut report = Object::default();
    report
        .string("windowClass", &class_of(window))
        .raw("hit", &hit.finish())
        .raw("contentHit", &content_hit(window, point));
    Ok(report.finish())
}

/// An object's role, name, value and child count, and its text at the point.
fn object_fields(report: &mut Object, accessible: &IAccessible, child: &VARIANT, point: POINT) {
    describe(report, accessible, child);
    // SAFETY: a plain property read on a valid IAccessible.
    report.number(
        "childCount",
        f64::from(unsafe { accessible.accChildCount() }.unwrap_or(-1)),
    );
    text_at(report, accessible, point);
}

/// Role, as its MSAA number and the OS's localized text, name and value of an object or one of its simple children.
fn describe(report: &mut Object, accessible: &IAccessible, child: &VARIANT) {
    // SAFETY: plain property reads on a valid IAccessible; a failing read is reported as empty.
    unsafe {
        let role = accessible.get_accRole(child).ok();
        let role_id = role.as_ref().and_then(|role| i32::try_from(role).ok()).unwrap_or(-1);
        report
            .number("roleId", f64::from(role_id))
            .string("role", &role.as_ref().map_or_else(String::new, role_text))
            .string(
                "name",
                &accessible
                    .get_accName(child)
                    .map(|name| name.to_string())
                    .unwrap_or_default(),
            )
            .string(
                "value",
                &accessible
                    .get_accValue(child)
                    .map(|value| value.to_string())
                    .unwrap_or_default(),
            );
    }
}

/// What the client object of a window, as its own WM_GETOBJECT answers, hit-tests at the point, or `null`, also when
/// the point is outside it (VT_EMPTY).
fn content_hit(window: HWND, point: POINT) -> String {
    let mut raw = std::ptr::null_mut();
    // SAFETY: the out-pointer is valid for the call; on success it holds an IAccessible reference this function owns.
    let found = unsafe { AccessibleObjectFromWindow(window, OBJID_CLIENT.0 as u32, &IAccessible::IID, &mut raw) };
    if found.is_err() || raw.is_null() {
        return String::from("null");
    }
    // SAFETY: `raw` is the IAccessible reference AccessibleObjectFromWindow returned, released when dropped.
    let client = unsafe { IAccessible::from_raw(raw) };
    // SAFETY: a plain COM call on a valid IAccessible.
    let Ok(hit) = (unsafe { client.accHitTest(point.x, point.y) }) else {
        return String::from("null");
    };
    if hit.is_empty() {
        return String::from("null");
    }
    let mut report = Object::default();
    if let Some(target) = IDispatch::try_from(&hit)
        .ok()
        .and_then(|dispatch| dispatch.cast::<IAccessible>().ok())
    {
        object_fields(&mut report, &target, &VARIANT::from(0i32), point);
    } else if let Ok(child) = i32::try_from(&hit) {
        report.number("childId", f64::from(child));
        object_fields(&mut report, &client, &hit, point);
    } else {
        return String::from("null");
    }
    report.finish()
}

/// The roles and names from the object's parent up, as a JSON array.
fn ancestors(accessible: &IAccessible) -> String {
    let own = VARIANT::from(0i32);
    let mut items = Vec::new();
    let mut current = accessible.clone();
    for _ in 0..ANCESTORS {
        // SAFETY: plain COM calls on a valid IAccessible and the parent it returns.
        let Some(parent) = (unsafe { current.accParent() })
            .ok()
            .and_then(|parent| parent.cast::<IAccessible>().ok())
        else {
            break;
        };
        let mut item = Object::default();
        describe(&mut item, &parent, &own);
        items.push(item.finish());
        current = parent;
    }
    format!("[{}]", items.join(","))
}

/// The word and line of text at the point, through the object's `IAccessibleText`, as a screen reader asks for them.
fn text_at(report: &mut Object, accessible: &IAccessible, point: POINT) {
    let text = accessible
        .cast::<IServiceProvider>()
        // SAFETY: QueryService with IAccessible's service ID is how IAccessible2 clients reach its interfaces.
        .and_then(|service| unsafe { service.QueryService::<AccessibleText>(&IAccessible::IID) });
    let Ok(text) = text else {
        report.boolean("accessibleText", false);
        return;
    };
    report.boolean("accessibleText", true);
    let mut offset = -1;
    // SAFETY: the out-pointer is valid for the call.
    let found = unsafe {
        (text.vtable().get_offset_at_point)(
            text.as_raw(),
            point.x,
            point.y,
            IA2_COORDTYPE_SCREEN_RELATIVE,
            &mut offset,
        )
    };
    report.number("offset", f64::from(if found.is_ok() { offset } else { -1 }));
    if found.is_ok() && offset >= 0 {
        report
            .string("word", &text_unit(&text, offset, IA2_TEXT_BOUNDARY_WORD))
            .string("line", &text_unit(&text, offset, IA2_TEXT_BOUNDARY_LINE));
    }
}

fn text_unit(text: &AccessibleText, offset: i32, boundary: i32) -> String {
    let (mut start, mut end, mut unit) = (0, 0, BSTR::new());
    // SAFETY: every out-pointer is valid for the call; the BSTR takes ownership of the returned string.
    let read =
        unsafe { (text.vtable().get_text_at_offset)(text.as_raw(), offset, boundary, &mut start, &mut end, &mut unit) };
    if read.is_ok() { unit.to_string() } else { String::new() }
}

/// A standard MSAA role's text; a role given as a string, which the probe can't read, as none.
fn role_text(role: &VARIANT) -> String {
    let Ok(number) = u32::try_from(i32::try_from(role).unwrap_or(-1)) else {
        return String::new();
    };
    let mut buffer = [0u16; 128];
    // SAFETY: the buffer outlives the call, which writes at most its length.
    let length = unsafe { GetRoleTextW(number, Some(&mut buffer)) } as usize;
    String::from_utf16_lossy(&buffer[..length.min(buffer.len())])
}

fn window_at(point: POINT) -> HWND {
    // SAFETY: a plain query of the window under a point.
    unsafe { WindowFromPoint(point) }
}

fn window_of(accessible: &IAccessible) -> HWND {
    let mut window = HWND::default();
    // SAFETY: the out-pointer is valid for the call; a failure leaves the null window.
    let _ = unsafe { WindowFromAccessibleObject(accessible, Some(&mut window)) };
    window
}

fn class_of(window: HWND) -> String {
    if window.is_invalid() {
        return String::new();
    }
    let mut buffer = [0u16; 256];
    // SAFETY: the buffer outlives the call, which writes at most its length.
    let length = unsafe { GetClassNameW(window, &mut buffer) };
    String::from_utf16_lossy(&buffer[..usize::try_from(length).unwrap_or(0)])
}
