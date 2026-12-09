#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v node >/dev/null 2>&1; then
  echo "node is not on PATH." >&2
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "Missing .env in the project root. Copy .env.example to .env and set the paths." >&2
  exit 1
fi

echo "Updating Telegram CIDR in the active Clash Verge profile..."
node scripts/update-telegram.mjs

echo
echo "Syncing profiles and writing repository rule files..."
node scripts/sync-profiles.mjs

echo
echo "All steps finished."