//! Gives `trcd.exe` a Windows version resource, so Windows names it "TRC daemon" where it lists programs, such as
//! the startup apps in Settings and Task Manager, which name a program by its file description (US-6.2.1, P-100).
//! The resource file is written here, in the format the MSVC linker reads, so no resource compiler is needed.

use std::path::PathBuf;

const DESCRIPTION: &str = "TRC daemon";
const PRODUCT: &str = "TRC";
const ORIGINAL_NAME: &str = "trcd.exe";
/// US English, Unicode: the one language and code page the strings are in.
const LANGUAGE: u16 = 0x0409;
const CODE_PAGE: u16 = 0x04B0;

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    let windows = std::env::var("CARGO_CFG_TARGET_OS").is_ok_and(|os| os == "windows");
    let msvc = std::env::var("CARGO_CFG_TARGET_ENV").is_ok_and(|env| env == "msvc");
    if !(windows && msvc) {
        return;
    }
    let version = std::env::var("CARGO_PKG_VERSION").unwrap_or_default();
    let out = PathBuf::from(std::env::var_os("OUT_DIR").expect("cargo sets OUT_DIR"));
    let res = out.join("trcd.res");
    std::fs::write(&res, resource_file(&version)).expect("the version resource is written");
    println!("cargo:rustc-link-arg-bin=trcd={}", res.display());
}

/// A `.res` file holding one `RT_VERSION` resource: the empty entry every such file starts with, then the version.
fn resource_file(version: &str) -> Vec<u8> {
    let mut file = entry_header(0, 0, 0, 0, 0);
    let info = version_info(version);
    file.extend(entry_header(info.len(), 16, 1, 0x0030, LANGUAGE));
    file.extend(&info);
    pad(&mut file);
    file
}

/// A resource entry's header: its data size, the numeric type and name, memory flags and language.
fn entry_header(data_size: usize, kind: u16, name: u16, flags: u16, language: u16) -> Vec<u8> {
    let mut header = Vec::with_capacity(32);
    header.extend(u32_le(data_size));
    header.extend(32_u32.to_le_bytes());
    for word in [0xFFFF, kind, 0xFFFF, name] {
        header.extend(word.to_le_bytes());
    }
    header.extend(0_u32.to_le_bytes());
    header.extend(flags.to_le_bytes());
    header.extend(language.to_le_bytes());
    header.extend(0_u32.to_le_bytes());
    header.extend(0_u32.to_le_bytes());
    header
}

/// The `VS_VERSIONINFO` block: the fixed file information, then the strings and the translation they are in.
fn version_info(version: &str) -> Vec<u8> {
    let (most, least) = version_words(version);
    let mut fixed = Vec::with_capacity(52);
    for value in [
        0xFEEF_04BD,
        0x0001_0000,
        most,
        least,
        most,
        least,
        0x3F,
        0,
        0x0004_0004,
        1,
        0,
        0,
        0,
    ] {
        fixed.extend(u32::to_le_bytes(value));
    }
    let strings: Vec<Vec<u8>> = [
        ("FileDescription", DESCRIPTION),
        ("FileVersion", version),
        ("InternalName", "trcd"),
        ("OriginalFilename", ORIGINAL_NAME),
        ("ProductName", PRODUCT),
        ("ProductVersion", version),
    ]
    .into_iter()
    .map(|(key, value)| {
        let text = utf16z(value);
        block(key, &text, text.len() / 2, 1, &[])
    })
    .collect();
    let table = block(&format!("{LANGUAGE:04X}{CODE_PAGE:04X}"), &[], 0, 1, &strings);
    let string_info = block("StringFileInfo", &[], 0, 1, &[table]);
    let translation = [LANGUAGE.to_le_bytes(), CODE_PAGE.to_le_bytes()].concat();
    let var = block("Translation", &translation, translation.len(), 0, &[]);
    let var_info = block("VarFileInfo", &[], 0, 1, &[var]);
    block("VS_VERSION_INFO", &fixed, fixed.len(), 0, &[string_info, var_info])
}

/// One version-information block: its length, value length and type, its key, its value, then its children, each
/// part starting on a 32-bit boundary.
fn block(key: &str, value: &[u8], value_length: usize, kind: u16, children: &[Vec<u8>]) -> Vec<u8> {
    let mut bytes = vec![0; 2];
    bytes.extend(u16::try_from(value_length).expect("a short value").to_le_bytes());
    bytes.extend(kind.to_le_bytes());
    bytes.extend(utf16z(key));
    pad(&mut bytes);
    bytes.extend(value);
    for child in children {
        pad(&mut bytes);
        bytes.extend(child);
    }
    let length = u16::try_from(bytes.len()).expect("a short block").to_le_bytes();
    bytes[..2].copy_from_slice(&length);
    bytes
}

/// The version as Windows keeps it: major and minor in the first word, patch in the second.
fn version_words(version: &str) -> (u32, u32) {
    let mut parts = version
        .split(['.', '-', '+'])
        .map(|part| part.parse::<u32>().unwrap_or(0).min(0xFFFF));
    let (major, minor, patch) = (
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
    );
    ((major << 16) | minor, patch << 16)
}

fn utf16z(text: &str) -> Vec<u8> {
    text.encode_utf16().chain(Some(0)).flat_map(u16::to_le_bytes).collect()
}

fn u32_le(value: usize) -> [u8; 4] {
    u32::try_from(value).expect("a small resource").to_le_bytes()
}

fn pad(bytes: &mut Vec<u8>) {
    while !bytes.len().is_multiple_of(4) {
        bytes.push(0);
    }
}
