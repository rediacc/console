---
title: "Troubleshooting: Distributions"
description: "Fix SELinux and AppArmor denials, package manager errors and a missing kernel module on supported server operating systems."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: en
---

# Troubleshooting: distributions

The supported server operating systems are Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 and Oracle Linux 10 ([Requirements](/en/docs/requirements)). They differ in security policy and package manager. Most setups work unchanged; the cases below cover the exceptions.

## SELinux denials

Fedora 43 and Oracle Linux 10 run SELinux in enforcing mode. Setup installs no custom policy. When setup fails with access denials, find them in the audit log:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

If a denial names a file path, relabel it with `restorecon -v /path` rather than disabling SELinux. To rule SELinux in or out temporarily, run `sudo setenforce 0`, then `sudo setenforce 1` once the relabel holds.

## AppArmor denials

Ubuntu 24.04 and openSUSE Leap 16.0 run AppArmor. When a container is blocked, look for the denial:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

A service that the profile blocks can name `security_opt: [apparmor=unconfined]` in its compose file. It then runs without this protection, so do it only where nothing else helps. See [Rules of Rediacc](/en/docs/rules-of-rediacc).

## Package manager errors

| OS | Error | Fix |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | A cache is briefly behind. Retry `apt-get update` after about 15 seconds |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Stale repository metadata. Run `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Run `sudo zypper refresh rediacc` once |

## A kernel module is missing

On RHEL 10, Rocky Linux 10 and AlmaLinux 10, `rdc machine setup` stops with a message that contains `failed to load` and `module`. A kernel module that Rediacc needs for its storage is missing.

The stock RHEL 10 kernel ships without this module, which is a distribution decision and not a Rediacc fault. Use Oracle Linux 10 instead: its default Unbreakable Enterprise Kernel includes it. See [Requirements](/en/docs/requirements).

## Related

- [Troubleshooting](/en/docs/troubleshooting)
- [Requirements](/en/docs/requirements)
