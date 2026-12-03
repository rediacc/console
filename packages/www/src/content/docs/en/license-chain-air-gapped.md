---
title: "Air-Gapped Renewal and Audit"
description: "Renew a delegation certificate without outbound access, detect shared certificates, and configure email for on-premise servers."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: en
---

# Air-Gapped Renewal and Audit

An on-premise install without outbound HTTPS access renews its delegation certificate through a signed file moved by hand. The same chain checks let Rediacc notice when a certificate has been shared.

## Renew a certificate offline

1. On the on-premise admin page, select **Download renewal request**. The file holds the local chain position and is signed by the install.
2. Move the file to a machine with portal access, by USB or encrypted email.
3. In the portal at **/account/delegation-certs**, select **Upload renewal request** and choose the file.
4. Download the new certificate and move it back to the on-premise server.
5. Upload it on the on-premise admin page.

The upstream refuses a request that is older than 7 days, was signed by a different key than the active certificate, or has no active certificate to renew. A request refused for a chain mismatch is a detected fork (below). A refused request leaves the current certificate in place.

The install keeps issuing licenses while the file is in transit. When the new certificate is uploaded, the install accepts it if it links to a known point in the local ledger. A certificate that is ahead of the local chain, or that disagrees with it, is rejected with `chain-ahead` or `chain-fork`. No write freeze is needed.

## Fork detection

Sharing a certificate, or running two servers from one, makes their chains diverge. At renewal the upstream compares the reported chain position with its own record. A mismatch is refused with `CHAIN_FORK_DETECTED` and the sequence where the chains diverged. The renewed certificate continues from the legitimate chain, so machines on a diverged copy reject new licenses.

## Periodic audit

On-premise servers can check chain integrity without renewing. The upstream replies valid, or names the first sequence where the chains differ. The default is a weekly audit, configured with the upstream audit address in the on-premise environment.

## Email transport

An on-premise server sends account email (magic links, password resets, security notices) over one of two transports, chosen at startup with `EMAIL_TRANSPORT`.

| Transport | Settings |
|---|---|
| `ses` (default) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Any SMTP server works, such as Exchange, Postfix, SendGrid or Mailgun. Templates are identical across transports.

## Related

- [Delegation certificates](/en/docs/license-chain-delegation)
- [License Chain & Delegation](/en/docs/license-chain)
- [On-Premise Installation](/en/docs/on-premise)
