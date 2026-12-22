//! One element on the accessibility bus, and the calls assistive technologies make on it.

use std::collections::HashMap;

use zbus::export::serde::Serialize;
use zbus::export::serde::de::DeserializeOwned;
use zbus::proxy::CacheProperties;
use zbus::wire::DynamicDeserialize;
use zbus::{Connection, DynamicType, OwnedObjectPath, Proxy, Type, block_on, connection};

/// Coordinates relative to the element's window, which Wayland offers too; it tells no app where its window is.
pub const WINDOW_COORDINATES: u32 = 1;
/// `ATSPI_STATE_FOCUSED`.
pub const FOCUSED: u32 = 12;
/// `ATSPI_STATE_EDITABLE`.
pub const EDITABLE: u32 = 7;
/// `ATSPI_TEXT_GRANULARITY_LINE`.
const LINE: u32 = 3;

/// What a call on the accessibility bus returns.
pub type Call<T> = Result<T, String>;

/// Relations by type, each with the elements it leads to.
type Relations = Vec<(u32, Vec<(String, OwnedObjectPath)>)>;

/// A rectangle as AT-SPI2 gives it: x, y, width, height.
pub type Extents = (i32, i32, i32, i32);

/// An element: the bus name of its app and its path there.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Accessible {
    name: String,
    path: OwnedObjectPath,
}

/// A connection to the accessibility bus.
pub struct Bus(Connection);

impl Bus {
    /// Connects to the accessibility bus the session bus names, as every assistive technology does.
    pub fn connect() -> Call<Self> {
        block_on(async {
            let session = Connection::session().await?;
            let bus = Proxy::new(&session, "org.a11y.Bus", "/org/a11y/bus", "org.a11y.Bus").await?;
            let address: String = bus.call("GetAddress", &()).await?;
            connection::Builder::address(address.as_str()).build().await
        })
        .map(Self)
        .map_err(text)
    }

    /// The app of process `pid`, or `None` while it is not on the bus.
    pub fn app(&self, pid: u32) -> Call<Option<Accessible>> {
        let root = Accessible {
            name: "org.a11y.atspi.Registry".into(),
            path: OwnedObjectPath::try_from("/org/a11y/atspi/accessible/root").map_err(text)?,
        };
        Ok(self
            .children(&root)?
            .into_iter()
            .find(|app| self.pid_of(&app.name) == Some(pid)))
    }

    /// Asks for the element's attributes and relations, as Orca does for each element it looks at: Chromium builds its
    /// accessibility tree only once a client asks for either.
    pub fn ask_as_orca_does(&self, element: &Accessible) {
        let _: Call<HashMap<String, String>> = self.call(element, "Accessible", "GetAttributes", &());
        let _: Call<Relations> = self.call(element, "Accessible", "GetRelationSet", &());
    }

    /// The element's children.
    pub fn children(&self, element: &Accessible) -> Call<Vec<Accessible>> {
        let children: Vec<(String, OwnedObjectPath)> = self.call(element, "Accessible", "GetChildren", &())?;
        Ok(children
            .into_iter()
            .map(|(name, path)| Accessible { name, path })
            .collect())
    }

    /// The element's role, such as `entry` or `terminal`.
    pub fn role(&self, element: &Accessible) -> Call<String> {
        self.call(element, "Accessible", "GetRoleName", &())
    }

    /// The element's accessible name.
    pub fn name(&self, element: &Accessible) -> Call<String> {
        self.property(element, "Accessible", "Name")
    }

    /// Whether the element has the state with this number.
    pub fn has_state(&self, element: &Accessible, state: u32) -> Call<bool> {
        let states: Vec<u32> = self.call(element, "Accessible", "GetState", &())?;
        let word = states.get((state / 32) as usize).copied().unwrap_or(0);
        Ok(word & (1 << (state % 32)) != 0)
    }

    /// Whether the element offers the AT-SPI2 interface named `interface`, such as `Text`.
    pub fn offers(&self, element: &Accessible, interface: &str) -> bool {
        self.call::<_, Vec<String>>(element, "Accessible", "GetInterfaces", &())
            .is_ok_and(|names| names.iter().any(|name| name.ends_with(&format!(".{interface}"))))
    }

