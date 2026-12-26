---
title: "Cloud Provisioning"
description: "Create and destroy servers at a cloud provider from the rdc CLI, with setup and proxy configuration included."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: en
---

# Cloud Provisioning

Instead of creating a server by hand, register a cloud provider once and let `rdc machine provision` create the virtual machine, register it and set it up. Provisioning runs through [OpenTofu](https://opentofu.org/), which must be installed on the workstation.

## Prepare

1. Install OpenTofu from [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Register an SSH key with the config, so new servers trust it:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Export the provider API token in an environment variable. The token is never passed on the command line.

## Add a provider

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Option | Description |
|--------|-------------|
| `--provider <source>` | Known provider such as `linode/linode` or `hetznercloud/hcloud`. Only a few are tested. The settings for AWS, Azure and Google Cloud are not tested yet |
| `--source <source>` | OpenTofu source of a custom provider, with `--resource`, `--ipv4-output` and `--ssh-key-attr` to map it |
| `--token-env <var>` | Environment variable that holds the API token |
| `--region <region>`, `--type <type>`, `--image <image>` | Defaults for new machines |
| `--ssh-user <user>` | SSH user, `root` by default |

One of `--provider` or `--source` is required. `rdc provider list` shows registered providers and `rdc provider remove <name>` deletes one.

## Provision a machine

```bash
rdc machine provision prod-2 --provider my-linode
```

The command:

1. Creates the virtual machine.
2. Waits for SSH.
3. Registers the machine in the config.
4. Installs the Rediacc agent and its dependencies.
5. Configures the proxy and DNS, taking the base domain from sibling machines unless `--base-domain` is given.

`--region`, `--type` and `--image` override the provider defaults for one machine. `--no-infra` skips the proxy and DNS step, and `--debug` prints detailed output.

## Deprovision a machine

```bash
rdc machine deprovision prod-2
```

The command destroys the virtual machine and removes it from the config. It asks for confirmation unless `--force` is given, and works only for machines created with `machine provision`. `--archive-repos` archives the config entries of repositories placed on the machine, with credentials kept and restorable.

The command first lists the repositories on the machine. It is refused, with `--force` too, when one of them is not named by the current config or when the list cannot be read, because the repository of another config would be lost. A machine that is gone or no longer answers leaves the config with `rdc machine remove prod-2`, which destroys nothing. A server that still exists is then deleted at the provider.

## Related

- [Machine Setup](/en/docs/setup) for servers created by hand
- [Public Traffic Setup](/en/docs/setup-infrastructure) for the proxy and DNS step
- [Backup & Restore](/en/docs/backup-restore) to protect repositories before deprovisioning
