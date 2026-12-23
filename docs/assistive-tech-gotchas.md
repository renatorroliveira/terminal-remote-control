# Assistive technology and Electron apps: what to build, and what will trip you up

This guide is for people who build screen readers, magnifiers, braille drivers, voice control, dictation and other
assistive technology (AT). It says what your software must do to work with apps made with Electron on macOS, Windows and
Linux, and where those apps behave differently from what the platform's documentation leads you to expect.

It comes from building an accessible terminal on Electron. Everything here holds for **Electron 45.3.1, which contains
Chromium 156**; where we know that a version changed something, we say so. Checked on 2026-12-22.

Statements about Chromium and Electron say how we know them:

- **Measured:** we ran it and saw it.
- **Source:** read in Chromium's, Electron's or another project's source, at the linked version, but not run by us.
- **Inferred:** our conclusion from the facts beside it. Test it before you rely on it.

Unmarked statements are platform documentation, common practice or our own experience, and we checked them less. Most of the bugs mentioned here have pages of
their own, with examples, in [known-issues](known-issues/README.md).

## The must-haves

If you do nothing else, do these:

1. **Ask for the accessibility tree; don't only listen.** Until a client asks in the right way, a page is an empty box.
   See [macOS](#turning-accessibility-on-macos), [Windows](#turning-accessibility-on-windows) and
   [Linux](#turning-accessibility-on-linux).
2. **Expect the tree to arrive later.** Ask, wait for content, then read. Ask again for text positions that came back
   empty.
3. **Ask every hit test twice** when the first answer matters, a moment apart.
4. **Accept caret events from inside the focused element**, not only from the focused element itself.
5. **Offer a path that works in text fields** when you read under the mouse.
6. **Count text in the platform's unit:** UTF-16 units on macOS and Windows, code points on Linux.
7. **Listen for `ariaNotify` announcements** as well as live regions, and speak each message once.
8. **Type through the system's text input path**, not by setting a value.
9. **Never keep window handles, class names or element objects** across a reload.
10. **Test with a real Electron app.** Chrome is not a stand-in: Electron adds its own views and its own rules for turning
    accessibility on.

## How Chromium serves assistive technology

An Electron window is one native window. Its web content lives in other processes, one or more per window, which send
their part of the accessibility tree to the main process. Four things follow, on every platform.

### Accessibility is off until needed, and turns on in steps

Building the tree costs time and memory, so Chromium starts without it and adds parts as clients use them. Using an API only ever adds; some switches also remove, as on [macOS](#turning-accessibility-on-macos) (**source**: [the steps](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/content/browser/accessibility/browser_accessibility_state_impl.cc#571)).

| Step                | What it adds                                                                          |
| ------------------- | ------------------------------------------------------------------------------------- |
| Native              | Windows, menus and other native views                                                 |
| Web content         | The page's elements                                                                   |
| Inline text boxes   | Where each line and character is. Without it you get text, but not lines or positions |
| Extended properties | Attributes, relations, tables, live region properties                                 |

> [!IMPORTANT]
> The step that adds text positions starts with the request that needs them, so **the first request can come back
> empty**. On Linux the first `GetCharacterExtents` returned 0×0 at 0,0, and the same call a second later was right
> (**measured**).

### Hit tests answer before they know

A hit test on web content starts an asynchronous question to the page and answers at once: with the last real result if
the point is inside its bounds, otherwise with a guess from bounding boxes. Chromium's source calls the guess "generally
right for simple pages but wrong in cases of z-index, overflow, and other more complicated layouts", and says the real
result "will be used for the next call" (**source**: [`CachingAsyncHitTest`](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/browser_accessibility_manager.cc#2033)).

- Ask, wait a moment, ask again, and use the second answer. The first one after a page changed can even describe the page before the change (**measured** on Linux, right after a
  window changed its size).
- The answer may be an element outside the one you asked.

### What you do to text is not what a keyboard does

| Your call                                         | What the page's code sees                                          |
| ------------------------------------------------- | ------------------------------------------------------------------ |
| Set the value of an `<input>` or `<textarea>`     | `input` and `change`, but no `beforeinput`                         |
| Set the value of a `contenteditable` editor       | Its whole content replaced, with no `beforeinput` or `input`       |
| Select text in the page or in a `contenteditable` | A `selectstart` event, which the page may cancel. You get no error |
| Commit text through the system's input method     | `beforeinput`, as with typing                                      |

(**Source**: [values](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/third_party/blink/renderer/modules/accessibility/ax_node_object.cc#5176),
[selection](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/third_party/blink/renderer/modules/accessibility/ax_selection.cc#421).)

> [!WARNING]
> Terminals and many editors keep their own model of the text and only show a copy of it in the page. If you set a value
> there, the program may never get it, or may take it for something else. **Dictation and
> on-screen keyboards must type through the system's input method or real key events.**

To correct text in such an editor, select the wrong words and then commit the replacement through the input method. Whether
that replaces them is up to the app: a terminal typically changes only text that touches its cursor. Read back what
happened (**inferred**).

### Pages come and go

- Each frame of a page has its own tree and can be in its own process. One part of a window can fail or reload alone
  (**source**).
- After a reload or a crash, every element you hold is dead. Drop your cache and start again from the window.
- A hidden window that has no tree yet gets none until it is shown (**source**: [the comment](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/content/browser/accessibility/browser_accessibility_state_impl.cc#783)).

## macOS

### Turning accessibility on (macOS)

VoiceOver is recognised by itself. Any other AT sets an attribute on the **application** element:

```objc
AXUIElementRef app = AXUIElementCreateApplication(pid);
AXUIElementSetAttributeValue(app, CFSTR("AXManualAccessibility"), kCFBooleanTrue);
```

- `AXManualAccessibility` is what Electron [offers other apps](https://www.electronjs.org/docs/latest/tutorial/accessibility).
  `AXEnhancedUserInterface` does the same in this version, but it is undocumented and meant for screen readers
  (**source**: [both setters](https://github.com/electron/electron/blob/v45.3.1/shell/browser/mac/electron_application.mm#L249-L304)).
- **It takes about two seconds.** Electron waits until no more requests have come for two seconds, and each new request
  starts the wait again. Set it once, when you first find the app, not repeatedly. Setting it in a fast loop would keep it from ever turning on (**source**
  for [the wait](https://github.com/electron/electron/blob/v45.3.1/shell/browser/mac/electron_application.mm#L351-L366), **inferred** for the loop).
- **Set it again whenever VoiceOver is turned off.** Electron keeps one switch for both, so turning VoiceOver off also undoes
  yours, and while VoiceOver runs your request is ignored (**source**: [the switch](https://github.com/electron/electron/blob/v45.3.1/shell/browser/mac/electron_application.mm#L291-L340)).
- **Don't read it back** to see whether it worked. The getter compares with one exact mode, which isn't the one this turns
  on, so it probably says false (**inferred**). Look for web content in the tree instead.
- Reading the application's `AXRole` turns on only the basic part, without text positions (**source**).

### Reading text and the caret (macOS)

- Ask the focused element for `AXSelectedTextMarkerRange`, then for that range's bounds. In a multi-line editor made of
  separate rows, the older calls let us down: `AXLineForIndex`, `AXRangeForLine` and `AXInsertionPointLineNumber` treated
  it as one line, and `AXBoundsForRange` gave empty rectangles (**measured**).
- `AXSelectedTextChanged` is posted twice: on the focused element and on the page. Handle one.
- The notification's direction and granularity are always "unknown". To say "word" or "line", compare with the last
  position yourself (**source** for both: [the events](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/browser_accessibility_manager_mac.mm#201)).
- `AXSelectedTextRange` has no direction. In `AXSelectedTextMarkerRange` the first marker is the end that stays, so the other
  one is the end that moves (**source**: [how it is built](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_utils_mac.mm)).
- An editor built on the EditContext API may have no caret position at all: the rectangle is empty
  (**measured**; [details](known-issues/chromium/macos-editcontext-no-caret-bounds.md)).
- Read descriptions from `AXCustomContent`. `AXHelp` stays empty for `aria-description` and `aria-describedby` on purpose
  ([the change](https://issues.chromium.org/issues/40871573)); a `fieldset` is the exception.

### Announcements (macOS)

Live regions arrive as `AXLiveRegionChanged`, `ariaNotify()` as `AXAnnouncementRequested` with the text and a priority
(**source**: [the notifications](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/browser_accessibility_manager_mac.mm#120)).

### Acting on the app (macOS)

- **Don't set `AXSelectedText`** to insert text. The app says it can't be set, and setting it anyway does nothing (**source**).
- **Don't set `AXValue` on a tab.** That crashes Electron 44.9.0 and 45.8.1
  ([electron#56395](https://github.com/electron/electron/issues/56395), open).
- Menus and the lists of `<select>` are real macOS menus, not part of the page (**source**).

## Windows

### Turning accessibility on (Windows)

Both API families work, and the calls you make decide what Chromium turns on. Getting the root object alone turns nothing
on. What does (**source**: [IAccessible2](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_win.cc#5929), [UI Automation](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_win.cc#8927)):

| You call, on an element of the page                                       | You get                       |
| ------------------------------------------------------------------------- | ----------------------------- |
| MSAA name, role, state or location only                                   | No web content                |
| `QueryService` for `IAccessible2`                                         | The page's elements           |
| IAccessible2 `text`, attributes, selection, caret or tables               | Elements, extended properties |
| `nCharacters`, `characterExtents`, `textAtOffset` and its siblings        | Elements, text positions      |
| UI Automation `Name` or `ControlType`                                     | Elements, extended properties |
| UI Automation `TextPattern`                                               | Elements, text positions      |
| UI Automation `HasKeyboardFocus`, `BoundingRectangle` or `ProcessId` only | **Nothing**                   |

> [!IMPORTANT]
> Some products are recognised. Electron gives Narrator, NVDA, JAWS, Window-Eyes and ZoomText everything at their first MSAA
> request for the window (**source**: [its check](https://github.com/electron/electron/blob/v45.3.1/shell/browser/native_window_views_win.cc#L232-L262)). Chromium knows
> more, Windows Magnifier among them, but looks for them only after some client has asked for extended properties.
> **A new AT is on neither list,** and setting Windows' screen reader flag (`SPI_SETSCREENREADER`) changes nothing here.
>
> So work down from the window. Get its client object and read that object's name and role: only then does Chromium set up
> the page's document, so look again if it isn't there yet. Call `QueryService` for `IAccessible2` on the document, wait for
> content, then make one call that needs extended properties and one that needs text positions. You then have what the
> recognised products have, apart from the "a screen reader is running" flag (**inferred** from the source; not run. See
> also [the lists](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/content/browser/accessibility/browser_accessibility_state_impl_win.cc#161)).

- There is one more way in, for a client that is already running. When Chromium creates a page's window while the page's
  tree is off, it raises `EVENT_SYSTEM_ALERT` with object ID 1. A client that answers and then reads a name gets the page's
  elements as well; one started later misses the event (**source**: [`OnScreenReaderHoneyPotQueried`](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform.cc)).
- **UI Automation is native from Electron 39** (**inferred** from the source's defaults).
- To go from MSAA to IAccessible2, use `QueryService`, not `QueryInterface`.

### Reading under the mouse (Windows)

- **From MSAA you may hit an invisible wall.** Since Electron 30 an empty view lies over the page and stops
  `AccessibleObjectFromPoint`; UI Automation goes around it (**measured**;
  [details](known-issues/electron/empty-content-view-stops-hit-tests.md)). If you get a nameless pane without children in
  a window whose class starts with `Chrome_WidgetWin_`, start the hit test again from the page's document (**inferred**: it
  worked on Linux, and we haven't tried it on Windows).
- **`IAccessibleText::offsetAtPoint` never works in `<input>` and `<textarea>`**
  ([details](known-issues/chromium/windows-no-text-under-pointer-in-fields.md)). Use UI Automation's `RangeFromPoint`, or
  compare the point with `characterExtents`.
- Elsewhere its answer counts from the text node under the point, even if you asked the whole document, and it can return
  `S_OK` with -1. Check both (**source**: [the function](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_win.cc#4675)).
- `RangeFromPoint` returns the nearest text even when the point is on none. Compare the point with the range's rectangle.
- Make your process DPI-aware. Both APIs use physical pixels.

### The caret and the focus (Windows)

- **There is no `TextPattern2`, so no `GetCaretRange`.** Use `TextPattern.GetSelection`: a caret is an empty range
  (**measured**). Its rectangle is 1 pixel wide while it is on screen; Microsoft's documentation says an empty range has
  none, so handle both.
- `IA2_EVENT_TEXT_CARET_MOVED` comes from the field in `<input>` and `<textarea>`, but in a `contenteditable` editor from
  the element that holds the caret, often deep inside the focused one (**source**:
  [the caret events](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/browser_accessibility_manager_win.cc#449)).
- `IAccessibleText::caretOffset` answers `S_FALSE` with **0** when there is no caret. Check the return code, not the number.
- Each embedded object is one U+FFFC in its parent's text. If the caret is on one, go down into that child.
- For the classic caret (`OBJID_CARET`) follow the top-level window. `Chrome_RenderWidgetHostHWND` answers too, but its caret
  never moves (**source**).

### Announcements (Windows)

> [!WARNING]
> `ariaNotify()` reaches **UI Automation clients**, as a notification event, and only while someone listens for
> `UIA_NotificationEventId`. A screen reader built on IAccessible2 needs that one UI Automation handler as well
> (**source**: [the event](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/browser_accessibility_manager_win.cc#160)).
> Only where UI Automation is turned off does it come as an IAccessible2 live region instead.

Live regions raise `EVENT_OBJECT_LIVEREGIONCHANGED` and the UI Automation event, and also ordinary text events. If you
handle more than one, you speak twice.

### Windows and handles (Windows)

- `Chrome_RenderWidgetHostHWND` exists for older screen readers. It moves to a hidden parent when the window is covered, and
  Chromium's source says it should go one day. Don't store its handle or its parent, and accept apps without it (**source**).
- Top-level class names are `Chrome_WidgetWin_` and a number. Match the start. Other Chromium apps use it too (**source**).
- An Electron app's menu bar is drawn by Chromium. Its items have the role of a button with a popup, not of a menu item
  (**source**).

## Linux

### Turning accessibility on (Linux)

An app must pass two gates, and it can pass the first and still show you an empty page.

**Gate 1: the app joins the accessibility bus.** It looks once, as it starts: at the environment variables `ACCESSIBILITY_ENABLED`, `GNOME_ACCESSIBILITY` and
`QT_ACCESSIBILITY`, where 1 means yes and 0 means no, then at `IsEnabled` of `org.a11y.Status` on the session bus. If that was false, turning it on later changes nothing
until the user restarts the app (**measured**; [details](known-issues/chromium/linux-accessibility-bus-checked-once.md)).

- **So write `true` to `IsEnabled` early in the session, before apps start.** Registering event listeners does it for you only
  with at-spi2-core 2.61.0 or later. With 2.56.5, a client that only registered got no Electron app at all (**measured**).
- Since at-spi2-core 2.61.0 `IsEnabled` also turns on with the first event listener, and off again when the last one leaves,
  even if you had written `true`: write it again then. `ScreenReaderEnabled` is gone
  ([the change](https://github.com/GNOME/at-spi2-core/commit/c674dc9740ca3858cd90f4206d2ee4309fba7388)). Don't build on
  either having been left on by Orca.

**Gate 2: something asks for the page.** `GetAttributes` or `GetRelationSet`, on any element of the app, builds the tree.
Reading names, roles, states and children doesn't, and neither does listening for events (**measured**;
[details](known-issues/chromium/linux-tree-not-built-for-listeners.md)).

> [!IMPORTANT]
> The recipe that worked in our tests: when a window appears, call `GetAttributes` on its frame, wait until the page has
> children, make one text position call on an element of the page, and read positions a moment later.

### Where things are (Linux)

- Use `ATSPI_COORD_TYPE_WINDOW`. Wayland gives no app its position on the screen.
- **Text positions are wrong in Chromium, element positions are right.** Text counts from the page's corner, elements from
  the window's, so text is off by whatever lies above the page (**measured**;
  [details](known-issues/chromium/linux-text-bounds-from-page-corner.md)). Add the page element's own position to text
  positions, for Chromium apps only.
- **Hit tests from the window stop at Electron's empty view.** Start at the page's document element instead: that found the
  text in our test (**measured**; [details](known-issues/electron/empty-content-view-stops-hit-tests.md)).
- At a display scale other than 100%, the page and the window frame may use different units (**inferred**, not tested).

### The caret and the focus (Linux)

- In a `contenteditable` editor, `object:text-caret-moved` comes from a paragraph or row **inside** the focused element, which
  isn't focused itself (**measured**; [details](known-issues/gnome-magnifier/ignores-caret-outside-focused-element.md)).
  Accept the event if its source is the focused element or lies inside it.
- The same event also reports a jump to an anchor and a match of find in page. It doesn't always mean that a person moved
  the caret (**source**).
- Ignore extents of 0×0 and fall back to the focused element's bounds.
- Offsets are code points. After an emoji, `text-changed:delete` reports a wrong length; use the text it carries
  ([the open fix](https://chromium-review.googlesource.com/c/chromium/src/+/8990071)).

### Announcements (Linux)

> [!WARNING]
> **There is no live region event.** Listen for `object:text-changed:insert` and `object:children-changed:add`, then read the
> attributes `live`, `atomic` and `container-live` (**source**:
> [the unused events](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/browser_accessibility_manager_auralinux.cc#398)).

`ariaNotify()` arrives as `object:announcement`, with the text as the event's data and the politeness in the first detail. With ATK older than 2.50 it comes as
`object:text-changed:insert` instead (**source**: [what Chromium sends](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_auralinux.cc#4097),
[what ATK's bridge makes of it](https://gitlab.gnome.org/GNOME/at-spi2-core/-/blob/2.56.5/atk-adaptor/event.c)). If you also read text inserted into the
focused element yourself, as Orca does after Return, expect overlap with an app that announces its own output.

### Acting on the app, and what disappears (Linux)

- Chromium offers no `EditableText` (**source**). Type through the input method or with key events.
- Only the page's root gets a defunct event. Treat everything below it as gone (**source**).
- An open menu becomes the active window, and the old one gets a `deactivate`. The user hasn't left the app
  (**source**).
- Native message boxes don't appear on the bus at all (**measured**;
  [details](known-issues/chromium/linux-native-dialogs-not-accessible.md)). You can't read them; tell the developer.

### Display settings (Linux)

If you turn on a desktop setting for the user, not every app follows it yet. A page sees GNOME's animations switch
(**measured**). It sees GNOME's High Contrast from Electron
45.5.0, and GNOME 50's Reduced Motion or the contrast KDE asks for from Chromium 161 (**source**;
[details](known-issues/chromium/linux-display-settings-not-followed.md)).

## By kind of tool

### Screen readers

- Turn the tree on, then wait for content before you say "blank".
- If the app reports no selection, say so, and don't read from the top or the caret instead. Text may well be selected on the
  screen: an app can lose its selection for you alone when an end of it lies in an empty text node
  (**measured**; [details](known-issues/chromium/selection-lost-in-empty-text.md)).
- Expect a selection to run past its last text. Select All also covers the empty elements after it, though the page's own
  selection ends at the text. On macOS and in UI Automation each of them adds a U+FFFC to the selected text
  (**measured**; [details](known-issues/chromium/select-all-covers-empty-elements.md)). Drop those that stand for an
  element without a name or text.
- Handle both live regions and `ariaNotify`, once each.
- Under the mouse: hit test twice, get past the empty view, and have a second way for text fields.
- A tree view may be exposed as a table. Some component libraries [use the role `treegrid`](https://github.com/adobe/react-spectrum/discussions/7266) for it, which
  [maps to `AXTable`](https://www.w3.org/TR/core-aam-1.2/#role-map-treegrid) on macOS, while `tree` maps to an outline.
- Read a large editable element by line or page, not as a whole. NVDA was reported to freeze on one
  ([details](known-issues/nvda/freezes-on-large-editable-text.md)).

### Magnifiers

- Listening isn't enough on Linux and may not be on other systems. Ask for the tree.
- Follow the caret from **inside** the focused element, and the focus when there is no caret.
- Correct text positions on Linux. A view that jumps to a point too high by the height of a title bar is this bug.
- Don't move for an empty rectangle: an editor may have a caret whose position Chromium doesn't know.

### Braille

Text units and the caret matter most here: an offset in the wrong unit puts the cursor cell in the wrong
place after the first emoji. We have not tested a braille display ourselves.

### Voice control and dictation

- On macOS, asking for the application's role gives you the elements but no text positions. Set `AXManualAccessibility` if
  you need those.
- Type through the input method. To replace words, select them first, then read back whether they changed.
- Expect corrections to be refused. A terminal can only change what is still on its input line.
- In an empty row of a rich editor, text that is still being composed can show up in the row above
  ([details](known-issues/chromium/composition-lands-in-previous-row.md)). **Commit rather than cancel:** a cancelled composition can leave
  part of its text there. If you must cancel, check the row above.

### Mouse-following tools

Use physical pixels on Windows and window coordinates on Linux, and test over an ordinary paragraph, a text field and a
`contenteditable` editor. The three take different paths.

## How to test

1. Use a **packaged Electron app**, and also an empty one from Electron's quick start, so that you know whose bug you see.
2. Start your tool before the app, and then after it. On Linux these differ.
3. Try a paragraph, an `<input>`, a `<textarea>` and a `contenteditable` with several rows: read, move, select, and point
   with the mouse.
4. On Linux, repeat it with and without a menu bar, on X11 and on Wayland, maximized and not.
5. Reload the page and do it again without restarting your tool.
6. `--force-renderer-accessibility` turns everything on from the start. It is good for finding out whether your problem is
   activation, and **bad as a test setup**, because it hides exactly that problem. On Linux it does not make the app join
   the bus (**measured**): start the app with `ACCESSIBILITY_ENABLED=1` as well.

## Known bugs you will meet

| Bug                                                                                                                                   | Where                                                                     | State on 2026-12-22                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [An empty view stops hit tests](https://github.com/electron/electron/issues/42945)                                                    | Electron, Windows and Linux                                               | Open, [fix proposed](https://github.com/electron/electron/pull/56093)                                 |
| [Read-only fields ignore the arrow keys](https://issues.chromium.org/issues/40801366)                                                 | Chromium before 157                                                       | Fixed; expected with Electron 46                                                                      |
| [Setting `AXValue` on a tab crashes the app](https://github.com/electron/electron/issues/56395)                                       | Electron 44.9.0 and 45.8.1, macOS                                         | Open                                                                                                  |
| [UI Automation tree empty after two stacked windows lost their renderers together](https://github.com/electron/electron/issues/56421) | Electron 45.6.1, Windows                                                  | Open                                                                                                  |
| A selection that ends in an empty text node is reported as none                                                                       | Chromium, all platforms                                                   | [Not reported](known-issues/chromium/selection-lost-in-empty-text.md)                                 |
| Select All covers the empty elements after the text                                                                                   | Chromium, all platforms                                                   | [Not reported](known-issues/chromium/select-all-covers-empty-elements.md)                             |
| No caret position in editors built on EditContext                                                                                     | Chromium, macOS                                                           | [Not reported](known-issues/chromium/macos-editcontext-no-caret-bounds.md)                            |
| No `TextPattern2`                                                                                                                     | Chromium, Windows                                                         | [Not implemented; we haven't searched for a report](known-issues/chromium/windows-no-textpattern2.md) |
| Text being composed in an empty row lands in the row above, and part of it can stay                                                   | Chromium, all platforms                                                   | [Open since 2019](https://issues.chromium.org/issues/41466960), for the first half                    |
| Reduced Motion and contrast don't reach the page                                                                                      | Chromium before 161, Linux. GNOME's High Contrast: Electron before 45.5.0 | [Fixed](known-issues/chromium/linux-display-settings-not-followed.md)                                 |
| A large editable element can freeze NVDA                                                                                              | NVDA                                                                      | [Not reported](known-issues/nvda/freezes-on-large-editable-text.md)                                   |
| Windows Magnifier now and then stops following the focus                                                                              | Unknown, Windows                                                          | [Not reported; seen, not investigated](known-issues/windows/magnifier-stops-following-focus.md)       |
| Hit tests answer for what was there before                                                                                            | Chromium, all platforms                                                   | [Open since 2019](https://issues.chromium.org/issues/41477531)                                        |
| [Line calls treat a rich editor as one line](https://issues.chromium.org/issues/548552911)                                            | Chromium, macOS                                                           | Open                                                                                                  |
| Text positions count from the page's corner                                                                                           | Chromium, Linux                                                           | [Not reported](known-issues/chromium/linux-text-bounds-from-page-corner.md)                           |
| The page's tree isn't built for a client that only listens                                                                            | Chromium, Linux                                                           | [Not reported](known-issues/chromium/linux-tree-not-built-for-listeners.md)                           |
| An app started before the AT never joins the bus                                                                                      | Chromium, Linux                                                           | [Not reported](known-issues/chromium/linux-accessibility-bus-checked-once.md)                         |
| Native message boxes are missing from the bus                                                                                         | Chromium, Linux                                                           | [Not reported](known-issues/chromium/linux-native-dialogs-not-accessible.md)                          |
| [No text under the pointer in text fields through IAccessible2](https://issues.chromium.org/issues/352528961)                         | Chromium, Windows                                                         | Open                                                                                                  |

## Appendix: platform rules that aren't bugs

These rules aren't about accessibility. They are how each platform is designed, and they surprised us while we built a
desktop app with a background service. AT developers can skip this part. Rows without a link come from our own work on these
platforms; check them against the documentation before you build on them.

### Display and input

| Rule                                                                                                                                                      | What to do                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Forced colors, as in Windows contrast themes, also paint text that a page made transparent                                                                | Set `forced-color-adjust: none` on text that is there only for AT                               |
| On Windows the Menu key's `contextmenu` event comes when the key is released, not when it is pressed, with button -1                                      | If you open your menu on the press, ignore that event                                           |
| On Windows, a double-click selects the space after the word as well                                                                                       | Choose the word yourself if you need it exact                                                   |
| Windows refuses to bring a window to the front for a program the user isn't using                                                                         | Tests need a helper that hands the foreground over                                              |
| After a key press or a click, Chromium holds a page's other tasks [for up to 50 ms](https://issues.chromium.org/issues/350540984), so that it draws first | Where an answer must show at once, start with `--disable-features=DeferRendererTasksAfterInput` |
| React Aria's tree has the role `treegrid`, which VoiceOver reads as a table                                                                               | Build a plain `tree` if its items hold no controls                                              |
| Wayland lets no app open a window unseen or learn where its window is                                                                                     | Run GUI tests in a private X display; use window coordinates                                    |

### systemd and Linux

| Rule                                                                                                                                                                                       | What to do                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Without lingering, systemd stops a user's services about 10 seconds after their last session ends. A process left over from a login can keep that session, and with it the services, alive | Run what must survive outside the user's systemd instance                                                                       |
| With `KillUserProcesses=yes`, even a detached process ends with the connection that started it                                                                                             | Run it under the user's instance, and tell the user when it will end                                                            |
| Any ssh login reaches `default.target`, so a unit wanted by it starts, and ends, with ssh logins                                                                                           | Use `graphical-session.target` for something that belongs to the desktop. GNOME and KDE Plasma reach it; not every desktop does |
| Stopping a unit ends everything in its control group                                                                                                                                       | A scope of its own for each child that must live. `KillMode=process` also does it, but systemd advises against it               |
| A transient unit and a unit file can't share a name                                                                                                                                        | Name them differently                                                                                                           |
| After too many crashes a unit won't start again until its rate limit's interval has passed or `reset-failed` was called                                                                    | Reset it before starting; use `RestartPreventExitStatus` for refusals                                                           |
| Without lingering, `$XDG_RUNTIME_DIR` is deleted when the user's last session ends                                                                                                         | Keep sockets that must survive elsewhere                                                                                        |
| `/etc/shells` can list programs that aren't interactive shells, such as `git-shell`                                                                                                        | Filter the list before showing it                                                                                               |
| Ubuntu 24.04 and later allow unprivileged user namespaces only to programs with an AppArmor profile                                                                                        | Install a profile with the package. An AppImage can't, so Chromium's sandbox can't start there                                  |
| OpenRC's `supervise-daemon` starts a service again whatever its exit status                                                                                                                | Limit it with `respawn_max` and `respawn_period`                                                                                |
| OpenRC evaluates `command` and `command_args` as shell text again ([manual](https://github.com/OpenRC/openrc/blob/e65a0cd8cd70221862c6b1464bd342763e2458c0/man/openrc-run.8#L255))         | Allow only plain characters in the path                                                                                         |
| `rc-status --user` answers even without a user session (tried with OpenRC 0.63.1)                                                                                                          | Look for `$XDG_RUNTIME_DIR/openrc/softlevel`                                                                                    |
| fish marks prompts and commands (`OSC 133`) only from version 4.0                                                                                                                          | Add the marks yourself for older ones                                                                                           |
| `/proc/<pid>/cwd` ends in ` (deleted)` once the folder is gone                                                                                                                             | Strip it                                                                                                                        |
| A program file still open for writing can't be run (`ETXTBSY`), and a concurrent `fork` keeps it open                                                                                      | Copy it in a child process that has ended                                                                                       |
| A Unix socket path fits 107 bytes on Linux and 103 on macOS, besides the final zero                                                                                                        | Fall back to a short folder                                                                                                     |

### macOS

| Rule                                                                                                        | What to do                                                                      |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| A LaunchAgent needs a login at the screen                                                                   | On a Mac reached only over ssh, run detached                                    |
| launchd ends a job's whole process group with the job                                                       | `AbandonProcessGroup`, and `setsid()` in children that must live                |
| macOS asks once per protected folder, and names the program responsible for the process                     | Explain the question; expect it again after an update to an ad-hoc-signed build |
| The hardened runtime refuses a framework signed ad hoc                                                      | `com.apple.security.cs.disable-library-validation` until you sign properly      |
| `SMAppService` needs signing and notarization                                                               | A plain property list and `launchctl bootstrap` until then                      |
| Homebrew builds no packages for Intel Macs any more, so `brew install` compiles from source there           | Don't depend on Homebrew on an Intel Mac                                        |
| `head -c 0` is an error on a Mac, as on FreeBSD, where GNU prints nothing                                   | Handle zero yourself                                                            |
| A Mac before macOS 15 has no `sha256sum`; no stock Mac has `getent`, `/proc` or `lipo`, and its bash is 3.2 | Use `shasum`, `getpwuid_r` and `proc_pidinfo`; test scripts with that bash      |

### Windows

| Rule                                                                                         | What to do                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A `Run` value starts a program only at sign-in, and nothing restarts it                      | Start it yourself now, and again when it is missing                                                                                                                                                             |
| The user can switch a startup entry off, which Windows records under another key             | Read that, respect it, and say so                                                                                                                                                                               |
| Startup lists show the description in the program's version resource                         | Write one                                                                                                                                                                                                       |
| `taskkill /T` and Task Manager's End process tree follow parent IDs, whatever the job        | Start a long-lived process through one that exits                                                                                                                                                               |
| A job may refuse breakaway, and its processes end with it                                    | Ask for `CREATE_BREAKAWAY_FROM_JOB`, and tell the user when it was refused                                                                                                                                      |
| A console program without a console opens a window                                           | Start every child hidden, or build for the Windows subsystem                                                                                                                                                    |
| Every account shares the pipe namespace                                                      | Check the server's account before you send or read anything                                                                                                                                                     |
| `GetExitCodeProcess` returns 259 both for a running process and for one that exited with 259 | Ask `WaitForSingleObject` first                                                                                                                                                                                 |
| No process can read another's working folder by a supported call                             | Have the shell report it                                                                                                                                                                                        |
| A folder can't be flushed to disk (`EPERM`)                                                  | Skip that step                                                                                                                                                                                                  |
| Looking at a network path connects to that computer and offers it the user's credentials     | Never open a path that untrusted output named, unless it is on a drive letter                                                                                                                                   |
| A program's last output can still be on its way when the program has ended                   | Read on until it is quiet before you close the pseudoconsole, or use [`ReleasePseudoConsole`](https://github.com/MicrosoftDocs/Console-Docs/blob/main/docs/releasepseudoconsole.md) (Windows 11 24H2 and later) |
| Before Windows 11 24H2, closing a pseudoconsole may wait until its output has been read      | Close it on a thread of its own                                                                                                                                                                                 |
| cmd's prompt can't report an exit status                                                     | Don't promise command status there                                                                                                                                                                              |
| PowerShell's execution policy refuses script files, not an inline command                    | Pass the script with `-EncodedCommand`. This goes around a rule an administrator may have set, so say that you do it                                                                                            |
| Docker Desktop and Rancher Desktop register WSL distributions for their own use              | Leave them out of lists of shells                                                                                                                                                                               |
| pnpm runs scripts through cmd.exe, and Node can't start `.cmd` files directly                | No POSIX syntax in scripts; run a package's JavaScript entry with Node                                                                                                                                          |
| Git for Windows turns line ends into CRLF by default, which a remote `sh` rejects            | Force LF in `.gitattributes`                                                                                                                                                                                    |

### ssh

| Rule                                                                                                                                                                                                         | What to do                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Windows OpenSSH refuses a private key that others can read, but allows SYSTEM                                                                                                                                | Grant the user and SYSTEM only                         |
| Windows ships its ssh agent service disabled, and enabling it takes an administrator                                                                                                                         | Say so, and how                                        |
| Another, older ssh may come first on the path on Windows                                                                                                                                                     | Start `System32\OpenSSH\ssh.exe` by its full path      |
| `-F` makes ssh skip the user's and the system's configuration                                                                                                                                                | Include both from your own file                        |
| `KnownHostsCommand` is also called with `ORDER`, without a key                                                                                                                                               | Answer nothing then                                    |
| `ProxyJump` passes none of your `-o` options to the ssh it starts for the jump host ([manual](https://github.com/openssh/openssh-portable/blob/322d4b6ad0de0bfaa431cc5f5414245c639f8769/ssh_config.5#L1727)) | Put them in a configuration file and pass it with `-F` |
| A server allows 10 sessions (shells, commands or subsystems) per connection by default                                                                                                                       | Send everything through one of them                    |
