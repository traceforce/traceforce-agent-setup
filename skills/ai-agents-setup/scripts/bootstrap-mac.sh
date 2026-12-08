#!/usr/bin/env bash
# Makes sure Node.js 18+ exists on macOS. If missing, downloads the official build into
# ~/.traceforce-agent-setup/node (no password, no PATH changes). Safe to re-run. Prints NODE=<path> last.
set -euo pipefail

DRY=0
[[ "${1:-}" == "--dry-run" ]] && DRY=1

say() { printf '==> %s\n' "$*"; }
node_ok() { local v; v=$("$1" --version 2>/dev/null) || return 1; v=${v#v}; [[ ${v%%.*} -ge 18 ]]; }

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This script is for macOS. On Windows use bootstrap-windows.ps1." >&2
  exit 2
fi

ROOT="$HOME/.traceforce-agent-setup"
DIR="$ROOT/node"
NODE=$(command -v node || true)

if [[ -n "$NODE" ]] && node_ok "$NODE"; then
  say "Node.js: $NODE ($("$NODE" --version))"
elif node_ok "$DIR/bin/node"; then
  NODE="$DIR/bin/node"
  say "Node.js: $NODE ($("$NODE" --version))"
else
  case "$(uname -m)" in
    arm64) ARCH=darwin-arm64 ;;
    x86_64) ARCH=darwin-x64 ;;
    *) echo "Unsupported Mac processor: $(uname -m)" >&2; exit 2 ;;
  esac
  # Column 10 is the LTS name, or "-". No awk exit: closing the pipe early makes curl fail.
  V=$(curl -fsSL https://nodejs.org/dist/index.tab | awk -F'\t' 'NR > 1 && $10 != "-" && !v { v = $1 } END { print v }') || V=""
  if [[ -z "$V" ]]; then
    echo "Could not reach nodejs.org to download Node.js. Check the network and run this again." >&2
    exit 1
  fi
  F="node-$V-$ARCH.tar.gz"
  NODE="$DIR/bin/node"
  say "Downloading Node.js $V to $DIR"
  if [[ $DRY -eq 0 ]]; then
    mkdir -p "$ROOT"
    T=$(mktemp -d "$ROOT/.download.XXXXXX")
    trap 'rm -rf "$T"' EXIT
    if ! (cd "$T" &&
          curl -fsSLO "https://nodejs.org/dist/$V/$F" &&
          curl -fsSL "https://nodejs.org/dist/$V/SHASUMS256.txt" | grep "  $F\$" > sums &&
          shasum -a 256 -c sums >/dev/null &&
          mkdir node && tar -xzf "$F" -C node --strip-components=1 &&
          node_ok node/bin/node); then
      echo "Could not download Node.js. Check the network and run this again." >&2
      exit 1
    fi
    # Only our own folder is replaced, and only after the new copy works.
    rm -rf "$DIR"
    mv "$T/node" "$DIR"
  fi
fi

echo "NODE=$NODE"
