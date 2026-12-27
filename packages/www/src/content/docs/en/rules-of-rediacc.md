---
title: "Rules of Rediacc"
description: "The conventions an application must follow to run in a Rediacc repository: Rediaccfile, compose, deployment and common mistakes."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: en
---

# Rules of Rediacc

Every repository runs in an isolated environment with its own Docker daemon, an encrypted volume and a dedicated address range. An application that follows the rules on this page works there unchanged. Networking, storage, live migration and security have their own pages.

## Rediaccfile

- Every repository needs a `Rediaccfile`, a bash script with lifecycle functions.
- `up()` starts the services and `down()` stops them. `info()` is optional and reports status.
- The file is sourced, so it can use shell variables as well as environment variables.

| Variable | Description |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Root of the mounted repository |
| `REDIACC_NETWORK_ID` | Identifier of the repository's isolated environment |
| `REDIACC_REPOSITORY` | Repository GUID |
| `{SVCNAME}_IP` | Address of a service, with the service name in uppercase |

Minimal example:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Use `renet compose`, never `docker compose`.** It is the command of the Rediacc agent on the machine and applies network isolation, host networking, per-service addresses and service labels.
- **Do not set `network_mode`.** Host networking is forced on every service.
- **Do not set the labels that `renet compose` injects**, such as `rediacc.service_ip`. The labels to set by hand are listed under [Routing Labels](/en/docs/networking-labels).
- **`ports:` mappings are ignored.** Add `rediacc.service_port` for an HTTP route (a service without it gets none), and `rediacc.tcp_ports` or `rediacc.udp_ports` to forward other ports.
- **Do not start services with plain `docker run`.** Such a container is removed when the machine restarts or the repository is stopped, with everything it wrote outside a volume. Compose services that `up()` starts are created again at the next start.
- **Restart policies are safe.** They are managed automatically, and stopped containers are recovered.
- **Dangerous settings are rejected.** `privileged: true`, `pid: host`, `ipc: host` and host bind mounts to system paths fail, in compose and on the Docker API.

Inside every container, `SERVICE_IP` holds its own address and `REDIACC_NETWORK_ID` the identifier of the repository's environment.

## Deployment

| Command | Effect |
|---------|--------|
| `rdc repo up` | Mounts the volume when needed, then runs `up()` |
| `rdc repo down` | Runs `down()`; `--unmount` also stops the app's Docker and locks the volume |
| `rdc repo fork` | Creates an isolated copy with its own GUID and environment, ready in seconds for any size because it shares unchanged data with the original |
| `rdc repo promote <fork>` | Replaces the original's data with the fork's, keeping its identity; the old data stays as a backup fork, and `promote` on it reverts |

After a deploy, `repo up` and `repo fork --up` print the URL pattern for every service labelled with `rediacc.service_port`. Routes become active a few seconds later. A "Proxy is not running" warning in development environments is informational.

Promoting a tested fork is the safe upgrade path: fork, upgrade the fork, verify, then promote.

## Common mistakes

| Mistake | Instead |
|---------|---------|
| `docker compose` in the Rediaccfile | `renet compose` |
| `privileged: true` | Not needed. A service asks for single capabilities with a [label or `cap_add`](/en/docs/services-privileges#capability-labels) |
| Raw IPs in stored configuration | Service names, which resolve correctly in every fork |
| `rdc term connect -c` to work around a failing command | Report the failure with `rdc feedback report` |
| Leftovers after a legacy delete | `rdc machine prune <machine>` |

## Related

- [Networking Rules](/en/docs/rules-of-rediacc-networking) for addresses, routes and storage
- [Live Migration Rules](/en/docs/rules-of-rediacc-criu) for checkpoint and restore
- [Security Rules](/en/docs/rules-of-rediacc-security) for encryption, sandbox and host policies
- [Services](/en/docs/services)
- [Migration Guide](/en/docs/migration)
