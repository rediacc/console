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
proofs:
  - id: cert-at-boot
    ref: private/account/src/services/delegation-cert-apply.service.ts#CertApplyService.loadBootCert
    hash: 'ecbd9780003a'
  - id: no-signing-without-cert
    ref: private/account/src/services/subscription.service.ts#SubscriptionService.assertCanSignOnPremise
    hash: '3f56ecb1bc31'
  - id: free-tier-relay
    ref: private/account/src/services/onprem-free-tier.service.ts#resolveOnPremTier
    hash: 'a68e3e6f39ad'
---

# On-Premise Licensing

An on-premise server issues licenses locally under a delegation certificate signed upstream. The certificate authorizes the server's own signing key and keeps it inside the subscription's plan limits. The cryptographic design is in [License Chain & Delegation](/en/docs/license-chain). This page covers the operations.

## One subscription, one install

A subscription holds at most one active delegation certificate. Each install enforces its limits against its own local ledger, so a second certificate would multiply the quota with no way to reconcile it. Separate environments such as staging, disaster recovery or another region need one subscription each. Creating a second active certificate is refused, with the existing certificate named and the choice of renewing (which preserves the chain) or revoking and recreating (which resets it).

## How the certificate arrives

The install generates the signing keys on the machine, and the logged-in account issues a certificate for that exact key. The install needs a login that can issue delegation certificates. An older login or a member without that scope is told to run `rdc auth login` again as an owner or admin with 2FA. Certificates can also be created in the portal under **Certificates**. For machines with no route to the account server, see [On-premise offline and CLI](/en/docs/on-premise-offline).

## Replace or renew a certificate

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

The command hands the certificate to the running server, which verifies it and answers. A server with outbound HTTPS to the account server renews automatically as expiry approaches, using a renewal-only token created during the install. A failed renewal keeps the current certificate until it expires and retries later.

## When a certificate is refused
<!-- proof: cert-at-boot, no-signing-without-cert, free-tier-relay -->

The server refuses a certificate at boot when it is malformed, was issued for a different key or was not signed by Rediacc. The server then sets it aside, keeps running and signs no licenses: a request for one is answered with 503 `DELEGATION_CERT_REFUSED`, and `rdc server status` shows `cert REFUSED (reason)`. The status also shows the free tier, but in that state the server can only pass requests for free licenses on to Rediacc, which needs an internet connection. Run `rdc server cert apply` with a valid certificate to repair it.

An expired certificate stays loaded, but the server signs no licenses with it. A request for one is answered with 503 `DELEGATION_CERT_EXPIRED`. The machines also reject the licenses issued earlier under the same certificate. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` and scheduled backups stop until a valid certificate is applied and the licenses are renewed. `repo up`, `repo exec`, `repo down` and autostart after a restart still work, and running services continue.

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

The delegation model defends against forged licenses (the server signs only within plan limits), certificate sharing across deployments (a renewed certificate fits only the chain of the server that asked for it), multi-install quota bypass (one certificate per subscription) and rollback of the chain. The renewal token grants renewal only.

It does not defend against a leaked on-premise private key, which can sign licenses until the certificate expires. Revoke the certificate, issue a new one for a new key and treat licenses signed by the old key as suspect. The upstream master key is the root of trust.

## Related

- [On-Premise Installation](/en/docs/on-premise)
- [On-premise offline and CLI](/en/docs/on-premise-offline)
- [License Chain & Delegation](/en/docs/license-chain)
- [Subscription & Licensing](/en/docs/subscription-licensing)
