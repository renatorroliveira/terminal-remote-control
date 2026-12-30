import { UnicodeGraphemesAddon } from '@xterm/addon-unicode-graphemes';
import { WebglAddon } from '@xterm/addon-webgl';
import { type IDisposable, Terminal } from '@xterm/xterm';
import type { TerminalAppearance } from '../../shared/terminal-appearance';
import { menuKeyEcho, opensContextMenu } from '../ui/menu-key-echo';
import type { TerminalPalette } from '../ui/themes';
import { attachInput, type InputModes } from './ats-input';
import { AtsSurface, SELECTION_CAP } from './ats-surface';
import { LogicalText } from './buffer-lines';
import { BufferReader, type BufferText, bufferText } from './buffer-text';
import { parseClipboardRequest } from './clipboard-write';
import { CommandMarks } from './command-marks';
import { type CommandDirection, type CommandMove, CommandNavigator, type CommandOutput } from './command-navigator';
import { CreditTracker } from './credit-tracker';
import { CursorBlink } from './cursor-blink';
import { type FindMatch, type FindOptions, type FindResult, findMatches } from './find';
import { type TerminalLink, TerminalLinks } from './hyperlinks';
import { KittyKeyboard } from './kitty-keyboard';
import type { PathStyle } from './link-detector';
import { relayMouse } from './mouse-relay';
import type { InputRefusal, TerminalNotice } from './notices';
import { OutputAnnouncer, type OutputSpeech } from './output-announcer';
import { encodePaste, pastedLines } from './paste';
import { PrimarySelection } from './primary-selection';
import { registerQueryFilters } from './query-filter';
import { ReviewField } from './review-field';
import { SharedSize } from './shared-size';
import { SurfaceCursor } from './surface-cursor';
import { SCROLLBAR_WIDTH, TerminalGeometry } from './terminal-geometry';
import { xtermTheme } from './terminal-theme';
import { UpdateScheduler } from './update-scheduler';
import { reportWriteTiming } from './write-timing';
import { showCursor } from './xterm-cursor';
import '@xterm/xterm/css/xterm.css';
import '../ui/fonts.css';
import styles from './terminal-view.module.css';

/** A terminal's accessible names and texts (A11Y-01.1, A11Y-01.2). */
export interface TerminalLabel {
    /** The terminal's name: session, host and state. */
    readonly name: string;
    /** The shortcut hint that describes it. */
    readonly hint: string;
    /** The text of the indicator on a scrolled-back terminal while new output arrives (A11Y-08.4). */
    readonly outputBelow: string;
    /** Review mode's name (A11Y-03). */
    readonly review: string;
    /** The terminal's name while its host is disconnected (US-1.14.1). */
    readonly disconnected: string;
    /** The terminal's name while its host reconnects (US-2.2.2). */
    readonly reconnecting: string;
    /** What a keystroke shows while the host is disconnected (US-1.14.2). */
    readonly inputRefused: string;
    /** What a keystroke shows while the host reconnects (US-2.2.2). */
    readonly inputReconnecting: string;
    /** What a keystroke shows before the session has attached (US-1.14.2). */
    readonly inputNotReady: string;
    /** Typing was not sent because another client has the session (P-27). */
    readonly inputElsewhere: string;
    /** What it says when an input method changed text the cursor is not at (A11Y-09.6). */
    readonly editRefused: string;
    /** The notice for an edit of selected text that no key can make (A11Y-09.3, A11Y-09.6). */
    readonly selectionRefused: string;
    /** What the description adds while another client set a shared session's size (US-2.6.2). */
    readonly sizeSetElsewhere: string;
}

interface FindState {
    readonly text: BufferText;
    readonly matches: readonly FindMatch[];
    index: number;
}

/** What a terminal view needs from its session. */
export interface TerminalViewOptions {
    /** The terminal colors, apart from the UI's. */
    readonly palette: TerminalPalette;
    readonly isMac: boolean;
    /** Whether the cursor's row is the text surface's own text, as Linux's accessibility interface needs (S10). */
    readonly cursorRowInline?: boolean;
    /** Whether review mode lays the row under the pointer over itself, as Windows' accessibility interface needs. */
    readonly lineUnderPointer?: boolean;
    /** Whether assistive technology is active, which slows the ATS cadence (S3a). */
    readonly assistiveTechnology: () => boolean;
    /** Bytes for the process, as text; false when they could not be sent, which the view then reports. */
    readonly onInput: (text: string) => boolean;
    /** Output credit to return to the daemon (D-19). */
    readonly onCredit: (bytes: number) => void;
    /** The terminal's size changed; the PTY follows (US-1.11.3). */
    readonly onResize: (size: { readonly cols: number; readonly rows: number }) => void;
    /** The widest the grid gets; narrower spaces get fewer columns (A11Y-07.5). */
    readonly maxColumns?: number;
    /** Where new output is spoken (A11Y-02); without it, output is not spoken. */
    readonly speech?: OutputSpeech;
    /** The terminal font size in CSS pixels; {@link TERMINAL_FONT_SIZE} without it (A11Y-07.4). */
    readonly fontSize?: number;
    /** Lines of scrollback the terminal keeps; {@link DEFAULT_SCROLLBACK_LINES} without it (NFR-10). */
    readonly scrollback?: number;
    /** The user opened a link with Command+click, or Control+click off macOS (US-1.12.3). */
    readonly onLink?: (link: TerminalLink) => void;
    /** How This computer writes file paths, for its terminals, which detect them as links (US-1.12.3); none elsewhere. */
    readonly localPaths?: PathStyle;
    /** The user pasted more than one line, which waits for a confirmation (US-1.12.2); without it, it is sent. */
    readonly onPasteRequest?: (text: string) => void;
    /** Something to show or announce, such as a copy past the selection cap. */
    readonly onNotice?: (notice: TerminalNotice) => void;
    /** The user asked for the terminal's context menu, with or without a selection to copy (A11Y-11.11). */
    readonly onContextMenu?: (canCopy: boolean) => void;
    /** Whether the host lets programs write the clipboard with OSC 52; off without it (SEC-06.1). */
    readonly clipboardWrites?: () => boolean;
    /** A program wrote text to the clipboard while allowed. */
    readonly onClipboardWrite?: (text: string) => void;
    /** Puts selected text in the PRIMARY selection of a Linux desktop; none elsewhere (P-130). */
    readonly onPrimarySelection?: (text: string) => void;
}

