---
title: "NIS2 and DORA"
description: "How Rediacc addresses EU NIS2 cybersecurity directive and DORA digital operational resilience requirements."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: en
---

NIS2 and DORA set cybersecurity and operational resilience requirements for critical sectors and the EU financial sector. Rediacc supplies technical controls and incident evidence. Classification as an essential entity, risk assessments and filings stay with the organization.

## NIS2

[Directive (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) covers "essential" and "important" entities.

| Requirement | Rediacc capability |
|-------------|--------------------|
| Risk management (Art. 21) | Per-repository encryption at rest, per-repository isolation, SSH-only machine access, audit log. |
| Incident handling (Art. 21(2)(b)) | Per-repository network flow records and an investigation timeline with them are planned for paid plans and not available yet on the accounts that Rediacc hosts. Flow records show volume and destination, not content. |
| Business continuity (Art. 21(2)(c)) | `rdc repo push` and `rdc repo pull` to encrypted backup destinations, and forks for rollback. |
| Supply chain (Art. 21(2)(d)) | Repository data stays on the customer's machines, except hosted backups and what [the hosted command service](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) and the AI chat read. Hosted backups are stored encrypted at Cloudflare, a US company. Rediacc's account service remains a supplier, unless the customer runs it. With Rediacc AI, Anthropic is a further supplier in the chain. |
| Network security (Art. 21(2)(e)) | One Docker daemon and network per repository. |
| Encryption (Art. 21(2)(h)) | Every repository encrypted at rest with its own key. Config store encrypted on the client. |
| Access control (Art. 21(2)(i)) | SSH keys, scoped API tokens with IP binding, optional two-factor authentication. |
| Incident reporting (Art. 23) | Declaring an incident starts the 24-hour and 72-hour clocks. The month for the final report counts from the notification. |

### Incident reporting

Declare incident records the moment of awareness and runs three clocks from it: 24 hours for the early warning, 72 hours for the notification, and one calendar month after the notification for the final report. A signed report for each stage in PDF, JSON and STIX 2.1, with a field map to the Directive, is planned and not available yet on the accounts that Rediacc hosts.

Whether an incident is significant, and what is sent to the CSIRT or competent authority, stays the customer's judgement and filing. See [Incident Response](/en/docs/incident-response) and [Incident Reports](/en/docs/incident-reports).

## DORA

[Regulation (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) covers banks, insurers, investment firms and crypto-asset providers.

| Requirement | Rediacc capability |
|-------------|--------------------|
| ICT risk management (Art. 6) | Encryption, isolation, audit log and backup as the technical control layer. |
| Protection (Art. 9) | Per-repository encryption at rest, per-repository isolation, SSH-only access. |
| Detection (Art. 10) | Anomaly detectors for unusual traffic are planned and not available yet on the accounts that Rediacc hosts. The audit log supports per-user and per-team review. |
| Response and recovery (Art. 11) | Forks for rollback and recovery testing, plus multi-destination backup. |
| Third-party ICT risk (Art. 28-30) | Repository data stays on the institution's infrastructure, except hosted backups and what the hosted command service and the AI chat read. Hosted backups are stored encrypted at Cloudflare, a US company. Use of the Rediacc account service may still need to be registered as an ICT service. |
| Resilience testing (Art. 24-27) | Test against a fork instead of production. |

### Testing against a fork

1. Fork the production repository with `rdc repo fork`.
2. Run the tests against the fork.
3. Delete the fork with `rdc repo delete name:tag`.

The fork is a same-machine copy that holds production data, so access controls and any sanitization apply to it as to production.

## Related

- [Compliance overview](/en/docs/legal-overview)
- [Backup Destinations](/en/docs/backup-destinations)
- [Security Incident Response](/en/docs/security-incident-response)