    /// The element's bounds in its window.
    pub fn extents(&self, element: &Accessible) -> Call<Extents> {
        self.call(element, "Component", "GetExtents", &WINDOW_COORDINATES)
    }

    /// The element's own child at a point of its window.
    pub fn child_at(&self, element: &Accessible, x: i32, y: i32) -> Call<Option<Accessible>> {
        let (name, path): (String, OwnedObjectPath) = self.call(
            element,
            "Component",
            "GetAccessibleAtPoint",
            &(x, y, WINDOW_COORDINATES),
        )?;
        Ok((!name.is_empty() && !path.as_str().ends_with("/null")).then_some(Accessible { name, path }))
    }

    /// How many characters the element's text has.
    pub fn character_count(&self, element: &Accessible) -> Call<i32> {
        self.property(element, "Text", "CharacterCount")
    }

    /// The caret's offset in the element's text.
    pub fn caret(&self, element: &Accessible) -> Call<i32> {
        self.property(element, "Text", "CaretOffset")
    }

    /// The text between two offsets.
    pub fn text(&self, element: &Accessible, start: i32, end: i32) -> Call<String> {
        self.call(element, "Text", "GetText", &(start, end))
    }

    /// The bounds of the character at an offset, which GNOME Magnifier follows at the caret (A11Y-13.3).
    pub fn character_extents(&self, element: &Accessible, offset: i32) -> Call<Extents> {
        self.call(element, "Text", "GetCharacterExtents", &(offset, WINDOW_COORDINATES))
    }

    /// Every selection in the element's text, as start and end offsets.
    pub fn selections(&self, element: &Accessible) -> Call<Vec<(i32, i32)>> {
        let count: i32 = self.call(element, "Text", "GetNSelections", &())?;
        (0..count)
            .map(|index| self.call(element, "Text", "GetSelection", &index))
            .collect()
    }

    /// The line of text at an offset.
    pub fn line_at(&self, element: &Accessible, offset: i32) -> Call<String> {
        let (line, _start, _end): (String, i32, i32) =
            self.call(element, "Text", "GetStringAtOffset", &(offset, LINE))?;
        Ok(line)
    }

    /// The offset of the character under a point of the window.
    pub fn offset_at(&self, element: &Accessible, x: i32, y: i32) -> Call<i32> {
        self.call(element, "Text", "GetOffsetAtPoint", &(x, y, WINDOW_COORDINATES))
    }

    fn pid_of(&self, name: &str) -> Option<u32> {
        let bus = "org.freedesktop.DBus";
        block_on(async {
            let proxy = Proxy::new(&self.0, bus, "/org/freedesktop/DBus", bus).await?;
            proxy.call("GetConnectionUnixProcessID", &name).await
        })
        .ok()
    }

    fn call<B, R>(&self, element: &Accessible, interface: &str, method: &str, body: &B) -> Call<R>
    where
        B: Serialize + DynamicType,
        R: for<'d> DynamicDeserialize<'d>,
    {
        block_on(async { self.proxy(element, interface).await?.call(method, body).await })
            .map_err(|error| format!("{interface}.{method}: {error}"))
    }

    fn property<T>(&self, element: &Accessible, interface: &str, name: &str) -> Call<T>
    where
        T: DeserializeOwned + Type,
    {
        block_on(async { self.proxy(element, interface).await?.get_property(name).await })
            .map_err(|error| format!("{interface}.{name}: {error}"))
    }

    async fn proxy<'a>(&self, element: &'a Accessible, interface: &str) -> zbus::Result<Proxy<'a>> {
        zbus::proxy::Builder::new(&self.0)
            .destination(element.name.as_str())
            .path(element.path.as_ref())
            .interface(format!("org.a11y.atspi.{interface}"))
            .cache_properties(CacheProperties::No)
            .build()
            .await
    }
}

fn text(error: impl std::fmt::Display) -> String {
    error.to_string()
}