/** Whether a terminal's host is connected, and if not, whether it is reconnecting by itself (US-1.14, US-2.2). */
export type TerminalConnection = 'connected' | 'disconnected' | 'reconnecting';

/** What a replay from the daemon does to the buffer: a delta adds to it, a snapshot or a resync replaces it. */
export type ReplayMode = 'delta' | 'replace';

/** The terminal font, embedded in the app. */
export const TERMINAL_FONT_FAMILY = '"Intel One Mono", monospace';
/** The terminal font size, in CSS pixels. */
export const TERMINAL_FONT_SIZE = 14;
/** The grid's default maximum width. */
export const DEFAULT_MAX_COLUMNS = 140;
/** The scrollback a terminal keeps unless told otherwise (NFR-10). */
export const DEFAULT_SCROLLBACK_LINES = 10_000;
const FOCUS_IN = '\u001b[I';
const FOCUS_OUT = '\u001b[O';

let hintCounter = 0;

/**
 * One session's terminal: an xterm.js canvas for sight, and over it the Accessible Text Surface, the single focus
 * target that gives the OS real text, selection and a caret (TECH_STACK §4.3). Lives outside React.
 */
export class TerminalView {
    /** The xterm.js terminal. */
    readonly terminal: Terminal;
    /** The Accessible Text Surface element. */
    readonly surface: HTMLElement;
    readonly #options: TerminalViewOptions;
    readonly #hint: HTMLElement;
    readonly #sizeNote: HTMLElement;
    readonly #shared = new SharedSize();
    #hints = true;
    readonly #outputBelow: HTMLButtonElement;
    readonly #inputRefused: HTMLElement;
    readonly #ats: AtsSurface;
    #primary: PrimarySelection | undefined;
    readonly #scheduler: UpdateScheduler;
    readonly #credit: CreditTracker;
    readonly #measurer: HTMLElement;
    readonly #announcer: OutputAnnouncer | undefined;
    readonly #links: TerminalLinks;
    readonly #cursor: SurfaceCursor;
    readonly #blink: CursorBlink;
    readonly #marks: CommandMarks;
    readonly #commands: CommandNavigator;
    #host: HTMLElement | undefined;
    readonly #reader: BufferReader;
    readonly #keyboard: KittyKeyboard;
    #review: ReviewField | undefined;
    /** Whether output arrived below a scrolled-back view while review mode covered it. */
    #belowReview = false;
    #label: TerminalLabel | undefined;
    #connection: TerminalConnection = 'connected';
    #find: FindState | undefined;
    #wantsBlink = false;
    #reducedMotion = false;
    readonly #modes: InputModes = { tabFocusMode: false, sendNextKey: false, ctrlCCopies: false };
    readonly #cleanups: (() => void)[] = [];
    #geometry: TerminalGeometry | undefined;
    #ready: Promise<void> = Promise.resolve();
    /** Counts the streams the session was attached on, so output parsed from an older one returns no credit. */
    #stream = 0;
    #displaced = false;
    #disposed = false;

