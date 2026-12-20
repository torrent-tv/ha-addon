#!/usr/bin/env bash
# The checks that need no secret: main.yml runs them one step each, so a run shows
# which one failed; dependencies.yml runs `all` on every commit it prepares.
#
#   bash scripts/check.sh tools | config | closure | image
#   bash scripts/check.sh all
set -euo pipefail
cd "$(dirname "$0")/.."

# The add-on directory: the Home Assistant add-on, and the root of its npm package.
ADDON=torrent_tv_proxy

tools() {
  # Security rule 6: Node (.node-version) and npm (packageManager) are exact versions,
  # and the runner provides exactly those. npm is the one bundled with that Node.
  local node_want npm_want
  node_want="v$(tr -d '[:space:]' < .node-version)"
  npm_want=$(node -p 'require("./'"$ADDON"'/package.json").packageManager.replace(/^npm@/, "")')
  if [ "$(node --version)" != "$node_want" ] || [ "$(npm --version)" != "$npm_want" ]; then
    echo "::error::node $(node --version) and npm $(npm --version) run here; the repository pins node $node_want and npm $npm_want"
    return 1
  fi
  echo "node $node_want and npm $npm_want"
}

config() {
  # package.json holds the add-on version; config.yaml, which the Supervisor reads, is a
  # copy that the `version` job writes from it (torrent-tv/meta#336).
  local want have
  want=$(node -p 'require("./'"$ADDON"'/package.json").version')
  have=$(sed -n 's/^version: "\(.*\)"$/\1/p' "$ADDON/config.yaml")
  if [ "$have" != "$want" ]; then
    echo "::error::$ADDON/config.yaml says version \"$have\"; $ADDON/package.json says $want"
    return 1
  fi
  echo "config.yaml states version $want"
}

closure() {
  # The image copies only the proxy's directory out of node_modules, so every package of the
  # proxy's tree must sit inside it in the lock. A package that the add-on also depends on
  # directly is shared at the top and would be left behind (self-contained.cjs).
  node "$ADDON/self-contained.cjs" "$ADDON/package-lock.json" @torrent-tv/proxy
}

image() (
  # The image installs the proxy with `npm ci` from package-lock.json and checks it in its
  # last stage (`torrent-tv-proxy --help`): a build that succeeds installed the locked
  # proxy and loaded its native modules. It does not start the proxy.
  local image_id_file image_id healthcheck
  image_id_file=$(mktemp)
  trap 'rm -f "$image_id_file"' EXIT
  docker build --iidfile "$image_id_file" --build-arg BUILD_VERSION=ci "$ADDON"
  image_id=$(cat "$image_id_file")
  healthcheck=$(docker image inspect --format '{{json .Config.Healthcheck}}' "$image_id")
  node - "$healthcheck" <<'NODE'
const assert = require("node:assert/strict");
const healthcheck = JSON.parse(process.argv[2]);
assert.ok(healthcheck, "the built image must declare a Docker health check");
assert.deepEqual(healthcheck.Test, [
  "CMD", "node", "-e",
  "fetch('http://127.0.0.1:9090/healthz').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
]);
// Docker reports durations in nanoseconds. Match the Dockerfile and OpenSpec.
const nanosecondsPerSecond = 1_000_000_000;
assert.equal(healthcheck.Interval, 30 * nanosecondsPerSecond);
assert.equal(healthcheck.Timeout, 5 * nanosecondsPerSecond);
assert.equal(healthcheck.StartPeriod, 240 * nanosecondsPerSecond);
assert.equal(healthcheck.Retries, 3);
console.log("The built image declares the expected Docker health check");
NODE
)

case "${1:-}" in
  tools) tools ;;
  config) config ;;
  closure) closure ;;
  image) image ;;
  all) tools && config && closure && image ;;
  *) echo "usage: bash scripts/check.sh tools|config|closure|image|all" >&2; exit 2 ;;
esac
