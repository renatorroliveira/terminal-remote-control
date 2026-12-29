//! One element on the accessibility bus, and the calls assistive technologies make on it.

use std::collections::HashMap;
use std::future::poll_fn;
use std::sync::mpsc::channel;
use std::time::{Duration, Instant};

use zbus::export::futures_core::Stream;
use zbus::export::serde::Serialize;
use zbus::export::serde::de::DeserializeOwned;
use zbus::message::Type as MessageType;
use zbus::proxy::CacheProperties;
use zbus::wire::DynamicDeserialize;
use zbus::{
    Connection, DynamicType, MatchRule, Message, MessageStream, OwnedObjectPath, OwnedVariant, Proxy, Type, block_on,
    connection,
};

/// Coordinates relative to the element's window, which Wayland offers too; it tells no app where its window is.
pub const WINDOW_COORDINATES: u32 = 1;
/// `ATSPI_STATE_FOCUSED`.
pub const FOCUSED: u32 = 12;
/// `ATSPI_STATE_READ_ONLY`.
pub const READ_ONLY: u32 = 43;
/// `ATSPI_STATE_EDITABLE`.
pub const EDITABLE: u32 = 7;
/// `ATSPI_TEXT_GRANULARITY_LINE`.
const LINE: u32 = 3;

/// The character that stands for an element within a text.
const EMBEDDED: char = '\u{fffc}';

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

impl Accessible {
    fn at(name: &str, path: &str) -> Call<Self> {
        Ok(Self {
            name: name.into(),
            path: OwnedObjectPath::try_from(path).map_err(text)?,
        })
    }
}

/// What an app asked assistive technology to say.
pub struct Announcement {
    /// The element that spoke.
    pub element: Accessible,
    /// `ATSPI_LIVE_POLITE` (1) or `ATSPI_LIVE_ASSERTIVE` (2).
    pub politeness: i32,
    /// The words.
    pub text: String,
}

/// The body of an AT-SPI2 event: its detail, two numbers, a value and the properties a client asked for.
type EventBody = (String, i32, i32, OwnedVariant, HashMap<String, OwnedVariant>);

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
        let root = Accessible::at("org.a11y.atspi.Registry", "/org/a11y/atspi/accessible/root")?;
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

    /// The text between two offsets with the text of each element in it, a line each, in place of the character that
    /// stands for it, as Orca reads it. With `selected`, an element that holds a selection gives only that.
    pub fn expanded_text(&self, element: &Accessible, start: i32, end: i32, selected: bool) -> Call<String> {
        let mut expanded = String::new();
        for (offset, character) in (start..).zip(self.text(element, start, end)?.chars()) {
            if character != EMBEDDED {
                expanded.push(character);
                continue;
            }
            let inner = self.embedded_at(element, offset)?;
            let selection = self.selections(&inner)?.first().copied();
            let (from, to) = match selection.filter(|_| selected) {
                Some(range) => range,
                None => (0, self.character_count(&inner)?),
            };
            expanded.push_str(&self.expanded_text(&inner, from, to, selected)?);
            if !selected {
                expanded.push('\n');
            }
        }
        Ok(expanded)
    }

    /// The element that the character at an offset stands for.
    fn embedded_at(&self, element: &Accessible, offset: i32) -> Call<Accessible> {
        let index: i32 = self.call(element, "Hypertext", "GetLinkIndex", &offset)?;
        let (name, path): (String, OwnedObjectPath) = self.call(element, "Hypertext", "GetLink", &index)?;
        let link = Accessible { name, path };
        let (name, path): (String, OwnedObjectPath) = self.call(&link, "Hyperlink", "GetObject", &0_i32)?;
        Ok(Accessible { name, path })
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

    /// The elements whose caret moved within `time`, in order, from any app.
    pub fn caret_events(&self, time: Duration) -> Call<Vec<Accessible>> {
        let events = self.events("TextCaretMoved", "object:text-caret-moved", time)?;
        Ok(events.iter().filter_map(source_of).collect())
    }

    /// The elements that said they took the focus within `time`, in order, which is how a magnifier follows it.
    pub fn focus_events(&self, time: Duration) -> Call<Vec<Accessible>> {
        let events = self.events("StateChanged", "object:state-changed:focused", time)?;
        Ok(events
            .iter()
            .filter(|event| took_focus(event))
            .filter_map(source_of)
            .collect())
    }

    /// What any app asked assistive technology to say within `time`, in order, as Orca hears it (A11Y-12.1).
    pub fn announcements(&self, time: Duration) -> Call<Vec<Announcement>> {
        let events = self.events("Announcement", "object:announcement", time)?;
        Ok(events.iter().filter_map(announcement_in).collect())
    }

    /// The events called `name`, `member` on the bus, that any app raises within `time`. An app raises only those a
    /// client registered for.
    fn events(&self, member: &str, name: &str, time: Duration) -> Call<Vec<Message>> {
        let rule = MatchRule::builder()
            .msg_type(MessageType::Signal)
            .interface("org.a11y.atspi.Event.Object")
            .member(member)
            .build()
            .map_err(text)?;
        let stream = block_on(MessageStream::for_match_rule(rule, &self.0, None)).map_err(text)?;
        let registry = Accessible::at("org.a11y.atspi.Registry", "/org/a11y/atspi/registry")?;
        let _: () = self.call(
            &registry,
            "Registry",
            "RegisterEvent",
            &(name, Vec::<String>::new(), ""),
        )?;
        let (raised, messages) = channel();
        std::thread::spawn(move || {
            let mut stream = Box::pin(stream);
            while let Some(Ok(message)) = block_on(poll_fn(|context| stream.as_mut().poll_next(context))) {
                if raised.send(message).is_err() {
                    return;
                }
            }
        });
        let deadline = Instant::now() + time;
        let mut found = Vec::new();
        while let Ok(message) = messages.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
            found.push(message);
        }
        Ok(found)
    }

    /// Whether the element is one of process `pid`.
    pub fn belongs_to(&self, element: &Accessible, pid: u32) -> bool {
        self.pid_of(&element.name) == Some(pid)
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

/// The element that raised an event.
fn source_of(event: &Message) -> Option<Accessible> {
    let header = event.header();
    Accessible::at(header.sender()?.as_str(), header.path()?.as_str()).ok()
}

/// Whether a `StateChanged:focused` event says that its element has the focus now, not that it lost it.
fn took_focus(event: &Message) -> bool {
    event
        .body()
        .deserialize::<EventBody>()
        .is_ok_and(|(state, on, ..)| state == "focused" && on == 1)
}

fn announcement_in(event: &Message) -> Option<Announcement> {
    let (_, politeness, _, words, _): EventBody = event.body().deserialize().ok()?;
    Some(Announcement {
        element: source_of(event)?,
        politeness,
        text: String::try_from(words).ok()?,
    })
}

fn text(error: impl std::fmt::Display) -> String {
    error.to_string()
}
