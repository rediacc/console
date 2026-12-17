---
title: "Machine Setup"
description: "Create a config, register a server, and provision it for encrypted repositories."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: en
---

# Machine Setup

A machine is a server that hosts repositories. Setting one up takes three commands: create a config, register the server, and provision it. Public traffic, storage backends and cloud provisioning are optional and covered on their own pages.

## Create a config

A config is a named file that holds SSH settings, machines and repository mappings. It is stored in `~/.config/rediacc/<name>.json`; the default config is `rediacc.json` and is created automatically on first use.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

`--renet-path <path>` overrides where the Rediacc agent lives on remote machines. To switch the key later, run `rdc config ssh set --key <path>`.

## Add a machine

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Option | Description |
|--------|-------------|
| `--ip <address>` | IP address or hostname of the server |
| `--user <username>` | SSH user, which needs `sudo` rights |
| `--port <port>` | SSH port, `22` by default |

The command fetches the server's SSH host keys. After a server is reinstalled, refresh them with `rdc machine scan-keys server-1`. List registered machines with `rdc machine list`.

## Provision the machine

```bash
rdc machine setup server-1
```

The command installs the matching Rediacc agent, Docker, containerd and the disk encryption tools, creates the `rediacc` system user, and prepares the datastore that holds encrypted repositories. It is safe to run again.

| Option | Description |
|--------|-------------|
| `--datastore-path <path>` | Datastore directory on the server, `/mnt/rediacc` by default |
| `--datastore-size <size>` | Disk share to allocate, `95%` by default; accepts `50G` or `1T` |
| `--offline` | Air-gapped setup: no package-manager calls, so Docker and its tools must already be installed |
| `--no-converge` | Skip restarting repository daemons that run an older runtime layout |
| `--debug` | Verbose output |

Datastore backends and resizing are in [Datastores](/en/docs/setup-datastore).

## Verify the connection

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

The first command runs one command over SSH. `rdc doctor` checks the local toolchain, the SSH key and the config. Failures are explained in [Troubleshooting](/en/docs/troubleshooting).

## Infrastructure configuration

A machine that serves public traffic needs a base domain, public addresses and a TLS contact. These are set with `rdc machine infra set` and pushed with `rdc machine infra push`. Options and DNS behaviour are in [Public Traffic Setup](/en/docs/setup-infrastructure).

## Multiple configs

Keep one config per environment and select it on any command with `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` prints the active config. The `REDIACC_CONFIG` environment variable selects one for a whole shell.

## Related

- [Datastores](/en/docs/setup-datastore) for local and Ceph storage
- [Public Traffic Setup](/en/docs/setup-infrastructure) for domains, TLS and DNS
- [Cloud Provisioning](/en/docs/setup-cloud-provisioning) to create servers from a provider
- [Requirements](/en/docs/requirements) for supported server operating systems
- [Repositories](/en/docs/repositories) for the next step
