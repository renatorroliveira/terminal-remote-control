//! The probe's reports.

use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::accessible::{Accessible, Announcement, Bus, Call, EDITABLE, Extents, FOCUSED, READ_ONLY};

/// How many characters of an element's text a report carries.
const TEXT_LIMIT: i32 = 2_000;
/// How deep a walk goes, far below any page's depth.
const DEPTH_LIMIT: usize = 64;
/// How long to wait before looking for the focus again.
const RETRY: Duration = Duration::from_millis(100);

/// The role of a page, which has the focus itself until Chromium has built the tree of what it holds.
const PAGE: &str = "document web";

/// The focused element of process `pid`, waiting up to `timeout` for the app to join the bus and one to take the focus.
pub fn focused(pid: u32, timeout: Duration) -> Call<Value> {
    let bus = Bus::connect()?;
    let deadline = Instant::now() + timeout;
    loop {
        let app = bus.app(pid)?;
        let late = Instant::now() >= deadline;
        if let Some(element) = app.as_ref().and_then(|app| find_focused(&bus, app, 0))
            && (late || bus.role(&element).is_ok_and(|role| role != PAGE))
        {
            return Ok(describe(&bus, &element));
        }
        if late {
            return Err(match app {
                Some(_) => format!("no element of process {pid} has the focus"),
                None => format!("process {pid} is not on the accessibility bus"),
            });
        }
        std::thread::sleep(RETRY);
    }
}

/// What GNOME Magnifier learns when the caret of process `pid` moves: the element that raised the last caret event within
/// `time`, whether it has the focus, as the Magnifier follows no other, and the bounds at its caret.
pub fn caret(pid: u32, time: Duration) -> Call<Value> {
    let bus = Bus::connect()?;
    let moved = bus.caret_events(time)?;
    let element = moved
        .into_iter()
        .rfind(|element| bus.belongs_to(element, pid))
        .ok_or("the caret did not move")?;
    let offset = bus.caret(&element)?;
    Ok(json!({
        "role": bus.role(&element).ok(),
        "name": bus.name(&element).ok(),
        "focused": bus.has_state(&element, FOCUSED).ok(),
        "caret": offset,
        "characterCount": bus.character_count(&element).ok(),
        "caretBounds": bus.character_extents(&element, offset).ok().map(rectangle),
    }))
}

/// The elements of process `pid` that say they took the focus within `time`, in order, for a client that does nothing but
/// listen, as KMag and KDE's Zoom on X11 do (A11Y-06.3). An empty list when none does.
pub fn focus_moves(pid: u32, time: Duration) -> Call<Value> {
    let bus = Bus::connect()?;
    let took = bus.focus_events(time)?;
    Ok(took
        .into_iter()
        .filter(|element| bus.belongs_to(element, pid))
        .map(|element| json!({ "role": bus.role(&element).ok(), "name": bus.name(&element).ok() }))
        .collect())
}

/// What process `pid` asks a screen reader to say within `time`, in order: the announcement events Orca speaks
/// (A11Y-02, A11Y-12.1). An empty list when it says nothing. Chromium raises them only once a client has asked for its
/// tree, so this looks at the app's windows first, as Orca does.
pub fn announcements(pid: u32, time: Duration) -> Call<Value> {
    let bus = Bus::connect()?;
    app_of(&bus, pid)?;
    let said = bus.announcements(time)?;
    Ok(said
        .into_iter()
        .filter(|announcement| bus.belongs_to(&announcement.element, pid))
        .map(|Announcement { politeness, text, .. }| json!({ "text": text, "politeness": politeness }))
        .collect())
}

