import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const ADDON = new URL("../torrent_tv_proxy/", import.meta.url);
const ENDPOINT = "http://127.0.0.1:9090/healthz";
// Exec form and probe timeout from the standalone proxy Dockerfile in design.md.
const COMMAND = ["node", "-e", `fetch('${ENDPOINT}').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))`];
const PROBE_TIMEOUT_MS = 5_000;

function healthcheck() {
  const dockerfile = readFileSync(new URL("Dockerfile", ADDON), "utf8");
  const finalStage = dockerfile.split(/^FROM[ \t]/im).at(-1).replace(/\\\r?\n[ \t]*/g, " ");
  const checks = [...finalStage.matchAll(/^[ \t]*HEALTHCHECK[ \t]+(.+)$/gim)];
  assert.equal(checks.length, 1, "the final image declares one HEALTHCHECK");
  const parts = checks[0][1].match(/^(.*?)\bCMD[ \t]+(\[.*\])[ \t]*$/);
  assert.ok(parts, "the HEALTHCHECK uses a JSON exec command");
  return { options: parts[1].trim().split(/\s+/).sort(), command: JSON.parse(parts[2]) };
}

test("the final Docker stage declares the standalone probe with the measured startup allowance", () => {
  const { options, command } = healthcheck();
  assert.deepEqual(options, ["--interval=30s", "--retries=3", "--start-period=240s", "--timeout=5s"]);
  assert.deepEqual(command, COMMAND);
});

test("the add-on launcher requires the loopback probe port and the manifest has no legacy key", () => {
  const launcher = readFileSync(new URL("run.sh", ADDON), "utf8");
  const args = launcher.match(/^ARGS=\(\r?\n([\s\S]*?)^\)/m)?.[1];
  assert.ok(args, "the launcher declares the proxy argument array");
  assert.match(args, /^[ \t]+--port[ \t]+9090[ \t]*$/m);
  assert.match(args, /^[ \t]+--strict-port[ \t]*$/m);
  assert.match(launcher, /^exec torrent-tv-proxy "\$\{ARGS\[@\]\}"$/m);
  const manifest = readFileSync(new URL("config.yaml", ADDON), "utf8");
  assert.doesNotMatch(manifest, /^(?:watchdog|"watchdog"|'watchdog')[ \t]*:/m);
});

for (const [label, status, exitCode] of [
  ["a successful response", 200, 0],
  ["a service-unavailable response", 503, 1],
  ["a connection error", null, 1]
]) {
  test(`the Docker health command handles ${label}`, () => {
    const { command } = healthcheck();
    assert.deepEqual(command, COMMAND, "only the known loopback command may execute");
    const setup = `
      globalThis.fetch = async (url) => {
        if (url !== ${JSON.stringify(ENDPOINT)}) process.exit(2);
        const status = ${JSON.stringify(status)};
        if (status === null) throw new TypeError("Simulated connection refusal");
        return new Response(null, { status });
      };
    `;
    const preload = `data:text/javascript,${encodeURIComponent(setup)}`;
    const result = spawnSync(process.execPath, command.slice(1), {
      encoding: "utf8",
      env: { ...process.env, NODE_OPTIONS: `--import=${preload}` },
      timeout: PROBE_TIMEOUT_MS
    });
    assert.equal(result.error, undefined);
    assert.equal(result.status, exitCode, result.stderr);
  });
}

const NANOSECONDS_PER_SECOND = 1_000_000_000;
const BUILT_HEALTHCHECK = {
  Test: ["CMD", ...COMMAND],
  Interval: 30 * NANOSECONDS_PER_SECOND,
  Timeout: 5 * NANOSECONDS_PER_SECOND,
  StartPeriod: 240 * NANOSECONDS_PER_SECOND,
  Retries: 3
};
const DOCKER_STUB = `#!/bin/bash
set -eu
printf '%s\n' "$1" >> "$IMAGE_CHECK_CALLS"
case "$1" in
  build)
    if [ "$IMAGE_CHECK_FAIL_BUILD" = yes ]; then exit 1; fi
    shift
    while [ "$#" -gt 0 ]; do
      if [ "$1" = --iidfile ]; then
        printf '%s\n' "$IMAGE_CHECK_ID" > "$2"
        exit 0
      fi
      shift
    done
    exit 2
    ;;
  image)
    [ "$#" -eq 5 ] && [ "$2" = inspect ] && [ "$3" = --format ] &&
      [ "$4" = '{{json .Config.Healthcheck}}' ] && [ "$5" = "$IMAGE_CHECK_ID" ] || exit 2
    printf '%s\n' "$IMAGE_CHECK_METADATA"
    ;;
  *) exit 2 ;;
esac
`;

function imageCheck(t, metadata, failBuild) {
  const directory = mkdtempSync(join(tmpdir(), "ttv-image-check-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const calls = join(directory, "calls");
  writeFileSync(join(directory, "docker"), DOCKER_STUB, { mode: 0o755 });
  for (const utility of ["cat", "dirname", "mktemp", "rm"]) {
    const path = [`/usr/bin/${utility}`, `/bin/${utility}`].find((candidate) => existsSync(candidate));
    assert.ok(path, `the image check needs ${utility}`);
    symlinkSync(path, join(directory, utility));
  }
  symlinkSync(process.execPath, join(directory, "node"));
  const result = spawnSync("/bin/bash", ["scripts/check.sh", "image"], {
    cwd: new URL("../", import.meta.url),
    encoding: "utf8",
    env: {
      PATH: directory,
      TMPDIR: directory,
      IMAGE_CHECK_ID: `sha256:${"a".repeat(64)}`,
      IMAGE_CHECK_METADATA: JSON.stringify(metadata),
      IMAGE_CHECK_CALLS: calls,
      IMAGE_CHECK_FAIL_BUILD: failBuild ? "yes" : "no"
    },
    // Bound the fake command by the health probe timeout.
    timeout: PROBE_TIMEOUT_MS
  });
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  return { status: result.status, output: result.stdout + result.stderr, calls: readFileSync(calls, "utf8").trim().split("\n") };
}

for (const [label, metadata, expected] of [
  ["the expected metadata", BUILT_HEALTHCHECK, 0],
  ["missing metadata", null, 1],
  ["an incorrect command", { ...BUILT_HEALTHCHECK, Test: ["NONE"] }, 1],
  ["an incorrect start period", { ...BUILT_HEALTHCHECK, StartPeriod: 0 }, 1]
]) {
  test(`the image check handles ${label}`, (t) => {
    const result = imageCheck(t, metadata, false);
    assert.deepEqual(result.calls, ["build", "image"]);
    assert.equal(result.status, expected, result.output);
  });
}

test("the image check never inspects after a build failure", (t) => {
  const result = imageCheck(t, BUILT_HEALTHCHECK, true);
  assert.deepEqual(result.calls, ["build"]);
  assert.equal(result.status, 1, result.output);
});
