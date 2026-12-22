import type { ServiceInfo } from '@trc/protocol';
import type { IntlShape, MessageDescriptor } from 'react-intl';
import { connectStepMessages, touchMessage } from './host-messages';
import { hostStateMessages } from './messages';
import type { HostEntry } from './workspace-model';

/**
 * A host's connection state as text, such as "Connected": while connecting, the current step (US-1.4.5), or the
 * security-key prompt while ssh waits for a touch (US-1.3.2); a connected host that ends its sessions when the last
 * connection closes, or on this computer when the user logs out, says so (US-2.4.4, US-7.2.3); a host whose daemon the user removed, or that restarts or removes it, says
 * that instead (US-3.3.2, US-3.3.3, P-45).
 */
export function hostStateText(intl: IntlShape, host: HostEntry): string {
    const daemon = daemonStateMessage(host);
    if (daemon !== undefined) {
        return intl.formatMessage(daemon);
    }
    const state = host.state;
    if (state.status === 'connected') {
        return intl.formatMessage(hostStateMessages[connectedState(host, state.daemon.service)]);
    }
    if (state.status === 'connecting') {
        return state.touch === undefined
            ? intl.formatMessage(connectStepMessages[state.step])
            : intl.formatMessage(touchMessage, { host: host.destination });
    }
    return intl.formatMessage(hostStateMessages[state.status === 'host-key' ? 'hostKey' : state.status]);
}

/** What a daemon change under way, or a removed daemon, says instead of the connection state (US-3.3, P-45). */
function daemonStateMessage(host: HostEntry): MessageDescriptor | undefined {
    const { status } = host.state;
    if (host.daemonAction === 'removing') {
        return hostStateMessages.removingDaemon;
    }
    if (host.daemonAction === 'restarting' && status !== 'connected') {
        return hostStateMessages.restartingDaemon;
    }
    return host.daemonRemoved === true && (status === 'idle' || status === 'closed')
        ? hostStateMessages.daemonRemoved
        : undefined;
}

/**
 * Which message says that a host is connected and what ends its programs, where that is not plain: a host that ends them
 * with the last connection, and a Linux desktop, whose service manager decides what logging out does (US-7.2.3).
 */
function connectedState(
    host: HostEntry,
    service: ServiceInfo | undefined,
): 'connected' | 'connectedEndsAtLogout' | 'localEndsAtLogout' | 'localOutlivesLogout' {
    if (service?.sessionsEndAtLogout === true) {
        return host.local === true ? 'localEndsAtLogout' : 'connectedEndsAtLogout';
    }
    const linuxDesktop =
        service?.manager === 'systemd' || service?.manager === 'openrc' || service?.startsAtLogin === true;
    return host.local === true && linuxDesktop ? 'localOutlivesLogout' : 'connected';
}