    /** Creates a view; call {@link TerminalView.mount} to show it. */
    constructor(options: TerminalViewOptions) {
        this.#options = options;
        this.terminal = new Terminal({
            allowProposedApi: true,
            fontFamily: TERMINAL_FONT_FAMILY,
            fontSize: options.fontSize ?? TERMINAL_FONT_SIZE,
            scrollback: options.scrollback ?? DEFAULT_SCROLLBACK_LINES,
            minimumContrastRatio: 4.5,
            screenReaderMode: false,
            macOptionIsMeta: false,
            overviewRuler: { width: SCROLLBAR_WIDTH },
            theme: xtermTheme(options.palette),
        });
        this.surface = createSurface(options.fontSize ?? TERMINAL_FONT_SIZE);
        this.#hint = createHint();
        this.#sizeNote = createHint();
        this.#outputBelow = createOutputBelow();
        this.#inputRefused = createInputRefused();
        this.#measurer = createMeasurer(options.fontSize ?? TERMINAL_FONT_SIZE);
        this.#ats = new AtsSurface(this.terminal, this.surface, {
            cursorRowInline: options.cursorRowInline === true,
            onSelected: options.onPrimarySelection === undefined ? undefined : () => this.#primary?.changed(),
        });
        this.#scheduler = new UpdateScheduler(() => this.#ats.update(), options.assistiveTechnology);
        this.#credit = new CreditTracker(options.onCredit);
        this.#announcer = options.speech === undefined ? undefined : this.#announcerFor(options.speech);
        this.#cursor = new SurfaceCursor(this.terminal);
        this.#blink = new CursorBlink(this.#cursor);
        this.#marks = new CommandMarks(this.terminal, {
            onFinished: (exitCode) => options.onNotice?.({ kind: 'command-finished', exitCode }),
        });
        this.#reader = new BufferReader(this.terminal);
        this.#keyboard = new KittyKeyboard(this.terminal);
        this.#commands = new CommandNavigator(this.terminal, this.#marks, () => this.#review);
        this.#links = new TerminalLinks(
            this.terminal,
            (link) => options.onLink?.(link),
            (event) => this.#linkModifier(event),
            options.localPaths,
        );
    }

    /**
     * Shows the terminal in `container`, which it fills, centered and at most `maxColumns` wide. Input and output work at once; the
     * canvas opens once the terminal font has loaded, and {@link TerminalView.ready} settles then.
     */
    mount(container: HTMLElement): void {
        const frame = document.createElement('div');
        frame.className = styles['frame'] ?? '';
        const host = document.createElement('div');
        host.className = styles['host'] ?? '';
        host.style.setProperty('--trc-terminal-font-family', TERMINAL_FONT_FAMILY);
        host.style.setProperty('--trc-terminal-font-size', this.surface.style.fontSize);
        this.#host = host;
        const canvas = document.createElement('div');
        canvas.className = styles['canvas'] ?? '';
        host.append(
            canvas,
            this.surface,
            this.#hint,
            this.#sizeNote,
            this.#measurer,
            this.#outputBelow,
            this.#inputRefused,
        );
        this.#listenPrimarySelection(host);
        this.#listenLeaving(host);
        const primary = this.#primary;
        this.#review = new ReviewField(host, () => this.#reader.read(), {
            onClose: () => this.toggleReview(),
            onNewOutput: () => this.#options.onNotice?.({ kind: 'review-output' }),
            onSelected: primary === undefined ? undefined : (text) => primary.changed(text),
            onCopyCapped: (lines, seen) => this.#options.onNotice?.({ kind: 'copy-capped', lines, seen }),
            lineUnderPointer: this.#options.lineUnderPointer === true,
            isMac: this.#options.isMac,
        });
        frame.append(host);
        container.append(frame);
        this.#describe();
        this.#listen();
        this.#geometry = new TerminalGeometry(
            this.terminal,
            { frame, host, surface: this.surface, measurer: this.#measurer },
            this.#ats,
            { maxColumns: this.#options.maxColumns ?? DEFAULT_MAX_COLUMNS, onFit: (size) => this.#fitted(size) },
        );
        this.#ready = loadTerminalFonts().then(() => this.#open(canvas));
    }

    /** Settles once the canvas is open and the grid fits its frame. */
    get ready(): Promise<void> {
        return this.#ready;
    }

    /** Feeds output from the daemon; resolves once xterm has parsed it. */
    write(data: Uint8Array): Promise<void> {
        this.#scheduler.output(data.length);
        const arrived = performance.now();
        const stream = this.#stream;
        return new Promise((resolve) => {
            this.terminal.write(data, () => {
                if (stream === this.#stream) {
                    this.#credit.parsed(data.length);
                }
                if (__TRC_TEST_SEAM__) {
                    reportWriteTiming(arrived, performance.now(), data.length);
                }
                resolve();
            });
        });
    }

    /** Sets the accessible name (session, host and state) and the shortcut hint (A11Y-01.1, A11Y-01.2). */
    setLabel(label: TerminalLabel): void {
        this.#label = label;
        this.#hint.textContent = label.hint;
        this.#sizeNote.textContent = label.sizeSetElsewhere;
        this.#outputBelow.textContent = label.outputBelow;
        this.#showNames();
        if (this.#connection === 'connected' && !this.#displaced) {
            this.#inputRefused.hidden = true;
        }
    }

    /**
     * Follows a name that changes by itself, as many shells set a title at every prompt. Screen readers speak the name of
     * the focused element whenever it changes, so while the focus is on the terminal or review mode that one keeps
     * its name, and has the new one by the time the focus comes back to it (A11Y-01.1).
     */
    followLabel(label: TerminalLabel): void {
        this.#label = label;
        this.#showNames(focusedElement());
    }

    /**
     * Records whether the host is connected. While it is not, input is refused and never buffered: each keystroke
     * shows and reports that it was not sent, and whether the host is reconnecting (US-1.14.2, US-2.2.2).
     */
    setConnection(connection: TerminalConnection): void {
        const kept = connection === this.#connection ? focusedElement() : undefined;
        this.#connection = connection;
        this.#inputRefused.hidden = !this.#displaced;
        this.#showNames(kept);
    }

    /**
     * Shows and reports that typing was not sent, and why: the host is disconnected or the session is still opening
     * (US-1.14.2). Connecting again, or attaching, clears it.
     */
    refuseInput(reason: InputRefusal): void {
        const label = this.#label;
        if (label !== undefined) {
            this.#inputRefused.textContent = refusalText(label, reason);
        }
        this.#inputRefused.hidden = false;
        this.#options.onNotice?.({ kind: 'input-refused', reason });
    }

    /**
     * The session is attached on a new stream, whose credit starts afresh (D-19): credit not yet returned, and output
     * the old stream sent that xterm has still to parse, return none.
     */
    newStream(): void {
        this.#stream += 1;
        this.#credit.reset();
        this.#displaced = false;
        this.#inputRefused.hidden = true;
    }

    /**
     * Another client opened the session, which serves one client at a time (P-27): the terminal says so, and typing
     * reports that it was not sent, until the session is attached again.
     */
    displace(): void {
        this.#displaced = true;
        if (this.#label !== undefined) {
            this.#inputRefused.textContent = refusalText(this.#label, 'elsewhere');
        }
        this.#inputRefused.hidden = false;
    }

    /**
     * Starts over for a re-attach: the screen, waiting speech and the search are dropped, as the daemon sends the
     * session's screen again (US-1.14.3).
     */
    restart(): void {
        this.#announcer?.restart();
        this.endFind();
        this.#clear();
        this.#outputBelow.hidden = true;
    }

    /**
     * Starts a replay from the daemon (US-2.2.2, D-04): a delta adds the output missed and keeps the buffer, scroll
     * position and review mode; a snapshot or a resync replaces the buffer, once the output written before it is
     * parsed, and ends a search. Nothing replayed is spoken.
     */
    beginReplay(mode: ReplayMode): void {
        this.#announcer?.hold();
        this.#marks.hold();
        if (mode === 'replace') {
            this.endFind();
            this.#outputBelow.hidden = true;
            this.terminal.write('', () => this.#clear());
        }
    }

    /**
     * Ends a replay once the output written so far is parsed; what follows is live, spoken again, and a command it
     * finishes is reported again.
     */
    endReplay(): void {
        void this.parsed().then(() => {
            this.#announcer?.release();
            this.#marks.release();
        });
    }

    /** Settles once the output written so far is parsed into the buffer. */
    parsed(): Promise<void> {
        return new Promise((resolve) => this.terminal.write('', resolve));
    }

    /**
     * Opens review mode on the cursor's line, or closes it and returns to the terminal (A11Y-03.1). Output still to be
     * spoken is dropped both times: it would talk over the reading, and what arrived meanwhile had its notice and is
     * there to be read (A11Y-03.5, A11Y-02.6).
     */
    toggleReview(): void {
        this.#announcer?.interrupt();
        if (this.#review?.isOpen !== true) {
            this.#review?.open(this.#label?.review ?? '');
            return;
        }
        this.#review.close();
        this.#reader.release();
        this.surface.focus();
        if (this.#belowReview) {
            this.#belowReview = false;
            this.#noticeOutputBelow();
        }
    }

    /** Whether review mode is open. */
    get reviewOpen(): boolean {
        return this.#review?.isOpen === true;
    }

    /** Goes to the previous or the next command shell integration marked, in review mode while it is open (US-5.2.1). */
    commandStep(direction: CommandDirection): CommandMove {
        return this.#commands.step(direction);
    }

    /** The last command's output (US-5.2.1). */
    lastCommandOutput(): CommandOutput {
        return this.#commands.lastOutput();
    }

    /** Selects the last command's output, in review mode while it is open (US-5.2.1, A11Y-04). */
    selectLastCommandOutput(): CommandOutput {
        const output = this.#commands.selectLastOutput();
        if (output.kind === 'output' && !this.reviewOpen) {
            this.#selected();
            this.#primary?.changed();
        }
        return output;
    }

    /** Finds `query` in the buffer and selects the most recent match (US-1.13, A11Y-03.6). */
    find(query: string, options: FindOptions): FindResult {
        const text = bufferText(this.terminal);
        const matches = findMatches(text.lines, query, options);
        if (matches === 'invalid') {
            this.endFind();
            return 'invalid';
        }
        this.#find = { text, matches, index: matches.length - 1 };
        this.#showMatch();
        return { index: this.#find.index, count: matches.length };
    }

    /** Selects the next or the previous match, wrapping around. */
    findStep(direction: 'next' | 'previous'): FindResult {
        const find = this.#find;
        if (find === undefined || find.matches.length === 0) {
            return { index: -1, count: 0 };
        }
        const step = direction === 'next' ? 1 : -1;
        find.index = (find.index + step + find.matches.length) % find.matches.length;
        this.#showMatch();
        return { index: find.index, count: find.matches.length };
    }

    /** Ends a search and clears its selection. */
    endFind(): void {
        this.#find = undefined;
        this.terminal.clearSelection();
    }

    /** Applies a theme's terminal colors. */
    setPalette(palette: TerminalPalette): void {
        this.terminal.options.theme = xtermTheme(palette);
    }

    /** Makes Tab and Shift+Tab move focus instead of reaching the process (A11Y-05.4). */
    setTabFocusMode(on: boolean): void {
        this.#modes.tabFocusMode = on;
    }

    /** Whether Tab focus mode is on. */
    get tabFocusMode(): boolean {
        return this.#modes.tabFocusMode;
    }

    /** Lets Ctrl+C copy the selection instead of interrupting, off macOS (A11Y-04.6, P-86). */
    setCtrlCCopies(on: boolean): void {
        this.#modes.ctrlCCopies = on;
    }

    /** Sends the next key to the process even if the app reserves it (A11Y-05.3). */
    sendNextKey(): void {
        this.#modes.sendNextKey = true;
    }

    /** Whether the next key goes to the process even if the app reserves it. */
    get passingNextKey(): boolean {
        return this.#modes.sendNextKey;
    }

    /** The links on the screen, for the List links command (US-1.12.3). */
    visibleLinks(): readonly TerminalLink[] {
        return this.#links.visible();
    }

    /** Applies line height, extra letter spacing, the cursor's shape and width, and blinking (A11Y-07.6, A11Y-07.8). */
    setAppearance(appearance: TerminalAppearance): void {
        this.terminal.options.lineHeight = appearance.lineHeight;
        this.#cursor.setShape(appearance.cursorStyle, appearance.cursorWidth);
        this.#wantsBlink = appearance.cursorBlink;
        this.#blink.set({ wanted: this.#wantsBlink, reducedMotion: this.#reducedMotion });
        this.#geometry?.setExtraSpacing(appearance.letterSpacing);
    }

    /** Names the help and leave-terminal shortcuts in the terminal's description, or not when hints are off (A11Y-01.2). */
    setHints(on: boolean): void {
        this.#hints = on;
        this.#describe();
    }

    /**
     * Takes the session's PTY size as the daemon reports it. A size another client set is shown as it is and named
     * in the description until the user focuses the terminal or types, which takes the size back (US-2.6.2, P-31).
     */
    setSessionSize(size: { readonly cols: number; readonly rows: number }): void {
        const before = this.#shared.foreign;
        this.#shared.session(size);
        this.#showSharedSize(before);
    }

    /** Keeps at least `ratio` contrast between each cell's text and background (A11Y-04, A11Y-10.3). */
    setMinimumContrast(ratio: number): void {
        this.terminal.options.minimumContrastRatio = ratio;
    }

    /** Stops the cursor blinking while the OS reduces motion (A11Y-08.1). */
    setReducedMotion(reducedMotion: boolean): void {
        this.#reducedMotion = reducedMotion;
        this.#blink.set({ wanted: this.#wantsBlink, reducedMotion });
    }

    /** Changes the terminal font size; the grid refits and the PTY follows (A11Y-07.4, US-1.11.3). */
    setFontSize(size: number): void {
        this.terminal.options.fontSize = size;
        this.surface.style.fontSize = `${size}px`;
        this.#measurer.style.fontSize = `${size}px`;
        this.#review?.restyle(() => this.#host?.style.setProperty('--trc-terminal-font-size', `${size}px`));
        this.#geometry?.fit();
    }

    /** Sends pasted text to the process, as bracketed paste when the program asked for it (US-1.12.2). */
    paste(text: string): void {
        this.#send(encodePaste(text, this.terminal.modes.bracketedPasteMode));
    }

    /** Moves keyboard focus to the surface, or to review mode while it is open. */
    focus(): void {
        if (this.#review?.isOpen === true) {
            this.#review.focus();
        } else {
            this.surface.focus();
        }
    }

    /** Releases the terminal and its listeners. */
    dispose(): void {
        this.#disposed = true;
        this.#scheduler.dispose();
        this.#announcer?.dispose();
        this.#marks.dispose();
        this.#review?.close();
        this.#blink.dispose();
        this.#cursor.dispose();
        this.#links.dispose();
        this.#geometry?.dispose();
        for (const cleanup of this.#cleanups.splice(0)) {
            cleanup();
        }
        this.terminal.dispose();
    }

    #open(canvas: HTMLElement): Promise<void> {
        if (this.#disposed) {
            return Promise.resolve();
        }
        this.terminal.open(canvas);
        this.terminal.element?.setAttribute('aria-hidden', 'true');
        this.#loadAddons();
        showCursor(this.terminal);
        this.#tameXtermFocus(canvas);
        const fitted = this.#geometry?.observe() ?? Promise.resolve();
        this.#scheduler.request();
        return fitted;
    }

    #loadAddons(): void {
        const graphemes = new UnicodeGraphemesAddon();
        this.terminal.loadAddon(graphemes);
        this.terminal.unicode.activeVersion = '15-graphemes';
        try {
            const webgl = new WebglAddon();
            webgl.onContextLoss(() => webgl.dispose());
            this.terminal.loadAddon(webgl);
        } catch {
            return;
        }
    }

    #tameXtermFocus(canvas: HTMLElement): void {
        const textarea = canvas.querySelector<HTMLTextAreaElement>('.xterm-helper-textarea');
        if (textarea === null) {
            return;
        }
        textarea.tabIndex = -1;
        const redirect = (): void => this.surface.focus();
        textarea.addEventListener('focus', redirect);
        this.#cleanups.push(() => textarea.removeEventListener('focus', redirect));
    }

    #listen(): void {
        const request = (): void => this.#scheduler.request();
        const disposables: IDisposable[] = [
            ...registerQueryFilters(this.terminal),
            this.terminal.parser.registerOscHandler(52, (data) => this.#clipboardRequest(data)),
            this.#keyboard,
            this.terminal.onWriteParsed(() => {
                this.#syncPointerMode();
                this.#noticeOutputBelow();
                this.#review?.output();
                request();
            }),
            this.terminal.onScroll(() => {
                this.#clearOutputBelow();
                request();
            }),
            this.terminal.onBell(() => this.#options.onNotice?.({ kind: 'bell' })),
            this.terminal.onSelectionChange(request),
            this.terminal.onResize(() => {
                this.#geometry?.align();
                request();
            }),
            this.terminal.onData((data) => this.#forwardTerminalData(data)),
        ];
        this.#cleanups.push(() => {
            for (const disposable of disposables) {
                disposable.dispose();
            }
        });
        this.#cleanups.push(
            relayMouse({
                surface: this.surface,
                active: () => this.terminal.modes.mouseTrackingMode !== 'none',
                target: () => this.terminal.element?.querySelector<HTMLElement>('.xterm-screen') ?? null,
            }),
            this.#ats.listen(this.#scheduler),
        );
        this.#cleanups.push(
            attachInput(
                {
                    element: this.surface,
                    terminal: this.terminal,
                    modes: this.#modes,
                    isMac: this.#options.isMac,
                    edits: this.#ats.edits,
                    keyboardFlags: () => this.#keyboard.flags,
                },
                this.#inputSink(),
            ),
        );
        this.#listenFocus(request);
        this.#listenWheel();
        this.#listenInterrupt();
        this.#listenLinks();
        this.#listenClipboard();
        this.#listenOutputBelow();
    }

    #listenClipboard(): void {
        const onCopy = (event: ClipboardEvent): void => {
            const position = this.terminal.getSelectionPosition();
            if (position === undefined || event.clipboardData === null) {
                return;
            }
            event.preventDefault();
            event.clipboardData.setData('text/plain', this.terminal.getSelection());
            const lines = position.end.y - position.start.y + 1;
            if (lines > SELECTION_CAP) {
                this.#options.onNotice?.({ kind: 'copy-capped', lines });
            }
        };
        const echo = menuKeyEcho();
        const onContextMenu = (event: MouseEvent): void => {
            event.preventDefault();
            if (!echo.echoes(event)) {
                this.#options.onContextMenu?.(this.terminal.hasSelection());
            }
        };
        const onMenuKey = (event: KeyboardEvent): void => {
            echo.pressed(event);
            if (opensContextMenu(event)) {
                event.stopImmediatePropagation();
                event.preventDefault();
                this.#options.onContextMenu?.(this.terminal.hasSelection());
            }
        };
        this.surface.addEventListener('copy', onCopy);
        this.surface.addEventListener('cut', onCopy);
        this.surface.addEventListener('contextmenu', onContextMenu);
        this.surface.addEventListener('keydown', onMenuKey, { capture: true });
        this.#cleanups.push(() => {
            this.surface.removeEventListener('copy', onCopy);
            this.surface.removeEventListener('cut', onCopy);
            this.surface.removeEventListener('contextmenu', onContextMenu);
            this.surface.removeEventListener('keydown', onMenuKey, { capture: true });
        });
    }

    #listenPrimarySelection(root: HTMLElement): void {
        const select = this.#options.onPrimarySelection;
        if (select !== undefined) {
            this.#primary = new PrimarySelection({ terminal: this.terminal, root, select });
            this.#cleanups.push(this.#primary.listen());
        }
    }

    #listenLinks(): void {
        const linkAt = (event: MouseEvent): TerminalLink | undefined => {
            const cell = this.#linkModifier(event) ? this.#ats.cellAt(event.clientX, event.clientY) : undefined;
            return cell === undefined ? undefined : this.#links.linkAt(cell.row, cell.column);
        };
        const onPress = (event: MouseEvent): void => {
            if (linkAt(event) !== undefined) {
                event.preventDefault();
            }
        };
        const onClick = (event: MouseEvent): void => {
            const link = linkAt(event);
            if (link !== undefined) {
                event.preventDefault();
                this.#options.onLink?.(link);
            }
        };
        const onMove = (event: MouseEvent): void => {
            this.surface.style.cursor = linkAt(event) === undefined ? '' : 'pointer';
        };
        const listeners = [
            ['mousedown', onPress],
            ['click', onClick],
            ['mousemove', onMove],
        ] as const;
        for (const [type, listener] of listeners) {
            this.surface.addEventListener(type, listener);
        }
        this.#cleanups.push(() => {
            for (const [type, listener] of listeners) {
                this.surface.removeEventListener(type, listener);
            }
        });
    }

    #linkModifier(event: MouseEvent): boolean {
        return this.#options.isMac ? event.metaKey : event.ctrlKey;
    }

    #listenInterrupt(): void {
        const interrupt = (): void => this.#announcer?.interrupt();
        this.surface.addEventListener('keydown', interrupt, { capture: true });
        this.#cleanups.push(() => this.surface.removeEventListener('keydown', interrupt, { capture: true }));
    }

    #clipboardRequest(data: string): boolean {
        const request = parseClipboardRequest(data);
        if (request?.kind === 'write' && this.#options.clipboardWrites?.() === true) {
            this.#options.onClipboardWrite?.(request.text);
        }
        return true;
    }

    /** Shows the OS what was just selected: xterm says nothing when it is what was selected before a click cleared it. */
    #selected(): void {
        this.#scheduler.request();
    }

    #showMatch(): void {
        const find = this.#find;
        const match = find?.matches[find.index];
        if (find === undefined || match === undefined) {
            this.terminal.clearSelection();
            return;
        }
        if (this.#review?.isOpen === true) {
            this.#review.select(match.line, match.start, match.end);
            return;
        }
        const buffer = this.terminal.buffer.active;
        const line = new LogicalText(buffer, find.text.firstRows[match.line] ?? 0, this.terminal.cols);
        const start = line.cellOf(match.start);
        const last = line.cellOf(match.end - 1);
        const length = (last.row - start.row) * this.terminal.cols + last.column - start.column + 1;
        this.terminal.select(start.column, start.row, length);
        this.#selected();
        this.terminal.scrollToLine(Math.max(0, start.row - Math.floor(this.terminal.rows / 2)));
    }

    /** Names the terminal and review mode after the session, but not `kept`, which keeps the name it has. */
    #showNames(kept?: Element): void {
        const label = this.#label;
        if (label === undefined) {
            return;
        }
        if (this.surface !== kept) {
            this.surface.setAttribute('aria-label', connectionName(label, this.#connection));
        }
        if (this.#review !== undefined && this.#review.element !== kept) {
            this.#review.element.setAttribute('aria-label', label.review);
        }
    }

    /** Speaks output through `speech`, but none while review mode is open, which has a notice of it (A11Y-03.5). */
    #announcerFor(speech: OutputSpeech): OutputAnnouncer {
        return new OutputAnnouncer(this.terminal, {
            ...speech,
            enabled: () => !this.reviewOpen && speech.enabled(),
        });
    }

    /** Shows and says once that output arrived below a scrolled-back view, after review mode closes if it is open. */
    #noticeOutputBelow(): void {
        const buffer = this.terminal.buffer.active;
        if (buffer.viewportY >= buffer.baseY || !this.#outputBelow.hidden) {
            return;
        }
        if (this.reviewOpen) {
            this.#belowReview = true;
            return;
        }
        this.#outputBelow.hidden = false;
        this.#options.onNotice?.({ kind: 'output-below' });
    }

    #clearOutputBelow(): void {
        const buffer = this.terminal.buffer.active;
        if (buffer.viewportY >= buffer.baseY) {
            this.#outputBelow.hidden = true;
        }
    }

    #syncPointerMode(): void {
        this.surface.dataset['mouse'] = this.terminal.modes.mouseTrackingMode === 'none' ? 'off' : 'on';
    }

    #forwardTerminalData(data: string): void {
        if (data !== FOCUS_IN && data !== FOCUS_OUT) {
            this.#deliver(data);
        }
    }

    #deliver(text: string): void {
        if (this.#connection === 'connected') {
            this.#options.onInput(text);
        }
    }

    #send(text: string): void {
        if (this.#displaced) {
            this.refuseInput('elsewhere');
            return;
        }
        if (this.#connection !== 'connected') {
            this.refuseInput(this.#connection);
            return;
        }
        this.#claimSize();
        if (!this.#options.onInput(text)) {
            this.refuseInput('opening');
            return;
        }
        this.#inputRefused.hidden = true;
        this.#scheduler.input();
        this.#blink.input();
        this.#announcer?.input(text);
        this.#commands.reset();
        this.terminal.clearSelection();
        this.terminal.scrollToBottom();
        this.#ats.placeCaret();
    }

    #inputSink() {
        return {
            send: (text: string): void => this.#send(text),
            paste: (text: string): void => {
                const confirm = this.#options.onPasteRequest;
                if (confirm !== undefined && pastedLines(text) > 1) {
                    confirm(text);
                } else {
                    this.paste(text);
                }
            },
            refuseEdit: (): void => {
                this.refuseInput(this.terminal.hasSelection() ? 'selection' : 'edit');
                this.#scheduler.request();
            },
            page: (direction: 'up' | 'down'): void => this.terminal.scrollPages(direction === 'up' ? -1 : 1),
            composing: (): void => {
                // Composing is typing: it goes to the cursor, which the view scrolls to and the rows must show by now.
                this.terminal.scrollToBottom();
                this.#ats.update();
                this.#ats.placeCaret();
            },
            composed: (): void => {
                this.#ats.resetRows();
                // At once: the next composition may start before a frame, over rows that would still be empty.
                this.#ats.update();
            },
        };
    }

    /** Empties the terminal, with what programs set in it and the commands marked in it. */
    #clear(): void {
        this.terminal.reset();
        this.#keyboard.reset();
        this.#cursor.reset();
        this.#marks.reset();
        this.#commands.reset();
        this.#reader.reset();
        this.#scheduler.request();
    }

    #fitted(size: { readonly cols: number; readonly rows: number }): void {
        const send = this.#shared.fitted(size);
        if (send !== undefined) {
            this.#options.onResize(send);
        }
    }

    #claimSize(): void {
        const before = this.#shared.foreign;
        const send = this.#shared.claim();
        if (send !== undefined) {
            this.#options.onResize(send);
            this.#showSharedSize(before);
        }
    }

    #showSharedSize(before: boolean): void {
        const foreign = this.#shared.foreign;
        this.#geometry?.setForcedSize(foreign ? this.#shared.shown : undefined);
        if (before !== foreign) {
            this.#describe();
            this.#options.onNotice?.({ kind: 'size', setElsewhere: foreign });
        }
    }

    #describe(): void {
        const ids = [this.#hints ? this.#hint.id : '', this.#shared.foreign ? this.#sizeNote.id : ''].filter(Boolean);
        if (ids.length === 0) {
            this.surface.removeAttribute('aria-describedby');
        } else {
            this.surface.setAttribute('aria-describedby', ids.join(' '));
        }
    }

    #listenFocus(request: () => void): void {
        const onFocus = (): void => {
            this.#claimSize();
            this.#cursor.setFocused(true);
            if (this.terminal.modes.sendFocusMode) {
                this.#deliver(FOCUS_IN);
            }
            request();
        };
        const onBlur = (): void => {
            this.#cursor.setFocused(false);
            if (this.terminal.modes.sendFocusMode) {
                this.#deliver(FOCUS_OUT);
            }
        };
        this.surface.addEventListener('focus', onFocus);
        this.surface.addEventListener('blur', onBlur);
        this.#cleanups.push(() => {
            this.surface.removeEventListener('focus', onFocus);
            this.surface.removeEventListener('blur', onBlur);
        });
    }

    /** Gives the element the focus leaves, for another or with the window, the name it was still to get. */
    #listenLeaving(host: HTMLElement): void {
        const onBlur = (): void => this.#showNames();
        host.addEventListener('blur', onBlur, { capture: true });
        this.#cleanups.push(() => host.removeEventListener('blur', onBlur, { capture: true }));
    }

    #listenOutputBelow(): void {
        const jump = (): void => {
            this.terminal.scrollToBottom();
            this.focus();
        };
        this.#outputBelow.addEventListener('click', jump);
        this.#cleanups.push(() => this.#outputBelow.removeEventListener('click', jump));
    }

    #listenWheel(): void {
        const onWheel = (event: WheelEvent): void => {
            const height = this.surface.getBoundingClientRect().height / Math.max(1, this.terminal.rows);
            const lines =
                Math.sign(event.deltaY) * Math.max(1, Math.round(Math.abs(event.deltaY) / Math.max(1, height)));
            event.preventDefault();
            this.terminal.scrollLines(lines);
        };
        this.surface.addEventListener('wheel', onWheel, { passive: false });
        this.#cleanups.push(() => this.surface.removeEventListener('wheel', onWheel));
    }
}

