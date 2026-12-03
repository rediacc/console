---
title: "On-Premise Licensing"
description: "How an on-premise server is licensed with a delegation certificate, and how to apply, renew and troubleshoot it."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: en
---

# On-Premise Licensing

An on-premise server issues licenses locally under a delegation certificate signed upstream. The certificate authorizes the server's own signing key and keeps it inside the subscription's plan limits. The cryptographic design is in [License Chain & Delegation](/en/docs/license-chain). This page covers the operations.

## One subscription, one install

A subscription holds at most one active delegation certificate. Each install enforces its limits against its own local ledger, so a second certificate would multiply the quota with no way to reconcile it. Separate environments such as staging, disaster recovery or another region need one subscription each. Creating a second active certificate is refused, with the existing certificate named and the choice of renewing (which preserves the chain) or revoking and recreating (which resets it).

## How the certificate arrives

The install generates the signing keys on the machine, and the logged-in account issues a certificate for that exact key. The install needs a login that can issue delegation certificates. An older login or a member without that scope is told to run `rdc auth login` again as an owner or admin with 2FA. Certificates can also be created in the portal under **Delegation certs**. For machines with no route to the account server, see [On-premise offline and CLI](/en/docs/on-premise-offline).

## Replace or renew a certificate

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

The command hands the certificate to the running server, which verifies it and answers. A server with outbound HTTPS to the account server renews automatically as expiry approaches, using a renewal-only token created during the install. A failed renewal keeps the current certificate until it expires and retries later.

## When a certificate is refused

A certificate the server refuses at boot does not stop it. The server starts on the free tier, license signing is unavailable, and `rdc server status` shows `cert REFUSED (reason)`. Run `rdc server cert apply` with a valid certificate to repair it. An expired certificate degrades the server to the free tier in the same way, and running services keep working.

| Reason | Cause |
|---|---|
| `malformed` | The file is not a valid certificate |
| `bad-signature` | Not signed by the configured upstream key |
| `wrong-key` | Issued for a different key than this server's |
| `expired` | Already past its validity |
| `not-newer` | Not newer than the certificate in force |
| `other-subscription` | Belongs to a different subscription |
| `chain-ahead`, `chain-fork` | Does not match the server's local issuance ledger |
| `no-upstream-key` | The server has no upstream key to verify with |

## Security properties

The delegation model defends against forged licenses (the server signs only within plan limits), certificate sharing across deployments (chain divergence is detected at renewal), multi-install quota bypass (one certificate per subscription) and rollback of the chain. The renewal token grants renewal only.

It does not defend against a leaked on-premise private key, which can sign licenses until the certificate expires. Revoke the certificate, issue a new one for a new key and treat licenses signed by the old key as suspect. The upstream master key is the root of trust.

## Related

- [On-Premise Installation](/en/docs/on-premise)
- [On-premise offline and CLI](/en/docs/on-premise-offline)
- [License Chain & Delegation](/en/docs/license-chain)
- [Subscription & Licensing](/en/docs/subscription-licensing)
