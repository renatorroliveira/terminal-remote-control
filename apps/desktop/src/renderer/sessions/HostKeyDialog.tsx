import { useEffect, useState } from 'react';
import { Button, Dialog, Heading, Input, Label, Modal, ModalOverlay, TextField } from 'react-aria-components';
import { useIntl } from 'react-intl';
import { useStore } from 'zustand';
import type { PresentedHostKey } from '../../shared/connection';
import { BUTTON, PRIMARY_BUTTON } from '../ui/buttons';
import styles from '../ui/dialog.module.css';
import { keepReadOnly } from '../ui/read-only-text';
import { keyOwner } from './host-key-owner';
import { hostKeyDialogMessages } from './host-messages';
import { sidebarMessages } from './messages';
import type { WorkspaceController } from './workspace-controller';
import type { HostEntry } from './workspace-model';

/** What the host-key dialog acts on. */
export interface HostKeyDialogProps {
    readonly workspace: WorkspaceController;
}

/**
 * How long Trust waits after the question appears. The next question's Trust is where the last one's was, so the second
 * click of a double click would trust a key nobody read; Firefox's security dialogs wait as long.
 */
const TRUST_DELAY_MS = 1_000;

/** A host waiting for the user to trust or reject its key. */
interface HostKeyQuestion {
    readonly host: HostEntry;
    readonly key: PresentedHostKey;
}

/**
 * Asks whether to trust an unknown host key (US-1.2.1), with no time limit: the machine that presented it, the key type
 * and the SHA-256 fingerprint in a read-only field the user can select and copy. Trust records the key in known_hosts;
 * Reject or Escape aborts the connection. Hosts that ask at once are asked about one at a time, each in a dialog of its
 * own that starts with focus on the fingerprint.
 */
export function HostKeyDialog({ workspace }: HostKeyDialogProps) {
    const question = useHostKeyQuestion(workspace);
    const reject = (): void => {
        if (question !== undefined) {
            workspace.rejectHostKey(question.host.id);
        }
    };
    const trust = (): void => {
        if (question !== undefined) {
            workspace.acceptHostKey(question.host.id, question.key.fingerprint);
        }
    };
    return (
        <ModalOverlay
            isOpen={question !== undefined}
            onOpenChange={(open) => open || reject()}
            className={styles['overlay'] ?? ''}
        >
            <Modal className={styles['modal'] ?? ''}>
                {question !== undefined && <QuestionContent question={question} onTrust={trust} onReject={reject} />}
            </Modal>
        </ModalOverlay>
    );
}

/**
 * The question on screen: it stays until its host has the answer or stops asking, whoever else asks meanwhile. The
 * next one waits for the frame in which the closed dialog gives focus back, so it opens as a new dialog, and focus
 * returns to where it was before the first one once the last is answered (A11Y-05.8).
 */
function useHostKeyQuestion(workspace: WorkspaceController): HostKeyQuestion | undefined {
    const hosts = useStore(workspace.store, (state) => state.hosts);
    const [shown, setShown] = useState<PresentedHostKey>();
    const waiting = hosts.flatMap((host) => (host.state.status === 'host-key' ? [{ host, key: host.state.key }] : []));
    const question = waiting.find(({ key }) => key === shown);
    const next = question === undefined ? waiting[0]?.key : undefined;
    useEffect(() => {
        if (next === undefined) {
            return undefined;
        }
        const frame = requestAnimationFrame(() => setShown(next));
        return () => cancelAnimationFrame(frame);
    }, [next]);
    return question;
}

function QuestionContent(props: {
    readonly question: HostKeyQuestion;
    readonly onTrust: () => void;
    readonly onReject: () => void;
}) {
    const intl = useIntl();
    const { host, key } = props.question;
    const values = { owner: keyOwner(host.destination, key), host: host.destination, machine: key.host };
    return (
        <Dialog role="alertdialog" aria-describedby="trc-host-key-text" className={styles['dialog'] ?? ''}>
            <Heading slot="title" className={styles['heading'] ?? ''}>
                {intl.formatMessage(hostKeyDialogMessages.title, values)}
            </Heading>
            <p id="trc-host-key-text" className={styles['text']}>
                {intl.formatMessage(hostKeyDialogMessages.explanation, { ...values, type: key.type })}
            </p>
            <TextField value={key.fingerprint} className={styles['field'] ?? ''}>
                <Label>{intl.formatMessage(hostKeyDialogMessages.fingerprint)}</Label>
                <Input ref={keepReadOnly} autoFocus className={styles['input'] ?? ''} />
            </TextField>
            <div className={styles['actions']}>
                <Button className={BUTTON} onPress={props.onReject}>
                    {intl.formatMessage(sidebarMessages.reject)}
                </Button>
                <TrustButton onTrust={props.onTrust} />
            </div>
        </Dialog>
    );
}

/**
 * Trust, which waits `TRUST_DELAY_MS`. It is only marked unavailable meanwhile, as a disabled button would leave the Tab
 * order and could not say why; nothing is announced when it becomes available (A11Y-05).
 */
function TrustButton({ onTrust }: { readonly onTrust: () => void }) {
    const intl = useIntl();
    const canTrust = useAfter(TRUST_DELAY_MS);
    const waiting = canTrust ? {} : { 'aria-disabled': true, 'aria-describedby': 'trc-host-key-wait' };
    return (
        <>
            <Button className={PRIMARY_BUTTON} onPress={() => canTrust && onTrust()} {...waiting}>
                {intl.formatMessage(sidebarMessages.trust)}
            </Button>
            {!canTrust && (
                <span id="trc-host-key-wait" hidden>
                    {intl.formatMessage(hostKeyDialogMessages.trustWaits)}
                </span>
            )}
        </>
    );
}

/** Whether `delayMs` have passed since the component appeared. */
function useAfter(delayMs: number): boolean {
    const [passed, setPassed] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setPassed(true), delayMs);
        return () => clearTimeout(timer);
    }, [delayMs]);
    return passed;
}
