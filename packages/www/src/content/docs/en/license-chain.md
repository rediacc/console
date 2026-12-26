---
title: "License Chain & Delegation"
description: "How Rediacc makes license issuance tamper-evident, and how delegated signing works for on-premise deployments."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: en
proofs:
  - id: delegated-key
    ref: private/account/src/services/delegation-cert.service.ts#DelegationCertService.create
    hash: '6559b3183597'
  - id: one-active
    ref: private/account/src/services/delegation-cert.service.ts#DelegationCertService.findLatestActive
    hash: '6b8e13e3f5c3'
---

# License Chain & Delegation

Every license an account server issues is recorded in an append-only ledger, and each entry is cryptographically linked to the one before it. Tampering, replays and license sharing become detectable on the machine itself. On-premise deployments extend this with a delegation certificate, which lets a local server sign licenses within the limits of a subscription.

## What the chain protects against

- **Skipped or reordered entries.** Sequence numbers are monotonic per subscription.
- **Modified history.** Each entry binds to every entry before it, so changing a past license invalidates all that follow.
- **Server rollback.** The Rediacc agent on each server remembers the highest sequence it has seen for each repository, so a server that goes back in time is rejected.

A machine rejects a license that fails any of these checks and reports the reason. Re-validating the license already installed is accepted, so repositories start normally every time.

## What a machine checks

| Check | Failure means |
|---|---|
| The signature is valid | The license was forged or altered |
| The sequence is not lower than the last one seen | The server rolled back the chain |
| A repeated sequence carries the same chain hash | A forked chain reused a number |
| The chain hash matches the license content | A chain entry was modified |

Only operations that validate at the full level read or advance the recorded chain state. Starting a repository never moves it. See [What each operation needs](/en/docs/subscription-licensing-operations).

## How a license is issued and renewed

The workstation requests a license while authenticated, and the server signs it with the next sequence number. Renewal runs from the machine, which holds no account credentials: the installed license itself is the proof of entitlement. A renewal keeps the repository identity and gets new validity windows. A renewal is never refused because of the number of machines, while a new license can be. See [License renewal on machines](/en/docs/subscription-licensing-renewal).

A renewal can be refused with one of these codes. A refusal leaves the installed license untouched.

| Code | Meaning |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | The signature or chain hash does not match the server's record |
| `INVALID_LICENSE_PAYLOAD` | The license is malformed |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | The attached delegation certificate failed, lapsed or was revoked |
| `LICENSE_IDENTITY_MISMATCH` | The machine is not the licensed one and the 40-day grace has passed |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | The subscription needs attention |
| `MACHINE_REMOVED` | The machine was removed from the account. See [Why a renewal is refused](/en/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | The repository belongs to a different subscription |
| `LICENSE_RENEWAL_FAILED` | Any other failure |

## Delegation for on-premise
<!-- proof: delegated-key, one-active -->

An on-premise server signs licenses with its own key, authorized by a delegation certificate from the upstream account server. The Rediacc agent verifies both levels: the certificate against Rediacc, then the license against the certificate. A machine rejects a license that exceeds the plan, the repository size or the total issuances in the certificate, or that is used after the certificate has lapsed. The on-premise server itself counts machines and monthly issuances. Each subscription has one active certificate, and customers manage it in the portal at **/account/delegation-certs**.

Validity, plan defaults, single-active enforcement and the portal workflow are in [Delegation certificates](/en/docs/license-chain-delegation). Offline renewal, fork detection and audits are in [Air-gapped renewal and audit](/en/docs/license-chain-air-gapped).

## Related

- [Delegation certificates](/en/docs/license-chain-delegation)
- [Air-gapped renewal and audit](/en/docs/license-chain-air-gapped)
- [On-Premise Installation](/en/docs/on-premise)
- [Subscription & Licensing](/en/docs/subscription-licensing)
- [Release Channels](/en/docs/release-channels)
