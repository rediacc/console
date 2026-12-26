---
title: Supported Systems and Checkpoint Limits
description: Supported operating systems and kernel requirements.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: en
---

# Supported Systems and Checkpoint Limits

Remote machines must run one of the CI-tested systems below and a kernel of **6.1 or later**. Setup rejects older kernels with a clear error. The list matches [Requirements](/en/docs/requirements).

## Supported operating systems

| OS | Minimum version | Default kernel |
|---|---|---|
| Ubuntu | 24.04 LTS (recommended) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Kernel 6.1 brings storage improvements that matter for large datastores, and it is required for the network isolation that separates repositories. Rocky Linux 10 and RHEL 10 are not supported, because their stock kernel ships without a storage module Rediacc needs. Oracle Linux 10 works because its Unbreakable Enterprise Kernel includes it.

All five systems provide the kernel features Rediacc needs, including cgroups v2. Landlock is required: Rediacc refuses repository-key shells and transfers when the sandbox check does not report it available. Four systems enable Landlock by default. Oracle Linux 10 needs it added to the boot `lsm=` list. See [Requirements](/en/docs/requirements).

## Checkpoint and restore limits

`--checkpoint` is not accepted in this version. The app starts from its disk. What the option needed until now is described in [Live Migration Rules](/en/docs/rules-of-rediacc-criu).

## Related

- [Requirements](/en/docs/requirements)
- [Limits & Quotas](/en/docs/limits)
