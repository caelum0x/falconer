#!/bin/bash
# Falconer, one command: install, build the app, create a testnet world if there is none, run the engine.
#   ./start.sh              AI falcons use GROQ_API_KEY (or FALCONER_ENV_FILE); without a key they replay
#   ./start.sh --keyless    no AI calls at all: recorded answers, marked as recorded
#   ./start.sh --watch      sign nothing, show the published season
set -euo pipefail
cd "$(dirname "$0")"

node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)' \
  || { echo "Falconer needs Node 22.18 or newer (found $(node -v))."; exit 1; }
# the lockfile was written by this pnpm; another version on the machine is left alone
PNPM="pnpm"
[ "$(pnpm -v 2>/dev/null)" = "12.23.0" ] || PNPM="npx --yes pnpm@12.23.0"

CI=true $PNPM install --frozen-lockfile
if [ -f app/package.json ]; then
  $PNPM --dir app run build || echo "The app did not build; the engine and its API still start."
fi
if [ "${1:-}" != "--watch" ] && [ ! -f .falconer/world.json ] && [ -f scripts/world.ts ]; then
  # testnet services time out now and then: the script continues from what is already there
  node scripts/world.ts --new || { sleep 10; node scripts/world.ts --new; } || echo "Could not create a world on testnet; running with the paper record."
fi
exec node --disable-warning=ExperimentalWarning engine/src/main.ts "$@"
