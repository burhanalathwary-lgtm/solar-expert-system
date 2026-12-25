#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WIN_DIR="$ROOT_DIR/windows"
DIST_DIR="$ROOT_DIR/dist"
OUT_EXE="$DIST_DIR/solar-expert-system-windows-x64.exe"
OUT_LINUX_CHECK="$WIN_DIR/solar-expert-system-linux-check"

echo "[1/4] Building standalone web bundle..."
node "$ROOT_DIR/scripts/build-standalone.mjs"

echo "[2/4] Copying embedded web asset..."
mkdir -p "$WIN_DIR/assets" "$DIST_DIR"
cp "$DIST_DIR/solar-expert-system.html" "$WIN_DIR/assets/index.html"

echo "[3/4] Running native Linux self-test on exact Go launcher code..."
(cd "$WIN_DIR" && go build -o "$OUT_LINUX_CHECK" .)
"$OUT_LINUX_CHECK" --selftest
rm -f "$OUT_LINUX_CHECK"

echo "[4/4] Cross-compiling Windows x64 GUI executable..."
(cd "$WIN_DIR" && CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-H=windowsgui -s -w" -o "$OUT_EXE" .)

ls -lh "$OUT_EXE"
stat -c '%s bytes' "$OUT_EXE"
file "$OUT_EXE" || true
sha256sum "$OUT_EXE"
