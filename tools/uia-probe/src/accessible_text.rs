//! IAccessible2's `IAccessibleText`, which the `windows` crate doesn't have: how NVDA and JAWS read text, the caret and
//! the selection (A11Y-13).

use std::ffi::c_void;

use windows::Win32::System::Com::IServiceProvider;
use windows::Win32::UI::Accessibility::IAccessible;
use windows::core::{BSTR, GUID, HRESULT, IUnknown, IUnknown_Vtbl, Interface, Result};

/// IAccessible2's coordinate type for screen coordinates.
const IA2_COORDTYPE_SCREEN_RELATIVE: i32 = 0;

/// A unit of text IAccessible2 finds around an offset.
#[derive(Clone, Copy)]
pub enum Boundary {
    /// A word.
    Word = 1,
    /// A line, as laid out.
    Line = 4,
}

/// `IAccessibleText` (AccessibleText.idl), declared by hand up to the last method the probe calls.
#[repr(transparent)]
#[derive(Clone)]
pub struct AccessibleText(IUnknown);

// SAFETY: a transparent IUnknown whose vtable is IAccessibleText's, in the IDL's order, behind the IID it answers to.
unsafe impl Interface for AccessibleText {
    type Vtable = AccessibleTextVtbl;
    const IID: GUID = GUID::from_u128(0x24fd2ffb_3aad_4a08_8335_a3ad89c0fb4b);
}

type Unused = *const c_void;
type ReadNumber = unsafe extern "system" fn(*mut c_void, *mut i32) -> HRESULT;

/// The interface's methods, in the IDL's order.
#[repr(C)]
pub struct AccessibleTextVtbl {
    base: IUnknown_Vtbl,
    add_selection: Unused,
    get_attributes: Unused,
    get_caret_offset: ReadNumber,
    get_character_extents:
        unsafe extern "system" fn(*mut c_void, i32, i32, *mut i32, *mut i32, *mut i32, *mut i32) -> HRESULT,
    get_n_selections: ReadNumber,
    get_offset_at_point: unsafe extern "system" fn(*mut c_void, i32, i32, i32, *mut i32) -> HRESULT,
    get_selection: unsafe extern "system" fn(*mut c_void, i32, *mut i32, *mut i32) -> HRESULT,
    get_text: unsafe extern "system" fn(*mut c_void, i32, i32, *mut BSTR) -> HRESULT,
    get_text_before_offset: Unused,
    get_text_after_offset: Unused,
    get_text_at_offset: unsafe extern "system" fn(*mut c_void, i32, i32, *mut i32, *mut i32, *mut BSTR) -> HRESULT,
    remove_selection: Unused,
    set_caret_offset: Unused,
    set_selection: Unused,
    get_n_characters: ReadNumber,
}

impl AccessibleText {
    /// The object's text interface, by the service IAccessible2 clients ask for; none when it has no text.
    pub fn of(accessible: &IAccessible) -> Option<Self> {
        let service = accessible.cast::<IServiceProvider>().ok()?;
        // SAFETY: QueryService with IAccessible's service ID is how IAccessible2 clients reach its interfaces.
        unsafe { service.QueryService::<Self>(&IAccessible::IID) }.ok()
    }

    /// The caret's offset; a screen reader follows it to know where it is.
    pub fn caret_offset(&self) -> Result<i32> {
        self.number(self.vtable().get_caret_offset)
    }

    /// How many characters the text holds.
    pub fn character_count(&self) -> Result<i32> {
        self.number(self.vtable().get_n_characters)
    }

    /// The text from `start` up to `end`.
    pub fn text(&self, start: i32, end: i32) -> Result<String> {
        let mut text = BSTR::new();
        // SAFETY: the out-pointer is valid for the call; the BSTR takes ownership of the returned string.
        unsafe { (self.vtable().get_text)(self.as_raw(), start, end, &mut text) }.ok()?;
        Ok(text.to_string())
    }

    /// The text of each selected range; none for a caret alone.
    pub fn selections(&self) -> Result<Vec<String>> {
        let mut selected = Vec::new();
        for index in 0..self.number(self.vtable().get_n_selections)? {
            let (mut start, mut end) = (0, 0);
            // SAFETY: both out-pointers are valid for the call.
            unsafe { (self.vtable().get_selection)(self.as_raw(), index, &mut start, &mut end) }.ok()?;
            selected.push(self.text(start, end)?);
        }
        Ok(selected)
    }

    /// The bounds on screen of the character at `offset`: left, top, width and height.
    pub fn character_bounds(&self, offset: i32) -> Result<[f64; 4]> {
        let (mut x, mut y, mut width, mut height) = (0, 0, 0, 0);
        // SAFETY: every out-pointer is valid for the call.
        unsafe {
            (self.vtable().get_character_extents)(
                self.as_raw(),
                offset,
                IA2_COORDTYPE_SCREEN_RELATIVE,
                &mut x,
                &mut y,
                &mut width,
                &mut height,
            )
        }
        .ok()?;
        Ok([x, y, width, height].map(f64::from))
    }

    /// The offset of the character under a screen point.
    pub fn offset_at(&self, x: i32, y: i32) -> Result<i32> {
        let mut offset = -1;
        // SAFETY: the out-pointer is valid for the call.
        unsafe { (self.vtable().get_offset_at_point)(self.as_raw(), x, y, IA2_COORDTYPE_SCREEN_RELATIVE, &mut offset) }
            .ok()?;
        Ok(offset)
    }

    /// The word or line around `offset`; empty when there is none.
    pub fn unit_at(&self, offset: i32, boundary: Boundary) -> String {
        let (mut start, mut end, mut unit) = (0, 0, BSTR::new());
        // SAFETY: every out-pointer is valid for the call; the BSTR takes ownership of the returned string.
        let read = unsafe {
            (self.vtable().get_text_at_offset)(self.as_raw(), offset, boundary as i32, &mut start, &mut end, &mut unit)
        };
        if read.is_ok() { unit.to_string() } else { String::new() }
    }

    fn number(&self, read: ReadNumber) -> Result<i32> {
        let mut value = 0;
        // SAFETY: the method belongs to this object's vtable, and the out-pointer is valid for the call.
        unsafe { read(self.as_raw(), &mut value) }.ok()?;
        Ok(value)
    }
}
