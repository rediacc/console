---
title: "Security Incident Response"
description: "How Rediacc handles its own security incidents: the staged customer notices, the GDPR Art. 33(3) fields, the CRA reporting path, and what customers receive."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: en
---

This page describes what happens when Rediacc itself has a security incident, such as a compromise of its own systems or an actively exploited vulnerability in its products. Incidents inside a customer's own repositories are the customer's to investigate and report, and Rediacc provides the evidence tooling ([Incident response](/en/docs/incident-response)). Vulnerability reports from outside follow the [disclosure policy](/en/docs/security-disclosure-policy).

## Stages

Each incident has a clock that starts when Rediacc becomes aware of it. Information is released in stages, because the full picture is rarely known on day one and GDPR Art. 33(4) allows phased information.

| Stage | Due | Content |
|---|---|---|
| Early warning | Within 24 hours | What is known so far, and whether malicious acts are suspected |
| Notification | Within 72 hours | The nature of the incident, an initial assessment and the measures taken |
| Final report | Within one month of the notification; 14 days after a corrective or mitigating measure is available for an actively exploited vulnerability | A detailed description, the root cause, and applied and ongoing measures |

## Art. 33(3) fields

Every stage carries the four items of GDPR Art. 33(3):

1. The nature of the breach, with the categories and approximate number of data subjects and records.
2. The name and contact details of the contact point.
3. The likely consequences.
4. The measures taken or proposed, including measures to reduce adverse effects.

A value not yet known is marked as such, with the date by which it will be.

## What customers receive

When an incident affects an organization:

- Each stage arrives as a portal notice and an email to the owners, admins and the security contact. Notification preferences do not apply, because these are security communications.
- A portal banner links to the incident page, which shows every published stage.
- Each stage offers a STIX 2.1 bundle with the indicators of compromise for security tooling.

An organization that is not affected receives nothing. Owners and admins set the security contact in the portal.

## Regulatory reporting

- **GDPR.** Where Rediacc is processor, the staged notice informs the controller without undue delay (Art. 33(2)), and the controller decides on notifying its authority. Where Rediacc is controller, it notifies the competent supervisory authority within 72 hours where feasible (Art. 33(1)).
- **Cyber Resilience Act.** From 11 September 2026, Art. 14 of Regulation (EU) 2024/2847 requires a manufacturer to report an actively exploited vulnerability or severe incident to the designated CSIRT and ENISA through the single reporting platform, in the same 24-hour, 72-hour and final steps. One incident record feeds both the customer notice and the filing.

## Report a suspected incident

Anyone who suspects an incident affecting Rediacc, including a customer who sees unexpected behaviour in a Rediacc component, writes to [security@rediacc.com](mailto:security@rediacc.com).

## Related

- [Vulnerability disclosure policy](/en/docs/security-disclosure-policy)
- [Incident response](/en/docs/incident-response)
- [Incident reports](/en/docs/incident-reports)
