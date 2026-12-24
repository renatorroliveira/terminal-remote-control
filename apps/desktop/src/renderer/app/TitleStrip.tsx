import { useEffect, useRef } from 'react';
import { Button } from 'react-aria-components';
import { useIntl } from 'react-intl';
import { windowTitle } from '../../shared/window-title';
import { BUTTON } from '../ui/buttons';
import { MenuIcon } from '../ui/icons';
import { titleStripMessages } from './shell-messages';
import styles from './TitleStrip.module.css';

/** What the title strip asks of the window it heads. */
export interface WindowFrame {
    /** Opens the app's menus as one native menu at a point of the page; `byKeyboard` puts focus on its first item. */
    readonly openMenu: (at: { readonly x: number; readonly y: number }, byKeyboard: boolean) => void;
}

/** What the title strip shows and opens. */
export interface TitleStripProps {
    readonly frame: WindowFrame;
    /** The window's title: the app's name alone unless a session is open (A11Y-01.5). */
    readonly title?: string;
}

/**
 * The strip at the top of a Linux window, which the app draws itself (A11Y-13.4, S10): the Menu button, which holds
 * every menu, and the window's title, by which the window is dragged. The OS has the title already, so assistive
 * technology is not told it twice. F10 opens the menu too, except in the terminal, whose programs use it (A11Y-05). As a
 * menu bar does, the button gives focus back to where it was as the menu opens, so Copy and Paste act there (US-7.1.4).
 */
export function TitleStrip({ frame, title = windowTitle(undefined) }: TitleStripProps) {
    const intl = useIntl();
    const button = useRef<HTMLButtonElement>(null);
    const before = useRef<HTMLElement>(null);
    const open = (byKeyboard: boolean): void => {
        if (document.activeElement === button.current && before.current?.isConnected === true) {
            before.current.focus();
        }
        const box = button.current?.getBoundingClientRect();
        frame.openMenu({ x: box?.left ?? 0, y: box?.bottom ?? 0 }, byKeyboard);
    };
    const latest = useRef(open);
    latest.current = open;
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent): void => {
            const plain = !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
            if (event.key === 'F10' && plain && !event.defaultPrevented) {
                event.preventDefault();
                latest.current(true);
            }
        };
        const onFocus = (event: FocusEvent): void => {
            if (event.target instanceof HTMLElement && event.target !== button.current) {
                before.current = event.target;
            }
        };
        window.addEventListener('keydown', onKeyDown);
        document.addEventListener('focusin', onFocus);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('focusin', onFocus);
        };
    }, []);
    return (
        <header className={styles['strip'] ?? ''}>
            <Button
                ref={button}
                aria-haspopup="menu"
                className={`${BUTTON} ${styles['menu'] ?? ''}`}
                onPress={(event) => open(event.pointerType === 'keyboard' || event.pointerType === 'virtual')}
            >
                <MenuIcon />
                {intl.formatMessage(titleStripMessages.menu)}
            </Button>
            <span aria-hidden="true" className={styles['title'] ?? ''}>
                {title}
            </span>
        </header>
    );
}