/// The element of process `pid` under a point of its window, and the line of text there.
pub fn at(pid: u32, x: i32, y: i32) -> Call<Value> {
    let bus = Bus::connect()?;
    let app = app_of(&bus, pid)?;
    let mut element = bus.children(&app)?.into_iter().next().ok_or("the app has no window")?;
    let mut passed = vec![bus.role(&element).unwrap_or_default()];
    for _ in 0..DEPTH_LIMIT {
        match bus.child_at(&element, x, y)? {
            Some(child) if child != element => element = child,
            _ => break,
        }
        passed.push(bus.role(&element).unwrap_or_default());
    }
    let line = bus
        .offset_at(&element, x, y)
        .and_then(|offset| bus.line_at(&element, offset));
    Ok(json!({
        "role": bus.role(&element)?,
        "name": bus.name(&element)?,
        "text": bus.character_count(&element).and_then(|end| bus.expanded_text(&element, 0, end.min(TEXT_LIMIT), false)).ok(),
        "line": line.ok().map(|line| line.trim_end_matches('\n').to_owned()),
        "through": passed,
    }))
}

/// Every element of process `pid`: its depth, role, name and bounds.
pub fn tree(pid: u32) -> Call<Value> {
    let bus = Bus::connect()?;
    let app = app_of(&bus, pid)?;
    let mut elements = Vec::new();
    list(&bus, &app, 0, &mut elements);
    Ok(Value::Array(elements))
}

fn app_of(bus: &Bus, pid: u32) -> Call<Accessible> {
    let app = bus
        .app(pid)?
        .ok_or_else(|| format!("process {pid} is not on the accessibility bus"))?;
    for window in bus.children(&app)? {
        bus.ask_as_orca_does(&window);
    }
    Ok(app)
}

fn list(bus: &Bus, element: &Accessible, depth: usize, elements: &mut Vec<Value>) {
    elements.push(json!({
        "depth": depth,
        "role": bus.role(element).ok(),
        "name": bus.name(element).ok(),
        "bounds": bus.extents(element).ok().map(rectangle),
        "focused": bus.has_state(element, FOCUSED).unwrap_or(false),
    }));
    if depth < DEPTH_LIMIT {
        for child in bus.children(element).unwrap_or_default() {
            list(bus, &child, depth + 1, elements);
        }
    }
}

/// The deepest focused element: a window or a document reports the focus of what it holds as its own.
fn find_focused(bus: &Bus, element: &Accessible, depth: usize) -> Option<Accessible> {
    bus.ask_as_orca_does(element);
    if depth < DEPTH_LIMIT {
        for child in bus.children(element).unwrap_or_default() {
            if let Some(found) = find_focused(bus, &child, depth + 1) {
                return Some(found);
            }
        }
    }
    bus.has_state(element, FOCUSED).ok()?.then(|| element.clone())
}

fn describe(bus: &Bus, element: &Accessible) -> Value {
    json!({
        "role": bus.role(element).ok(),
        "name": bus.name(element).ok(),
        "editable": bus.has_state(element, EDITABLE).unwrap_or(false),
        "readOnly": bus.has_state(element, READ_ONLY).unwrap_or(false),
        "bounds": bus.extents(element).ok().map(rectangle),
        "text": bus.offers(element, "Text").then(|| describe_text(bus, element)),
    })
}

fn describe_text(bus: &Bus, element: &Accessible) -> Value {
    let count = bus.character_count(element).unwrap_or(0);
    let caret = bus.caret(element).ok();
    let selections: Vec<Value> = bus
        .selections(element)
        .unwrap_or_default()
        .into_iter()
        .map(|(start, end)| json!({ "start": start, "end": end, "text": bus.expanded_text(element, start, end, true).ok() }))
        .collect();
    json!({
        "value": bus.expanded_text(element, 0, count.min(TEXT_LIMIT), false).ok(),
        "characterCount": count,
        "caret": caret,
        "caretBounds": caret.and_then(|offset| bus.character_extents(element, offset).ok()).map(rectangle),
        "endBounds": bus.character_extents(element, count).ok().map(rectangle),
        "caretLine": caret.and_then(|offset| bus.line_at(element, offset).ok()),
        "selections": selections,
    })
}

fn rectangle((x, y, width, height): Extents) -> Value {
    json!({ "x": x, "y": y, "width": width, "height": height })
}
