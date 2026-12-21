---
title: "License Renewal on Machines"
description: "How machines renew their own licenses for unattended backups, and how to read a blocked backup."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: en
---

# License Renewal on Machines

Scheduled backups run unattended and need a license that has not expired. A fork's license lasts at most 7 days, and machines hold no account credentials. Self-renewal closes that gap: a machine renews from its own installed license, with no token and no login.

## How renewal works

Every license records the address of the account server that signed it. The machine presents its installed license to that server, which verifies its own signature and returns a fresh license with new validity. The machine installs and re-validates it. A machine serving two account servers renews against each. Renewal also re-binds the license to the machine after a VM migration.

Every scheduled backup tries a renewal first. The attempt is best effort, so a refusal, a network problem or an older Rediacc agent never prevents the backup itself. Renewal can also be run by hand on the machine:

```bash
sudo renet license renew
```

One lapsed repository does not block the others on the same machine.

## Why a renewal is refused

| Cause | Fix |
|---|---|
| The subscription lapsed, is suspended or is past its grace period | Billing. Renewal resumes once the subscription is active |
| The delegation certificate is expired or revoked | Renew the certificate on the on-premise server |
| The machine no longer matches and the 40-day grace has passed | Reissue from the current machine |
| On a plan provided at no charge, the renewal would put the organization over its machine limit, and the 30 days after its paid plan ended have passed (`RENEWAL_OVER_MACHINE_LIMIT`) | Remove a machine no longer in use, wait for an idle slot to free up 5 hours after its last activity, or choose a paid plan. On a paid plan this renewal is never refused |

A refused renewal leaves the installed license untouched, and the machine keeps running on it until it hard-expires.

## Read a blocked backup

When licensing refuses a backup, the machine records it. Check with:

```bash
rdc machine status <machine> --licenses
```

The `backups` column reads `BLOCKED` with the reason, and the same text is printed under the table as an error. The `renewed` column shows the outcome of the last unattended renewal, including the server's refusal code, which separates a billing problem from a certificate problem. A successful renewal or a backup that passes its check clears the marker. Nothing needs acknowledging.

## Related

- [What each operation needs](/en/docs/subscription-licensing-operations)
- [Machine slots and clusters](/en/docs/subscription-licensing-slots)
- [License Chain & Delegation](/en/docs/license-chain)