/** The element with the focus, while the window has it. */
function focusedElement(): Element | undefined {
    return document.hasFocus() ? (document.activeElement ?? undefined) : undefined;
}

function createSurface(fontSize: number): HTMLElement {
    const surface = document.createElement('div');
    surface.className = styles['surface'] ?? '';
    surface.contentEditable = 'true';
    surface.setAttribute('role', 'textbox');
    surface.setAttribute('aria-multiline', 'true');
    surface.setAttribute('spellcheck', 'false');
    surface.setAttribute('autocapitalize', 'off');
    surface.setAttribute('autocorrect', 'off');
    surface.setAttribute('translate', 'no');
    surface.tabIndex = 0;
    surface.style.fontFamily = TERMINAL_FONT_FAMILY;
    surface.style.fontSize = `${fontSize}px`;
    return surface;
}

function createHint(): HTMLElement {
    hintCounter += 1;
    const hint = document.createElement('span');
    hint.id = `trc-terminal-hint-${hintCounter}`;
    hint.hidden = true;
    return hint;
}

function createOutputBelow(): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.tabIndex = -1;
    button.hidden = true;
    button.dataset['outputBelow'] = '';
    button.className = styles['outputBelow'] ?? '';
    return button;
}

function createInputRefused(): HTMLElement {
    const notice = document.createElement('p');
    notice.hidden = true;
    notice.dataset['inputRefused'] = '';
    notice.className = styles['inputRefused'] ?? '';
    return notice;
}

