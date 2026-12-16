# Probe proxy health from the add-on image

The proxy exits after an unexpected torrent worker exit. Add a native Docker HEALTHCHECK to the add-on image so Home Assistant Supervisor can also restart a container that stays running but reports unhealthy when Watchdog is enabled. The add-on configuration linter rejects the legacy manifest URL. See [the issue](https://github.com/torrent-tv/meta/issues/474).
