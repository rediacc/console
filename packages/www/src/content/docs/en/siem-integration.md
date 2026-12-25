---
title: SIEM Integration
description: Route Rediacc audit events to Splunk, OpenSearch, Sentinel or any OpenTelemetry-compatible SIEM, and read the same events in the portal.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: en
---

# SIEM integration

Every account-level event (sign-in, config storage, licenses) and every machine-level CLI operation (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) is stored in the account server's audit log and also emitted as an OpenTelemetry log record. An OpenTelemetry Collector pointed at the account server forwards those records to Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch or any other SIEM.

The collector reference deployment is in the public repository under [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Record attributes

The event types form a closed list, and adding one needs a code change gated by CI, so rule authors can rely on the vocabulary.

| Attribute | Meaning |
|---|---|
| `event.domain` | Always `rediacc.audit`; filter on it to ignore other logs |
| `event.name` | The event type, such as `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` and so on |
| `enduser.id` | The initiating user |
| `organization.id`, `team.id` | Organization and team scope |
| `audit.data.*` | The flattened operation details |

## Set up the pipeline

1. Deploy the collector:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   It listens on `:4318` (OTLP over HTTP) and by default prints records to its own output, which is useful for checking the pipeline first.

2. Point the account server at it with an environment variable, then restart the server. An on-premise server sets it in its process environment.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. In `config.yaml`, uncomment one exporter and use it in place of `debug` in the `logs` pipeline, then restart the collector. The file carries examples for OpenSearch, Splunk HEC, AWS CloudWatch Logs and Microsoft Sentinel (through the Azure Monitor exporter). Any [contrib exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) that accepts logs also works.

Sensitive keys such as passwords, tokens and secrets are redacted in the collector before export.

## Detection rules

Events suit [Sigma](https://sigmahq.io) rules, which `sigma-cli` converts to native queries for each SIEM. This rule matches a failed repository fork:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## Reliability

Emission is fire-and-forget. A collector outage never blocks or fails a Rediacc request, and every event is still kept in the audit log. Batching and retry in the collector cover short outages.

## Compliance

The audit pipeline is an input to access logging and monitoring controls such as GDPR Art. 30, SOC 2 CC6.1 and CC7.2, PCI DSS Req 10 and NIS2 Art. 21. Incident timelines, clocks and staged reports are separate features ([Incident response](/en/docs/incident-response)).

## Console audit

**/account/console/audit** is the in-portal view of actions taken through the web console, for owners and admins. It answers who ran what, and is the quickest check before wiring a SIEM.

1. Read the records: command runs, config and policy saves, step-ups and reveals, newest first, with time, type, actor, target and detail. Agent and support actors are marked.
2. Filter by event type or actor user ID, and select **Load more** for older records.
3. Check the hash chain. Each day shows intact, broken or not compacted yet, and unreadable records are counted.

An organization on a plan without audit sees a preview of daily record counts and a link to the subscription page.

## Related

- [Monitoring](/en/docs/monitoring)
- [Forensics](/en/docs/forensics)
- [Security model](/en/docs/security-model)
