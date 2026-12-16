## Scope and risk

The add-on uses a Docker image health check and the Supervisor Watchdog
setting. Cover the final image stage, the health command's exit status and
the fixed listener in the launcher. The manifest keeps its network entries.
The tests read the Dockerfile, launcher and manifest without starting the
add-on or invoking Docker.

## Levels and commands

- For acceptance criterion AC-5, run
  `node --test test/native-healthcheck.test.js` in the hosted checks.
  The test only executes the allowlisted Node argument array from the
  Dockerfile and calls the image check with a stub Docker executable.
  An in-memory preload supplies the probe response or transport error.
- After the hosted image build, run
  `docker image inspect --format '{{json .Config.Healthcheck}}' <built-image-id>`.
  Compare the exec-form command and timing fields with the source check.
  The interval, timeout and retries come from the standalone proxy Dockerfile
  referenced in the design. The design derives the start period from the
  Home Assistant startup observation.
  Read the `build` job in `.github/workflows/main.yml` and the pinned Node
  step in its `checks` job. The build job uses the same action and
  `.node-version` before executing `bash scripts/check.sh image`.
- On Home Assistant, record the installed versions and the container's
  health-check metadata. Confirm that Supervisor Watchdog is enabled. Observe
  a healthy registered proxy before inducing a controlled health failure of
  the running add-on. Record when Docker marks it unhealthy, when Supervisor
  restarts the add-on, and when health and registry presence return. Use the
  same observation window to measure time from failure to renewed registration.

## Cases and exit

- The last Docker stage declares exactly one native exec-form health check.
  The check polls the fixed loopback `/healthz` endpoint. The launcher passes
  both `--port 9090` and `--strict-port` in the arguments it forwards.
  The manifest has no legacy top-level watchdog key.
- The exact command exits successfully with a successful response and fails
  for a service-unavailable response or a rejected fetch. The test verifies
  the command before executing it and uses no network.
- The image check accepts the expected Docker metadata and rejects missing
  metadata, wrong command and wrong timing. A build failure leaves the
  inspect operation uncalled. A private command path contains only the
  fake Docker command and the utilities the image check needs.
- On the earlier revision the Dockerfile has no health check and the
  launcher omits strict port selection. The hosted source, command and image
  checks, followed by the Home Assistant recovery check, verify AC-5.

## Home Assistant recovery procedure

From this Mac use `ssh ha` and run the commands below in its remote Bash shell. Resolve the installed add-on slug and
its running container, then store the immutable container identifier as
`container`. Record `sudo docker exec hassio_cli ha apps info "$slug"`,
`sudo docker inspect --format '{{.Id}} {{.Image}} {{.RestartCount}} {{json .Config.Healthcheck}} {{json .State.Health}}' "$container"`,
and the server's proxy registration. Start observing Docker health and
lifecycle events and the Supervisor log before injecting the fault.

Compare the inspected health command with the JSON argument array in
`test/native-healthcheck.test.js`, including the Docker `CMD` prefix.
Check the resolved Node executable and the available launcher path with
`sudo docker exec "$container" sh -ec 'test "$(command -v node)" = /usr/bin/node && test ! -e /usr/local/bin/node && test ! -L /usr/local/bin/node'`.
Read the path with `sudo docker exec "$container" sh -c 'printf "%s\n" "$PATH"'`.
Confirm `/usr/local/bin` precedes `/usr/bin` and confirm Watchdog is enabled
before continuing.

Run the fault and its observer in the same remote Bash session. Set the
injection limit to `(interval + timeout) × retries + interval`. For this
image the values are 30 seconds, 5 seconds, and 3 retries, giving 135 seconds
including one extra observation interval. Abort if the inspected values differ.
At the deadline the launcher stops injecting failures and delegates to /usr/bin/node, even if the observing shell is lost. Only the marker-checked cleanup removes it.
For a restarted container allow 300 seconds after its start event for healthy
registration: round the observed Firefly 260.068-second startup up to the next
30-second health interval, then allow one additional interval.

```sh
marker="ttv-474-healthcheck-$(date +%s)-$$"
started=$(date +%s)
deadline=$((started + (30 + 5) * 3 + 30))
cleanup() {
  sudo docker exec "$container" sh -ec '
    target=/usr/local/bin/node
    if [ -f "$target" ] && [ ! -L "$target" ] && grep -Fxq "# $1" "$target"; then
      rm -- "$target"
    fi
  ' sh "$marker" || printf '%s\n' 'Check whether the original container was removed or is temporarily stopped.' >&2
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
if ! sudo docker exec -i "$container" sh -ec '
  target=/usr/local/bin/node
  test ! -e "$target" && test ! -L "$target"
  set -C
  { printf "#!/bin/sh\n# %s\ndeadline=%s\n" "$1" "$2"; cat; } > "$target"
  chmod 755 "$target"
' sh "$marker" "$deadline" <<'LAUNCHER'
if [ "$(date +%s)" -ge "$deadline" ]; then
  exec /usr/bin/node "$@"
fi
probe=$(cat <<'PROBE'
fetch('http://127.0.0.1:9090/healthz').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))
PROBE
)
if [ "$#" = 2 ] && [ "$1" = -e ] && [ "$2" = "$probe" ]; then
  printf '%s\n' 'Torrent TV controlled health-check failure' >&2
  exit 1
fi
exec /usr/bin/node "$@"
LAUNCHER
then
  printf '%s\n' 'Could not install the scoped health check failure.' >&2
  exit 1
fi
sudo docker events --since "$started" --until "$deadline" \
  --filter "container=$container" --format '{{.Time}} {{.Action}}' |
  awk '{ print; fflush() } $2 == "die" { exit }'
cleanup
```

Run the block in a subshell so its traps are scoped to the check. The event
stream ends on the container's exit or at the injection deadline.
Read Docker's health log for the failure marker and verify that the add-on
is still running when it becomes unhealthy. Observe the Supervisor restart
event and identify whether it restarted the same container or created a
replacement. If the original container is temporarily stopped, the expired launcher
passes through to the standard Node executable on its next invocation. Once the active container is running,
repeat the marker-scoped cleanup against the original identifier if it still
exists. Report any cleanup failure separately from the recovery observations.

For a replacement container, verify that its launcher path is clear.
If the old container still exists, verify that its owned launcher was
removed while that container was available. Confirm the active container
uses `/usr/bin/node`, Docker reports healthy, and the proxy is registered
again. Record elapsed time from the failed probe to renewed registration
using the recorded events. The same cleanup also permits observing restored
health if the watchdog did not restart the container.
