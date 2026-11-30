#!/usr/bin/env bash
# ============================================================
# Irbid Silos — test and run everything
#
#   ./run_all.sh          check DB, install, setup, test, then start API + app
#   ./run_all.sh test     only the checks and tests (nothing keeps running)
#   ./run_all.sh start    skip the tests, just start API + app
#
# API: http://localhost:3000   App: http://localhost:5180
# ============================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
API="$ROOT/backend/replica-backend-node-js"
WEB="$ROOT/front_end"
MODE="${1:-all}"

c_ok=$'\e[32m'; c_err=$'\e[31m'; c_info=$'\e[36m'; c_off=$'\e[0m'
step() { echo; echo "${c_info}▶ $*${c_off}"; }
ok()   { echo "${c_ok}✔ $*${c_off}"; }
fail() { echo "${c_err}✖ $*${c_off}"; exit 1; }

env_get() { grep -E "^$1=" "$API/.env" 2>/dev/null | tail -1 | cut -d= -f2- | sed 's/[[:space:]]*#.*$//'; }
API_PORT="$(env_get PORT)"; API_PORT="${API_PORT:-3000}"
DB_HOST="$(env_get DB_HOST)"; DB_HOST="${DB_HOST:-localhost}"
DB_PORT="$(env_get DB_PORT)"; DB_PORT="${DB_PORT:-3306}"
DB_NAME="$(env_get DB_NAME)"
TEST_USERNAME="$(env_get TEST_USERNAME)"; TEST_PASSWORD="$(env_get TEST_PASSWORD)"

# ---------- 1. tools + database ----------
step "Checking tools and database"
command -v node >/dev/null || fail "Node.js is not installed"
command -v npm  >/dev/null || fail "npm is not installed"
ok "node $(node -v)"
[ -f "$API/.env" ] || { cp "$API/.env.example" "$API/.env"; echo "Created backend .env from .env.example — check DB settings"; }
if ! (exec 3<>"/dev/tcp/${DB_HOST/localhost/127.0.0.1}/$DB_PORT") 2>/dev/null; then
  fail "MySQL/MariaDB is not reachable on $DB_HOST:$DB_PORT — start XAMPP (MySQL) first"
fi
ok "database server on $DB_HOST:$DB_PORT, DB_NAME=$DB_NAME"

# ---------- 2. dependencies ----------
step "Installing dependencies (only if missing)"
[ -d "$API/node_modules" ] || npm --prefix "$API" install
[ -d "$WEB/node_modules" ] || npm --prefix "$WEB" install
ok "dependencies ready"

# ---------- 3. database setup (safe to repeat) ----------
step "Preparing the database (users / alerts / env_readings)"
npm --prefix "$API" run --silent setup || fail "database setup failed (see above)"

if [ "$MODE" != "start" ]; then
  # ---------- 4. tests ----------
  step "Backend unit tests"
  npm --prefix "$API" test --silent || fail "backend tests failed"
  ok "backend tests passed"

  step "Frontend type-check, tests and production build"
  (cd "$WEB" && npx tsc -b --noEmit) || fail "frontend type errors"
  npm --prefix "$WEB" test --silent || fail "frontend tests failed"
  npm --prefix "$WEB" run --silent build >/dev/null || fail "frontend build failed"
  rm -rf "$WEB/dist" "$WEB/node_modules/.tmp"
  ok "frontend type-check, tests and build passed"
fi

# ---------- 5. start API + app ----------
port_busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
port_busy "$API_PORT" && fail "port $API_PORT is already in use (another API running?)"
port_busy 5180 && fail "port 5180 is already in use (another frontend running?)"

step "Starting API (:$API_PORT) and app (:5180)"
node "$ROOT/scripts/dev.mjs" &
DEV_PID=$!
cleanup() { kill "$DEV_PID" 2>/dev/null || true; wait "$DEV_PID" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

for _ in $(seq 1 60); do
  curl -fs "http://localhost:$API_PORT/health" >/dev/null 2>&1 && curl -fs "http://localhost:5180/" >/dev/null 2>&1 && break
  sleep 0.5
done
curl -fs "http://localhost:$API_PORT/health" >/dev/null || fail "API did not start (see [api] lines above)"
ok "API is up"

if [ "$MODE" != "start" ]; then
  step "API smoke test (Postman collection)"
  [ -n "$TEST_USERNAME" ] || fail "Set TEST_USERNAME and TEST_PASSWORD in $API/.env (an account the Postman login checks can use)"
  if npx --yes newman@6 run "$API/postman_collections/Irbid_Silos_API.postman_collection.json" \
      --env-var "base_url=http://localhost:$API_PORT" --env-var "username=$TEST_USERNAME" --env-var "password=$TEST_PASSWORD" --reporters cli --color on 2>&1 | tail -25; then
    ok "Postman collection passed"
  else
    fail "Postman collection failed"
  fi
fi

if [ "$MODE" = "test" ]; then
  ok "All checks passed"
  exit 0
fi

echo
ok "Running — open http://localhost:5180 and sign in with your account. Ctrl+C stops both."
wait "$DEV_PID"
