#!/usr/bin/env bash
# Stop hook: runs `pnpm check` before Claude ends its turn.
# Exit code 2 blocks the stop and sends the failure back to Claude.
set -u
input="$(cat)"
# Avoid an endless loop: if Claude is already continuing because of this hook, let it stop.
if printf '%s' "$input" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.exit(JSON.parse(s).stop_hook_active?0:1)}catch{process.exit(1)}})'; then
  exit 0
fi
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0
[ -f package.json ] || exit 0
if [ ! -d node_modules ]; then
  echo "Stop hook: node_modules missing, pnpm check skipped (run pnpm install)." >&2
  exit 0
fi
if ! output="$(pnpm check 2>&1)"; then
  {
    echo "pnpm check failed. Fix it before finishing:"
    printf '%s\n' "$output" | tail -40
  } >&2
  exit 2
fi
exit 0
