/** Something a terminal reports for the shell to show or announce. */
export type TerminalNotice =
    /**
     * A copy took more lines than the OS sees selected (A11Y-04.7): it sees the first `SELECTION_CAP` of them in the
     * terminal, and `seen` of them, those on the page around the caret, in review mode.
     */
    | { readonly kind: 'copy-capped'; readonly lines: number; readonly seen?: number }
    /** A program on a host that allows it wrote the clipboard (SEC-06.1). */
    | { readonly kind: 'clipboard-written' }
    /** The program rang the bell (A11Y-08.2). */
    | { readonly kind: 'bell' }
    /** Output arrived below a viewport the user scrolled back (A11Y-08.4). */
    | { readonly kind: 'output-below' }
    /** Output arrived while review mode was open (A11Y-03.5). */
    | { readonly kind: 'review-output' }
    /** Another client set a shared session's size, which this terminal shows, or this one took it back (US-2.6.2). */
    | { readonly kind: 'size'; readonly setElsewhere: boolean }
    /** The user typed while the host was disconnected, or before the session attached; nothing was sent (US-1.14.2). */
    | { readonly kind: 'input-refused'; readonly reason: InputRefusal }
    /** A command shell integration marked finished, with its exit code when the shell gave one (US-5.2.2). */
    | { readonly kind: 'command-finished'; readonly exitCode: number | undefined };

/**
 * Why typing was not sent: the host is disconnected or reconnecting, the session is still opening or open on another
 * client, or an input method changed text the cursor is not at (A11Y-09.6).
 */
export type InputRefusal = 'disconnected' | 'reconnecting' | 'opening' | 'elsewhere' | 'edit' | 'selection';
