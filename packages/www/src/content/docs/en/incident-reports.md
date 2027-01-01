---
title: "Incident Reports: Staged, Signed and Verifiable"
description: "Generate the early warning, notification and final report for an incident as JSON, STIX 2.1 or PDF, signed and verifiable, with fields mapped onto NIS2 and GDPR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: en
---

# Incident reports

A declared incident ([Incident response](/en/docs/incident-response)) produces three staged reports for filing with a regulator. The reports are planned and not available yet on the accounts that Rediacc hosts. Rediacc generates the documents from the evidence. Whether an incident is significant or reportable stays the customer's judgement, and every report says so. Rediacc files nothing on the customer's behalf.

## Stages

Each stage carries over the sections of the one before it.

| Stage | Due | Adds |
|---|---|---|
| Early warning | 24 hours after awareness | Header, timeline, indicators of compromise, suspected malicious and cross-border impact |
| Notification | 72 hours after awareness | Initial assessment, data impact and ATT&CK techniques |
| Final | One calendar month after the notification | Root cause and mitigation steps |

The final report follows a notification, so generate the notification first. Every fact says how it is known: observed in the evidence, entered by the customer, or inferred. An inferred fact carries a confidence and a reason. The assessment, data categories, Member States, suspected cause, actions taken, contact point and techniques are entered on the incident page before generating.

## Generate a report

Where the reports are available, they are made like this:

1. Open the incident page and fill in the customer inputs for the stage.
2. Download the stage in the format needed, or run:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` applies only with `--stage` and defaults to `json`. The file is named after its report id.

| Format | Use |
|---|---|
| JSON | The canonical, verifiable form |
| STIX 2.1 | A bundle of indicators for threat-intelligence tools |
| PDF | A readable document with the disclaimer, a QR code and the report hash in every footer |

PDF reports work in every language of the website.

## Verify a report

Each report is signed, so any change after signing is detected. Three checks exist:

- **Verify page.** The QR code on the PDF opens `/account/verify/report/<id>`. The check runs in the browser and nothing is uploaded. A JSON file is checked in full. A PDF can only be matched to its report hash, so verify the JSON it came from.
- **CLI.** For a JSON report:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  The command exits `1` when the content or signature does not match.
- **Evidence stamp.** Inside each report, the result of **Verify evidence** for the window.

## Field map

Report fields map onto NIS2 Art. 23(4) and GDPR Art. 33(3), so content carries across without retyping. The DORA major incident template (Implementing Regulation (EU) 2025/302, Annex I) is its own report set with its own numbered fields, and is not mapped from the NIS2 stages. For example, the time of awareness maps to NIS2 Art. 23(4)(a) and GDPR Art. 33(1), and the chronology to Art. 23(4)(d) and Art. 33(3)(a). A field with no counterpart in a regime says why.

## What a report does not claim

- Flow records prove volume and destination, not content.
- Whether the incident is significant or reportable is the customer's judgement.

## Related

- [Incident response](/en/docs/incident-response)
- [Forensics](/en/docs/forensics)
- [Security incident response](/en/docs/security-incident-response)
