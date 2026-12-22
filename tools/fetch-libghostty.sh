#!/bin/sh
# Downloads the libghostty-vt source and dependency tarballs named in tools/libghostty.manifest, verifies their
# minisign signatures and SHA-256 hashes, and extracts them into the build cache. The crate's build script never
# downloads anything; it only reads what this script verified (TECH_STACK D-14).
set -eu

here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=/dev/null
. "$here/libghostty.manifest"

cache="${TRC_CACHE_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/trc}/libghostty-vt/$version"
stamp="$cache/verified"
expected="$source_sha256 $deps_sha256"

# A cache checked by hash alone says so in its stamp, so a run with minisign checks its signatures again.
if [ -f "$stamp" ]; then
    verified=$(cat "$stamp")
    if [ "$verified" = "$expected" ] || { [ "${TRC_LIBGHOSTTY_HASH_ONLY:-}" = 1 ] && [ "$verified" = "$expected hash-only" ]; }; then
        echo "libghostty-vt $version already verified in $cache"
        exit 0
    fi
fi

# TRC_LIBGHOSTTY_HASH_ONLY=1 checks the pinned SHA-256 alone where minisign cannot be had: CI's Intel macOS runner,
# which Homebrew no longer serves; the other runners check the same pins' signatures in the same run (D-14).
signatures=1
if ! command -v minisign >/dev/null 2>&1; then
    if [ "${TRC_LIBGHOSTTY_HASH_ONLY:-}" = 1 ]; then
        echo "minisign is missing: checking the pinned SHA-256 alone (TRC_LIBGHOSTTY_HASH_ONLY)" >&2
        signatures=0
    else
        echo "minisign is required (brew install minisign, or your distribution's package)" >&2
        exit 1
    fi
fi
command -v curl >/dev/null 2>&1 || { echo "curl is required" >&2; exit 1; }

download="$cache/download"
rm -rf "$cache"
mkdir -p "$download"

sha256() {
    if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

fetch() {
    name=$1 sum=$2
    curl -fsSL --proto '=https' --tlsv1.2 -o "$download/$name" "$base_url/$version/$name"
    if [ "$signatures" = 1 ]; then
        curl -fsSL --proto '=https' --tlsv1.2 -o "$download/$name.minisig" "$base_url/$version/$name.minisig"
        minisign -Vq -P "$minisign_key" -m "$download/$name"
    fi
    [ "$(sha256 "$download/$name")" = "$sum" ] || { echo "SHA-256 mismatch for $name" >&2; exit 1; }
}

fetch "libghostty-vt-$version.tar.gz" "$source_sha256"
fetch "libghostty-vt-$version-deps.tar.gz" "$deps_sha256"

mkdir -p "$cache/src"
tar -xzf "$download/libghostty-vt-$version.tar.gz" -C "$cache/src"
tar -xzf "$download/libghostty-vt-$version-deps.tar.gz" -C "$cache/src"
if [ "$signatures" = 1 ]; then
    printf '%s' "$expected" > "$stamp"
else
    printf '%s' "$expected hash-only" > "$stamp"
fi
echo "libghostty-vt $version verified and extracted into $cache"
