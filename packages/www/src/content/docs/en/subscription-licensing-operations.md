---
title: "What Each Operation Needs"
description: "Which repository operations need a valid license, what keeps working after a subscription ends, and how licensing failures recover."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: en
---

# What Each Operation Needs

A repository license binds one repository to one machine and one subscription. Operations are checked at one of four levels, and the level decides what an expired license or a lapsed subscription stops.

| Level | Operations | Expiry checked |
|---|---|---|
| Provisioning | `repo create`, `repo fork`, `repo commit` | Yes, and a license is issued first |
| Full | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, scheduled backups | Yes |
| Operate | `repo up`, `repo up --all`, `repo exec`, autostart on restart | No |
| None | `repo down`, `repo delete`, listing and read-only commands | No license needed |

Signatures, machine binding and repository binding are enforced at every level. Only the time windows are relaxed for operate, so an expired license can never stop a repository from running or shutting down.

A machine over the plan's limit takes no new work; what runs goes on. See [Machines and Clusters](/en/docs/subscription-licensing-slots).

## After a subscription ends

Running repositories keep working. Two rules apply to everything else:

- **Operations that need the account server** stop at once, because the server refuses to sign: `create`, `fork` and any refresh or renewal.
- **Operations that only need a valid installed license** continue until it hard-expires: `resize`, `expand` and backup transfer. A repository's license hard-expires 60 days after the subscription end date. A fork's license lasts at most 7 days, so fork-heavy machines rely on [self-renewal](/en/docs/subscription-licensing-renewal).

A lapsed subscription therefore stops fleet growth immediately, and growth of existing repositories after 60 days.

## Offline machines

Validation happens on the machine, so running commands need no connection to the account server. Signature verification cannot be disabled. An expired license must be replaced before `resize` or `expand`, either from the workstation or by the machine renewing itself.

## Moving a VM

A machine ID derives from hardware identifiers and changes when a provider migrates a VM. A license is accepted for 40 days from the day it was issued, also when the machine ID no longer matches. A refresh within that time binds it to the new ID. On a plan provided at no charge to an organization that has never paid, that grace is 72 hours. Within that time repositories keep running with no manual step, and after the refresh the moved machine counts as the same machine for the [number of machines](/en/docs/subscription-licensing-slots). Check with `rdc machine status <machine> --system --licenses`.

## Recovery from failures

| Result | Behaviour |
|---|---|
| `missing` | `rdc` authorizes if needed, refreshes licenses and retries once. Normal on first use inside a freshly forked datastore |
| `expired` | `rdc` refreshes licenses and retries once |
| `machine_mismatch` | Fails; reissue from the current machine |
| `repository_mismatch` | Fails; refresh licenses explicitly with `rdc plan refresh` |
| `identity_mismatch` | Fails; the repository does not match the installed license, for example a file copied from another datastore |
| `invalid_signature`, `sequence_regression` | Fails as an integrity problem |
| `cert_expired` | Every operation of the levels Provisioning and Full fails, while `repo up` and autostart keep working. Renew the delegation certificate |
| `cert_invalid` | Fails; reissue the certificate after fixing the violated limit |

Failing cases do not consume account refresh or issuance calls.

## Related

- [Subscription & Licensing](/en/docs/subscription-licensing)
- [License Chain & Delegation](/en/docs/license-chain)
- [Repositories](/en/docs/repositories)
