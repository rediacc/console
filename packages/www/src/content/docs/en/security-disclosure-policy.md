---
title: "Vulnerability Disclosure Policy"
description: "How to report a security vulnerability in Rediacc: scope, safe harbour, how to report, and what response times to expect."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: en
---

Rediacc welcomes reports of security vulnerabilities in its products and services. This policy states what is in scope, how to report, and what a reporter can expect. The machine-readable contact file is at `/.well-known/security.txt` (RFC 9116).

## Scope

In scope:

- The `rdc` CLI and the `renet` machine orchestrator.
- The account server, its web portal and its API.
- The Rediacc websites under `rediacc.com` and `rediacc.cloud`.
- Release artifacts: binaries, container images and installers.

Out of scope:

- Findings that need physical access to a machine, or an endpoint the reporter already controls.
- Denial of service by volume, spam, and social engineering of staff.
- Automated scanner reports with no demonstrated impact.
- Vulnerabilities in third-party software that Rediacc redistributes unchanged. Those go to the upstream project, with a copy welcome here.

## How to report

Send the report to [security@rediacc.com](mailto:security@rediacc.com), in English where possible, with:

1. The affected product and version, or the URL.
2. The steps to reproduce, or a proof of concept.
3. The expected impact.
4. Whether the issue is already public or exploited.
5. A contact address, and whether credit is wanted.

Real customer data stays out of the report: a minimal proof of access is enough.

## Safe harbour

Rediacc will not pursue or support legal action against a reporter who acts in good faith, which means the reporter:

- Tests only own accounts, machines and data, or assets Rediacc owns.
- Stops at proving the issue, without reading, changing, copying or deleting others' data.
- Does not degrade the service for other users.
- Reports promptly and keeps details private until the disclosure date.

Work within these limits is treated as authorised, and Rediacc will say so to a third party that asks.

## Response times

| Step | Target |
|---|---|
| Acknowledgement | 2 business days |
| First assessment, with severity | 5 business days |
| Status updates while open | At least every 14 days |
| Fix or mitigation, critical issue | 14 days from the assessment |
| Fix or mitigation, other confirmed issues | 90 days from the assessment |

A report that needs more time gets an explanation and a new date.

## Coordinated disclosure

Details are published with the fix, normally within 90 days of the first assessment. A reporter who wants earlier or later publication names a date, and both sides agree on one. A vulnerability already exploited in the wild is handled as an incident ([Security incident response](/en/docs/security-incident-response)).

## Credit

A confirmed report is credited in the release notes or advisory under the name or handle the reporter chooses. Rediacc does not run a paid bounty programme.

## Related

- [Security incident response](/en/docs/security-incident-response)
- [Account security and API](/en/docs/account-security)
