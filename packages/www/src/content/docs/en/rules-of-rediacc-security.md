---
title: "Security Rules"
description: "Encryption, credentials, sandboxing and host security policies for Rediacc repositories."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: en
---

# Security Rules

Repositories are encrypted at rest and isolated from each other. A few consequences affect how applications and operators work, and they are collected here.

## Encryption and credentials

- **Encryption is mandatory** for standard repositories, and each repository has its own key.
- **Credentials live in the CLI config**, `~/.config/rediacc/rediacc.json` for the default config. Losing the config means losing access to encrypted volumes, so back it up.
- **Never commit credentials.** Use `env_file`, per-repository secrets (see [Repositories](/en/docs/repositories-secrets)) and secrets generated in `up()`.
- **Isolation.** Each repository's Docker daemon, network and storage are separate from every other repository on the machine.

## Sandbox

AI agents work in fork-only mode by default. Each repository has its own SSH key, and every connection is sandboxed: other repositories are unreadable, home-directory writes are per-repository, and the kernel enforces the boundary.

`sudo` fails inside a sandbox with `no new privileges flag is set`. This is deliberate: the sandbox forbids privilege elevation, and the repository owner already has every permission needed inside the repository. Run privileged host work outside the sandbox, or from `up()` in a Rediaccfile deployed through `rdc repo up`.

## Host security policies

`rdc machine setup` installs no custom SELinux policy or AppArmor profile. Containers run under the host's default policy on every supported OS. Hosts that need stricter confinement at the container layer must configure it before deploying.

| OS | Default policy |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor with the standard Docker container profile |
| Fedora 43, Oracle Linux 10 | SELinux enforcing, standard container context; no extra policy |
| Debian 13 | AppArmor available but not enforced on all domains; the Docker profile still applies |

The one carve-out is a container labelled `rediacc.checkpoint=true`, which runs without AppArmor confinement (see [Live Migration Rules](/en/docs/rules-of-rediacc-criu)). If setup fails with SELinux denials, see [Troubleshooting](/en/docs/troubleshooting).

## Related

- [Rules of Rediacc](/en/docs/rules-of-rediacc)
- [Requirements](/en/docs/requirements)
- [Security Model](/en/docs/security-model)
