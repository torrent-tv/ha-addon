## ADDED Requirements

### Requirement: The add-on image monitors proxy health

The add-on image SHALL check `http://127.0.0.1:9090/healthz` through Docker HEALTHCHECK and report failure for unsuccessful responses or transport errors. The add-on launcher SHALL require the same fixed proxy port. Release verification SHALL verify the running image's health check, enabled Supervisor Watchdog, restart after a controlled failure and renewed health and registration.

#### Scenario: The proxy becomes unhealthy

- **WHEN** the add-on image's health check reports failure and Docker marks the container unhealthy
- **THEN** the enabled Supervisor Watchdog can restart the add-on and the restarted proxy reports healthy and registers again