function createMeasurer(fontSize: number): HTMLElement {
    const measurer = document.createElement('span');
    measurer.className = styles['measurer'] ?? '';
    measurer.setAttribute('aria-hidden', 'true');
    measurer.style.fontFamily = TERMINAL_FONT_FAMILY;
    measurer.style.fontSize = `${fontSize}px`;
    return measurer;
}

function loadTerminalFonts(): Promise<void> {
    const fonts = [`${TERMINAL_FONT_SIZE}px "Intel One Mono"`, `italic ${TERMINAL_FONT_SIZE}px "Intel One Mono"`];
    return Promise.all(fonts.map((font) => document.fonts.load(font))).then(
        () => undefined,
        () => undefined,
    );
}

function connectionName(label: TerminalLabel, connection: TerminalConnection): string {
    switch (connection) {
        case 'connected':
            return label.name;
        case 'disconnected':
            return label.disconnected;
        case 'reconnecting':
            return label.reconnecting;
    }
}

function refusalText(label: TerminalLabel, reason: InputRefusal): string {
    switch (reason) {
        case 'opening':
            return label.inputNotReady;
        case 'elsewhere':
            return label.inputElsewhere;
        case 'edit':
            return label.editRefused;
        case 'selection':
            return label.selectionRefused;
        case 'disconnected':
            return label.inputRefused;
        case 'reconnecting':
            return label.inputReconnecting;
    }
}
