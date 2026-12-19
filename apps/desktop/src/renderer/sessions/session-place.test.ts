import { describe, expect, it } from 'vitest';
import { sessionPlace } from './session-place';

const HOME = '/home/jordan';

describe('sessionPlace: the last two folders of a working directory (P-48)', () => {
    it.each([
        ['/home/jordan', '~'],
        ['/home/jordan/', '~'],
        ['/home/jordan/src', '~/src'],
        ['/home/jordan/src/trc', 'src/trc'],
        ['/home/jordan/src/trc/apps', 'trc/apps'],
        ['/home/jordanna/x', 'jordanna/x'],
        ['/', '/'],
        ['/etc', '/etc'],
        ['/var/log', '/var/log'],
        ['/var/log/nginx', 'log/nginx'],
        ['//var//log///', '/var/log'],
    ])('shows %s as %s, the home folder as ~ counted as one folder', (cwd, place) => {
        expect(sessionPlace(cwd, HOME)).toBe(place);
    });

    it('keeps the whole path when the home folder is unknown or the root', () => {
        expect(sessionPlace('/home/jordan/src', undefined)).toBe('jordan/src');
        expect(sessionPlace('/srv/app', '/')).toBe('/srv/app');
    });

    it('shows nothing without an absolute working directory', () => {
        expect(sessionPlace(undefined, HOME)).toBeUndefined();
        expect(sessionPlace('', HOME)).toBeUndefined();
        expect(sessionPlace('src/trc', HOME)).toBeUndefined();
    });

    it('strips control characters, as working directories come from the host (SEC-06.4)', () => {
        expect(sessionPlace('/home/jordan/a\u001b[31mb', HOME)).toBe('~/a[31mb');
        expect(sessionPlace('E:\\Accounts\\jordan\\a\u001b[31mb', WINDOWS_HOME)).toBe('~\\a[31mb');
    });
});

const WINDOWS_HOME = 'E:\\Accounts\\jordan';

describe('sessionPlace: Windows working directories, as local Windows sessions report them (P-48, US-6.2)', () => {
    it.each([
        ['E:\\Accounts\\jordan', '~'],
        ['E:\\Accounts\\jordan\\', '~'],
        ['E:\\Accounts\\jordan\\src', '~\\src'],
        ['E:\\Accounts\\jordan\\src\\trc', 'src\\trc'],
        ['E:\\Accounts\\jordan\\src\\trc\\apps', 'trc\\apps'],
        ['e:\\accounts\\JORDAN\\src', '~\\src'],
        ['E:/Accounts/jordan/src', '~\\src'],
        ['E:\\Accounts\\jordanna\\x', 'jordanna\\x'],
        ['D:\\Accounts\\jordan\\src', 'jordan\\src'],
        ['C:\\', 'C:\\'],
        ['c:', 'C:\\'],
        ['D:\\tools', 'D:\\tools'],
        ['D:\\tools\\bin', 'D:\\tools\\bin'],
        ['D:\\tools\\bin\\x64', 'bin\\x64'],
        ['\\\\files\\team', '\\\\files\\team\\'],
        ['\\\\files\\team\\docs\\q4', '\\\\files\\team\\docs\\q4'],
        ['\\\\files\\team\\docs\\q4\\drafts', 'q4\\drafts'],
        ['\\\\?\\E:\\Accounts\\jordan\\src', '~\\src'],
        ['\\\\?\\UNC\\files\\team', '\\\\files\\team\\'],
        ['\\\\?\\unc\\files\\team\\docs\\q4\\drafts', 'q4\\drafts'],
    ])('shows %s as %s, with backslashes and the home folder as ~', (cwd, place) => {
        expect(sessionPlace(cwd, WINDOWS_HOME)).toBe(place);
    });

    it('never takes a Unix folder for a Windows home, nor the other way round', () => {
        expect(sessionPlace('/Accounts/jordan/src', WINDOWS_HOME)).toBe('jordan/src');
        expect(sessionPlace('E:\\home\\jordan\\src', HOME)).toBe('jordan\\src');
    });

    it('compares folder names one character at a time, as Windows does', () => {
        expect(sessionPlace('E:\\Accounts\\STRASSE\\x', 'E:\\Accounts\\strasse')).toBe('~\\x');
        expect(sessionPlace('E:\\Accounts\\straße\\x', 'E:\\Accounts\\STRASSE')).toBe('straße\\x');
        expect(sessionPlace('E:\\Accounts\\ıs\\x', 'E:\\Accounts\\IS')).toBe('ıs\\x');
        expect(sessionPlace('E:\\Accounts\\ſam\\x', 'E:\\Accounts\\sam')).toBe('ſam\\x');
        expect(sessionPlace('E:\\Accounts\\émile\\x', 'E:\\Accounts\\ÉMILE')).toBe('~\\x');
    });

    it('shows nothing for a path relative to a drive or a folder', () => {
        expect(sessionPlace('C:src', WINDOWS_HOME)).toBeUndefined();
        expect(sessionPlace('src\\trc', WINDOWS_HOME)).toBeUndefined();
    });
});
