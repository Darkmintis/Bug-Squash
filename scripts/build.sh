#!/usr/bin/env bash
# Check, test and build site/game.wasm. Run scripts/setup-ubuntu.sh once first.
set -euo pipefail
cd "$(dirname "$0")/.."

BLOOD_VERSION=0.0.23
BLOOD="${BLOOD:-$HOME/.local/blood-$BLOOD_VERSION/blood}"
export BLOOD_CC="${BLOOD_CC:-clang-19}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-/usr/lib/llvm-19/bin/wasm-ld}"

[ -x "$BLOOD" ] || { echo "error: no blood at $BLOOD (run scripts/setup-ubuntu.sh)" >&2; exit 1; }
mkdir -p site

(
  cd game
  echo "==> blood check"
  "$BLOOD" check
  echo "==> blood test"
  "$BLOOD" test
  echo "==> blood build"
  "$BLOOD" build bugsquash.root --target wasm32-unknown-unknown --emit cdylib --release -o ../site/game.wasm
)
echo "==> ok: site/game.wasm ($(wc -c < site/game.wasm) bytes)"
