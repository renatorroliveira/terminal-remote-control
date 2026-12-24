/**
 * Offers the download for the visitor's computer, as well as the browser lets it tell (US-8.1). Without this script, or on a
 * system it doesn't know, the button leads to the Downloads page, which has every file. Nothing leaves the browser.
 */

/** The system and processor, or `undefined` for one that TRC doesn't run on or that the browser hides. */
async function detect() {
    const system = systemOf(navigator.userAgentData?.platform ?? navigator.userAgent);
    if (system === undefined) {
        return undefined;
    }
    try {
        const hints = await navigator.userAgentData?.getHighEntropyValues(['architecture']);
        return { system, processor: { arm: 'arm64', x86: 'x64' }[hints?.architecture] };
    } catch {
        return { system, processor: undefined };
    }
}

function systemOf(text) {
    if (/android|iphone|ipad|cros/i.test(text) || (/mac/i.test(text) && navigator.maxTouchPoints > 1)) {
        return undefined;
    }
    return [
        ['windows', /windows/i],
        ['macos', /mac/i],
        ['linux', /linux|x11/i],
    ].find(([, name]) => name.test(text))?.[0];
}

/** The files of the systems with two: the one for the usual processor, and the one for the other. */
const PROCESSORS = {
    macos: {
        usual: { label: 'Download for Macs with Apple silicon', file: 'macosArm64' },
        other: {
            processor: 'x64',
            label: 'Download for Macs with Intel',
            file: 'macosX64',
            note: 'For a Mac with an Intel processor, see all downloads.',
        },
    },
    windows: {
        usual: { label: 'Download for Windows', file: 'windowsX64' },
        other: {
            processor: 'arm64',
            label: 'Download for Windows on Arm',
            file: 'windowsArm64',
            note: 'For a PC with an Arm processor, see all downloads.',
        },
    },
};

/** What the button says and leads to, and the note under it for a guess that can be wrong. */
function offer({ system, processor }, files) {
    if (system === 'linux') {
        return {
            label: 'Download for Linux',
            url: files.linux,
            note: 'As a deb, an rpm, an AppImage, or from the Gentoo overlay.',
        };
    }
    const { usual, other } = PROCESSORS[system];
    const { label, file } = processor === other.processor ? other : usual;
    return { label, url: files[file], note: processor === undefined ? other.note : undefined };
}

const place = document.querySelector('[data-download]');
const found = await detect();
if (place && found) {
    const { label, url, note } = offer(found, place.dataset);
    const button = place.querySelector('.button');
    if (url) {
        button.textContent = label;
        button.href = url;
        const text = place.querySelector('.download-note');
        text.textContent = note ?? '';
        text.hidden = note === undefined;
        place.closest('[hidden]')?.removeAttribute('hidden');
    }
}
