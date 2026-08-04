#!/usr/bin/env bash
# Run the dev server against the LOCAL Supabase stack (near-zero DB latency)
# instead of the cloud project in .env.local.
#
#   npm run db:local      # once per boot: start the local stack (Docker)
#   npm run dev:localdb   # dev server on :3001 wired to the local stack
#
# How it works: vite.config.ts's ensureEnv() only fills process.env keys that
# are NOT already set — so exporting the local stack's URL/keys here overrides
# the cloud values from .env.local while GEMINI_API_KEY etc. still load from it.
# Cloud dev (`npm run dev`, :3000) keeps working unchanged in parallel.
set -euo pipefail
cd "$(dirname "$0")/.."

STATUS=$(npx supabase status -o env 2>/dev/null) || {
  echo "Local Supabase stack is not running. Start it first:  npm run db:local" >&2
  exit 1
}

get() { echo "$STATUS" | grep "^$1=" | head -1 | cut -d= -f2- | tr -d '"'; }

export VITE_SUPABASE_URL="$(get API_URL)"
export VITE_SUPABASE_ANON_KEY="$(get ANON_KEY)"
export SUPABASE_SERVICE_ROLE_KEY="$(get SERVICE_ROLE_KEY)"
export VITE_NEXT_PUBLIC_APP_ENV=localdb

# Login-free local mode: server flag is non-production-gated AND only honored
# when the Supabase URL is a local stack (api/api-auth.ts). The VITE flag is a
# UI gate that exists only in this process — never in any .env file.
export ALLOW_INSECURE_LOCAL_AUTH=true
export VITE_ALLOW_LOCAL_NOAUTH=true

echo "▶ dev server → local Supabase at $VITE_SUPABASE_URL"
echo "⚠ AUTH DISABLED — login-free mode, local stack only (:3001). The cloud dev server (:3000) keeps normal login."
exec npx vite --port=3001 --host=0.0.0.0
