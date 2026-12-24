import { defineMessage, defineMessages } from 'react-intl';
import type { ConnectStep } from '../../shared/connection';
import type { KeyOwner } from './host-key-owner';

/** This computer's name, wherever a host is named (US-4.2.1). */
export const thisComputerMessage = defineMessage({
    id: 'host.thisComputer',
    defaultMessage: 'This computer',
    description: 'The name of the Mac the app runs on, listed first among the hosts, whose sessions run locally.',
});

/** Each step of reaching a host's daemon, shown and announced politely (US-1.4.5). */
export const connectStepMessages = defineMessages<ConnectStep>({
    connecting: { id: 'step.connecting', defaultMessage: 'Connecting', description: 'Connection step.' },
    checking: { id: 'step.checking', defaultMessage: 'Checking the daemon', description: 'Connection step.' },
    uploading: { id: 'step.uploading', defaultMessage: 'Uploading the daemon', description: 'Connection step.' },
    verifying: { id: 'step.verifying', defaultMessage: 'Verifying the daemon', description: 'Connection step.' },
    starting: { id: 'step.starting', defaultMessage: 'Starting the daemon', description: 'Connection step.' },
    handshake: {
        id: 'step.handshake',
        defaultMessage: 'Greeting the daemon',
        description: 'Connection step: the app and the daemon agree on a protocol version.',
    },
});

/** A connection step, naming the host, as announced. */
export const connectStepAnnouncement = defineMessage<{ host: string; step: string }>({
    id: 'announce.connectStep',
    defaultMessage: '{host}: {step}.',
    description: 'Announced politely at each step of connecting.',
});

/** The security-key prompt (US-1.3.2). */
export const touchMessage = defineMessage<{ host: string }>({
    id: 'host.touch',
    defaultMessage: 'Touch your security key for {host}',
    description: 'Shown and announced while ssh waits for a FIDO security key touch.',
});

/** Host actions in context menus and the palette (US-1.1.5, US-1.4.3, A11Y-11.9). */
export const hostActionMessages = {
    test: defineMessage<{ host: string }>({
        id: 'host.action.test',
        defaultMessage: 'Test connection to {host}',
        description: 'Host action.',
    }),
    installRoot: defineMessage<{ host: string }>({
        id: 'host.action.installRoot',
        defaultMessage: 'Change install location of {host}…',
        description: 'Host action that opens a dialog.',
    }),
    stopRetrying: defineMessage<{ host: string }>({
        id: 'host.action.stopRetrying',
        defaultMessage: 'Stop reconnecting to {host}',
        description: 'Host action while the host reconnects by itself (US-2.2.3).',
    }),
    details: defineMessage<{ host: string }>({
        id: 'host.action.details',
        defaultMessage: 'Details of {host}…',
        description: 'Host action that opens the host’s and its daemon’s details (US-3.3.1).',
    }),
    forget: defineMessage<{ host: string }>({
        id: 'host.action.forget',
        defaultMessage: 'Forget {host}…',
        description: 'Host action that asks for confirmation.',
    }),
    testPassed: defineMessage<{ host: string }>({
        id: 'host.testPassed',
        defaultMessage: 'The connection to {host} works.',
        description: 'Announced when a connection test succeeds.',
    }),
};

/** Who presented a key, for the texts that name it: `machine` is what ssh calls it, and `host` what the user does. */
type KeyOwnerValues = { owner: KeyOwner; host: string; machine: string };

