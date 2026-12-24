import { chmodSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { KnownHost } from '../shared/hosts';
import { KnownHosts } from './known-hosts';

/** Whether a mode of 0 keeps this process from reading its own file: not on Windows, nor for root. */
const MODES_REFUSE = process.platform !== 'win32' && process.getuid?.() !== 0;

function directory(): string {
    return mkdtempSync(join(tmpdir(), 'trc-hosts-'));
}

describe('KnownHosts (US-1.1.1, P-18)', () => {
    it('adds hosts in order and keeps them across restarts', async () => {
        const userData = directory();
        const hosts = new KnownHosts(userData);
        const first = await hosts.add('devbox-1', '~/.trc');
        const second = await hosts.add('me@10.0.0.5:2222', '~/.trc');
        expect(first).toMatchObject({ address: { destination: 'devbox-1' }, installRoot: '~/.trc' });
        expect(second.address).toEqual({ destination: 'me@10.0.0.5', port: 2222 });
        expect(first.id).toMatch(/^host-[0-9a-f]{16}$/);
        expect(await new KnownHosts(userData).list()).toEqual([first, second]);
    });

    it('keeps the hosts of a file a later version wrote, without the fields it does not know', async () => {
        const home = directory();
        const { id } = await new KnownHosts(home).add('devbox-1', '~/.trc');
        const file = join(home, 'hosts.json');
        const later = JSON.parse(readFileSync(file, 'utf8')) as { hosts: object[]; later?: number };
        later.hosts = later.hosts.map((host) => ({ ...host, later: { of: 'a later version' } }));
        writeFileSync(file, JSON.stringify({ ...later, later: 1 }));
        const [host] = await new KnownHosts(home).list();
        expect(host).toEqual({ id, address: { destination: 'devbox-1' }, installRoot: '~/.trc' });
    });

    it('returns the existing host when the same address is added again', async () => {
        const hosts = new KnownHosts(directory());
        const first = await hosts.add('devbox-1', '~/.trc');
        expect(await hosts.add(' devbox-1 ', '~/.trc')).toEqual(first);
        expect(await hosts.list()).toHaveLength(1);
    });

    it('refuses an address ssh could not use', async () => {
        const hosts = new KnownHosts(directory());
        await expect(hosts.add('-oProxyCommand=evil', '~/.trc')).rejects.toThrow(/not a host address/);
        expect(await hosts.list()).toEqual([]);
    });
});

describe('KnownHosts: forgetting, install locations and recent hosts (US-1.1.1, US-1.4.3, A11Y-11.9)', () => {
    it('forgets a host but keeps offering its address again, newest first and without repeats', async () => {
        const home = directory();
        const hosts = new KnownHosts(home);
        const first = await hosts.add('devbox-1', '~/.trc');
        await hosts.add('me@build:2222', '~/.trc');
        await hosts.add('devbox-1', '~/.trc');
        expect(await hosts.recent()).toEqual(['devbox-1', 'me@build:2222']);
        await hosts.remove(first.id);
        expect((await new KnownHosts(home).list()).map((host) => host.address.destination)).toEqual(['me@build']);
        expect(await new KnownHosts(home).recent()).toEqual(['devbox-1', 'me@build:2222']);
    });

    it('moves a host’s install location, and refuses one the bootstrap would not accept', async () => {
        const hosts = new KnownHosts(directory());
        const host = await hosts.add('devbox-1', '~/.trc');
        expect(await hosts.setInstallRoot(host.id, '/scratch/me/trc')).toEqual({
            ...host,
            installRoot: '/scratch/me/trc',
        });
        await expect(hosts.setInstallRoot(host.id, 'relative/path')).rejects.toThrow(/install location/);
        await expect(hosts.setInstallRoot('host-0000000000000000', '~/x')).rejects.toThrow(/no host/);
        expect((await hosts.list())[0]?.installRoot).toBe('/scratch/me/trc');
    });

    it('turns a host’s clipboard writes on and off from the settings page (SEC-06.1)', async () => {
        const hosts = new KnownHosts(directory());
        const host = await hosts.add('devbox-1', '~/.trc');
        expect(await hosts.setClipboardWrites(host.id, true)).toEqual({ ...host, allowClipboardWrites: true });
        expect(await hosts.setClipboardWrites(host.id, false)).toEqual(host);
        await expect(hosts.setClipboardWrites('host-0000000000000000', true)).rejects.toThrow(/no host/);
        expect((await hosts.list())[0]).toEqual(host);
    });

    it('turns a host’s shell integration off and on again, keeping only the off (US-5.1.3)', async () => {
        const hosts = new KnownHosts(directory());
        const host = await hosts.add('devbox-1', '~/.trc');
        expect(await hosts.setShellIntegration(host.id, false)).toEqual({ ...host, shellIntegrationOff: true });
        expect((await hosts.list())[0]).toEqual({ ...host, shellIntegrationOff: true });
        expect(await hosts.setShellIntegration(host.id, true)).toEqual(host);
        await expect(hosts.setShellIntegration('host-0000000000000000', false)).rejects.toThrow(/no host/);
    });

    it('keeps a host’s default shell until the user gives its own back (US-7.3.3)', async () => {
        const hosts = new KnownHosts(directory());
        const host = await hosts.add('devbox-1', '~/.trc');
        const zsh = { id: 'detected:zsh', name: 'zsh' };
        expect(await hosts.setDefaultShell(host.id, zsh)).toEqual({ ...host, defaultShell: zsh });
        expect((await hosts.list())[0]).toEqual({ ...host, defaultShell: zsh });
        expect(await hosts.setDefaultShell(host.id, undefined)).toEqual(host);
        await expect(hosts.setDefaultShell('host-0000000000000000', zsh)).rejects.toThrow(/no host/);
    });

    it('keeps This computer’s default shell as its only setting', async () => {
        const home = directory();
        const pwsh = { id: 'detected:pwsh', name: 'PowerShell 7' };
        await new KnownHosts(home, { localRoot: home }).setDefaultShell('local', pwsh);
        const [local] = await new KnownHosts(home, { localRoot: home }).list();
        expect(local?.defaultShell).toEqual(pwsh);
    });

    it('marks a host whose daemon the user removed, and clears the mark when it connects again (P-45)', async () => {
        const hosts = new KnownHosts(directory());
        const host = await hosts.add('devbox-1', '~/.trc');
        expect(await hosts.setDaemonRemoved(host.id, true)).toEqual({ ...host, daemonRemoved: true });
        expect((await hosts.list())[0]).toEqual({ ...host, daemonRemoved: true });
        expect(await hosts.setDaemonRemoved(host.id, false)).toEqual(host);
        await expect(hosts.setDaemonRemoved('host-0000000000000000', true)).rejects.toThrow(/no host/);
    });

    it('keeps a host’s clipboard-write permission, off unless hosts.json turns it on (SEC-06.1)', async () => {
        const home = directory();
        const host = { id: 'host-0123456789abcdef', address: { destination: 'build' }, installRoot: '~/.trc' };
        writeFileSync(
            join(home, 'hosts.json'),
            JSON.stringify({ hosts: [host, { ...host, id: 'host-fedcba9876543210', allowClipboardWrites: true }] }),
        );
        const hosts = await new KnownHosts(home).list();
        expect(hosts.map((entry) => entry.allowClipboardWrites)).toEqual([undefined, true]);
    });
});

describe('KnownHosts: This computer (US-4.1, US-4.2.1, P-56)', () => {
    it('lists This computer first, installing in the TRC home, before the hosts the user added', async () => {
        const home = directory();
        const hosts = new KnownHosts(home, { localRoot: home });
        const added = await hosts.add('devbox-1', '~/.trc');
        expect(await hosts.list()).toEqual([
            { id: 'local', address: { destination: 'localhost' }, installRoot: home, local: true },
            added,
        ]);
    });

    it('keeps This computer’s settings and never forgets or moves it', async () => {
        const home = directory();
        const hosts = new KnownHosts(home, { localRoot: home });
        await hosts.setClipboardWrites('local', true);
        await hosts.setDaemonRemoved('local', true);
        await hosts.setShellIntegration('local', false);
        await expect(hosts.remove('local')).rejects.toThrow(/This computer/);
        await expect(hosts.setInstallRoot('local', '/opt/trc')).rejects.toThrow(/This computer/);
        const [local] = await new KnownHosts(home, { localRoot: home }).list();
        expect(local).toEqual({
            id: 'local',
            address: { destination: 'localhost' },
            installRoot: home,
            local: true,
            allowClipboardWrites: true,
            daemonRemoved: true,
            shellIntegrationOff: true,
        });
    });

    it('writes This computer to hosts.json only while it has a setting of its own', async () => {
        const home = directory();
        const hosts = new KnownHosts(home, { localRoot: home });
        const added = await hosts.add('devbox-1', '~/.trc');
        const saved = (): readonly string[] =>
            (JSON.parse(readFileSync(join(home, 'hosts.json'), 'utf8')) as { hosts: { id: string }[] }).hosts.map(
                (host) => host.id,
            );
        await hosts.setClipboardWrites(added.id, true);
        expect(saved()).toEqual([added.id]);
        await hosts.setDaemonRemoved('local', true);
        expect(saved()).toEqual(['local', added.id]);
        await hosts.setDaemonRemoved('local', false);
        expect(saved()).toEqual([added.id]);
    });

    it('installs This computer in the TRC home it runs with, whatever hosts.json says', async () => {
        const home = directory();
        writeFileSync(
            join(home, 'hosts.json'),
            JSON.stringify({
                hosts: [{ id: 'local', address: { destination: 'localhost' }, installRoot: '/elsewhere', local: true }],
            }),
        );
        const [local] = await new KnownHosts(home, { localRoot: home }).list();
        expect(local?.installRoot).toBe(home);
    });
});

const first: KnownHost = {
    id: 'host-0123456789abcdef',
    address: { destination: 'build' },
    installRoot: '~/.trc',
    allowClipboardWrites: true,
};
const second: KnownHost = {
    id: 'host-fedcba9876543210',
    address: { destination: 'devbox', port: 2222 },
    installRoot: '/scratch/me/trc',
    defaultShell: { id: 'detected:zsh', name: 'zsh' },
};

/** A home whose `hosts.json` holds `text`. */
function homeWith(text: string): string {
    const home = directory();
    writeFileSync(join(home, 'hosts.json'), text);
    return home;
}

/** The names and contents of the copies kept beside `hosts.json`. */
function keptAside(home: string): Readonly<Record<string, string>> {
    const names = readdirSync(home).filter((name) => name !== 'hosts.json');
    return Object.fromEntries(names.map((name) => [name, readFileSync(join(home, name), 'utf8')]));
}

describe('KnownHosts: a hosts.json it cannot use, in part or at all (P-18)', () => {
    it('keeps every host when a later version added a field to a default shell', async () => {
        const later = { ...second, defaultShell: { ...second.defaultShell, args: ['-l'] } };
        const home = homeWith(JSON.stringify({ hosts: [first, later] }));
        const hosts = new KnownHosts(home);
        expect(await hosts.list()).toEqual([first, second]);
        await hosts.setClipboardWrites(first.id, true);
        expect(await new KnownHosts(home).list()).toEqual([first, second]);
        expect(keptAside(home)).toEqual({});
    });

    it('loses only the host it cannot read, and keeps the file that had it before the next change', async () => {
        const text = JSON.stringify({
            hosts: [first, { ...second, address: { destination: 42 } }, { ...second, id: 'host-00000000000000aa' }],
            recent: ['build', 7],
        });
        const home = homeWith(text);
        const hosts = new KnownHosts(home);
        expect((await hosts.list()).map((host) => host.id)).toEqual([first.id, 'host-00000000000000aa']);
        expect(await hosts.recent()).toEqual(['build']);
        expect(keptAside(home)).toEqual({});
        await hosts.add('new-box', '~/.trc');
        expect(await new KnownHosts(home).list()).toHaveLength(3);
        expect(keptAside(home)).toEqual({ 'hosts.unusable-1.json': text });
    });
});

describe('KnownHosts: a hosts.json it cannot read (P-18)', () => {
    it('keeps a mistyped file aside before the next change replaces it, once', async () => {
        const typo = JSON.stringify({ hosts: [first, second] }).replace('}]', '},]');
        const home = homeWith(typo);
        const hosts = new KnownHosts(home);
        expect(await hosts.list()).toEqual([]);
        expect(readFileSync(join(home, 'hosts.json'), 'utf8')).toBe(typo);
        await hosts.add('new-box', '~/.trc');
        await hosts.add('other-box', '~/.trc');
        expect(await new KnownHosts(home).list()).toHaveLength(2);
        expect(keptAside(home)).toEqual({ 'hosts.unusable-1.json': typo });
    });

    it.runIf(MODES_REFUSE)('never replaces a file it may not read, and says why a change failed', async () => {
        const text = JSON.stringify({ hosts: [first, second] });
        const home = homeWith(text);
        const file = join(home, 'hosts.json');
        chmodSync(file, 0o000);
        const hosts = new KnownHosts(home);
        expect(await hosts.list()).toEqual([]);
        await expect(hosts.add('new-box', '~/.trc')).rejects.toThrow(/hosts\.json.*EACCES/);
        chmodSync(file, 0o600);
        expect(readFileSync(file, 'utf8')).toBe(text);
        expect(await hosts.list()).toEqual([first, second]);
        await hosts.add('new-box', '~/.trc');
        expect(await hosts.list()).toHaveLength(3);
        expect(keptAside(home)).toEqual({});
    });
});
