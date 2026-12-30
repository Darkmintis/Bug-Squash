#!/usr/bin/env bash
# Install the Bug Squash build toolchain on Ubuntu 24.04 x86_64.
#   bash scripts/setup-ubuntu.sh
# It installs clang-19 and lld-19 with apt (asks for your sudo password) and
# unpacks a pinned, checksum-verified Blood into ~/.local/blood-<version>.
# It does not edit your shell profile.
set -euo pipefail

BLOOD_VERSION=0.0.23
BLOOD_SHA256=22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a
ARCHIVE="blood-${BLOOD_VERSION}-linux-x86_64.tar.gz"
URL="https://github.com/anomalyco/blood/releases/download/v${BLOOD_VERSION}/${ARCHIVE}"
DEST="$HOME/.local/blood-${BLOOD_VERSION}"

[ "$(uname -sm)" = "Linux x86_64" ] || { echo "error: Linux x86_64 only" >&2; exit 1; }

# 1. C compiler and WebAssembly linker from Ubuntu's own repositories.
sudo apt-get update
sudo apt-get install -y clang-19 lld-19 curl ca-certificates

# 2. Blood, only if this version is not there yet.
if [ ! -e "$DEST" ]; then
  mkdir -p "$HOME/.local"
  tmp=$(mktemp -d "$HOME/.local/blood-dl.XXXXXX")
  trap 'chmod -R u+w "$tmp" 2>/dev/null || true; rm -rf "$tmp"' EXIT
  curl -fL "$URL" -o "$tmp/$ARCHIVE"
  echo "$BLOOD_SHA256  $tmp/$ARCHIVE" | sha256sum -c -
  mkdir "$tmp/out"
  tar -xzf "$tmp/$ARCHIVE" -C "$tmp/out"
  [ -x "$tmp/out/blood" ] && [ -d "$tmp/out/std-store" ] ||
    { echo "error: unexpected archive layout" >&2; exit 1; }
  mv "$tmp/out" "$DEST"
fi

"$DEST/blood" --version
/usr/lib/llvm-19/bin/wasm-ld --version
echo
echo "ok. To use blood in this shell:"
echo "  export PATH=\"$DEST:\$PATH\" BLOOD_CC=clang-19 BLOOD_WASM_LD=/usr/lib/llvm-19/bin/wasm-ld"