/** The host key dialog (US-1.2.1). */
export const hostKeyDialogMessages = {
    title: defineMessage<KeyOwnerValues>({
        id: 'hostKey.title',
        defaultMessage:
            '{owner, select, jump {Trust the host key of {machine}, the jump host on the way to {host}?} alias {Trust the host key of {host} ({machine})?} other {Trust the host key of {host}?}}',
        description:
            'Dialog title. An alias is a host the user’s SSH configuration names; its real name or address follows in parentheses.',
    }),
    explanation: defineMessage<KeyOwnerValues & { type: string }>({
        id: 'hostKey.explanation',
        defaultMessage:
            '{owner, select, jump {{machine}, the jump host on the way to {host}, presented a {type} key that your known_hosts file doesn’t have.} alias {{host} ({machine}) presented a {type} key that your known_hosts file doesn’t have.} other {{host} presented a {type} key that your known_hosts file doesn’t have.}} Compare its fingerprint with one from {owner, select, jump {the jump host’s} other {the host’s}} administrator before you trust it.',
        description: 'Dialog text.',
    }),
    fingerprint: defineMessage({
        id: 'hostKey.fingerprint',
        defaultMessage: 'SHA-256 fingerprint',
        description: 'Label of the read-only field holding the fingerprint.',
    }),
    trustWaits: defineMessage({
        id: 'hostKey.trustWaits',
        defaultMessage: 'Available a second after the question appears, so a double click can’t trust a key unread.',
        description: 'Why the Trust button is unavailable at first, for screen readers.',
    }),
};

/** The Forget host confirmation (A11Y-11.9). */
export const forgetMessages = {
    title: defineMessage<{ host: string }>({
        id: 'forget.title',
        defaultMessage: 'Forget {host}?',
        description: 'Confirmation title.',
    }),
    body: defineMessage<{ host: string; root: string }>({
        id: 'forget.body',
        defaultMessage:
            'TRC removes {host} from your hosts and closes its connection. If you leave them, its sessions keep running on the host, and adding it again shows them. Otherwise TRC stops them, deletes the daemon and what it wrote in {root} on the host, and then forgets it.',
        description: 'Says what each way of forgetting a host deletes and what it keeps (US-3.3.4).',
    }),
    bodyNotConnected: defineMessage<{ host: string; root: string }>({
        id: 'forget.bodyNotConnected',
        defaultMessage:
            'TRC removes {host} from your hosts. TRC isn’t connected to {host}, so it can’t tell which sessions run there. If you leave them, any sessions keep running on the host, and adding it again shows them. Otherwise TRC connects, stops all of them, deletes the daemon and what it wrote in {root} on the host, and then forgets it.',
        description:
            'Says what each way of forgetting a host deletes and what it keeps, for a host that is not connected (US-3.3.4).',
    }),
    confirm: defineMessage({
        id: 'forget.confirm',
        defaultMessage: 'Forget and leave sessions running',
        description: 'Button: forget the host and leave its daemon and sessions on it.',
    }),
    remove: defineMessage({
        id: 'forget.remove',
        defaultMessage: 'Stop sessions, remove the daemon and forget',
        description: 'Button: stop every session, remove the daemon from the host, then forget the host.',
    }),
    cancel: defineMessage({ id: 'forget.cancel', defaultMessage: 'Cancel', description: 'Button.' }),
};

/** The install location dialog (US-1.4.3). */
export const installRootMessages = {
    title: defineMessage<{ host: string }>({
        id: 'installRoot.title',
        defaultMessage: 'Install location of {host}',
        description: 'Dialog title.',
    }),
    label: defineMessage({ id: 'installRoot.label', defaultMessage: 'Install location', description: 'Field.' }),
    hint: defineMessage({
        id: 'installRoot.hint',
        defaultMessage:
            'A folder on the host where TRC may run programs, such as ~/.trc or /scratch/you/trc. The next connection uses it.',
        description: 'Field instructions.',
    }),
    invalid: defineMessage({
        id: 'installRoot.invalid',
        defaultMessage: 'Type a path that starts with / or ~/.',
        description: 'Field error with its fix.',
    }),
    save: defineMessage({ id: 'installRoot.save', defaultMessage: 'Save', description: 'Button.' }),
    cancel: defineMessage({ id: 'installRoot.cancel', defaultMessage: 'Cancel', description: 'Button.' }),
};
