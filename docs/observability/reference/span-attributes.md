# Span Attributes

## Custom Attributes

Defined in `packages/shared/src/telemetry/attributes.ts`.

| Attribute | Key | Used By | Example |
|-----------|-----|---------|---------|
| Organization ID | `user.organization` | CLI, Renet | `org_abc123` |
| Function Name | `function.name` | Renet | `repository_up` |
| Executor Type | `executor.type` | Renet | `local` |

Names and IDs of people, teams, machines, repositories, tasks and subscriptions are not sent by the CLI and renet (operator's ruling, 2026-12-23). `attributes.ts` still lists their keys for old data.

## HTTP Attributes (Account Server)

Standard OpenTelemetry HTTP attributes set by the account server instrumentation:

| Attribute | Key | Example |
|-----------|-----|---------|
| HTTP Method | `http.method` | `POST` |
| HTTP URL | `http.url` | `/api/v1/license/activate` |
| HTTP Status Code | `http.status_code` | `200` |
| HTTP Duration | `http.duration_ms` | `42` |
| HTTP User Agent | `http.user_agent` | `rdc/1.5.0` |

## Workers Identity and Routing Attributes

Set on spans and logs of the account and proxy Workers (target design, PLAN-telemetry-export.md). Identity attributes are written by the Alloy transform (the account middleware also sets `deployment.environment` and `rediacc.region` from its bindings); the rest by the Workers' `ctx.tracing`.

| Attribute | Key | Example |
|-----------|-----|---------|
| Deployment Environment | `deployment.environment` | `edge` |
| Region | `rediacc.region` | `us` |
| Worker Script | `rediacc.worker` | `edge-rediacc-account-us` |
| Route | `http.route` | `/account/api/v1/health` |
| Response Status | `http.response.status_code` | `200` |
| Probe | `rediacc.probe` | UUID from `X-Rediacc-Probe` |
| Proxy Outcome | `rediacc.proxy.outcome` | `health`, `refused:<reason>`, `forwarded` |

## Error Attributes

Set on spans that encounter errors:

| Attribute | Key | Example |
|-----------|-----|---------|
| Error Type | `error.type` | `LicenseExpiredError` |
| Error Message | `error.message` | `License expired on 2026-01-15` |
| Error Stack | `error.stack` | `Error: License expired...\n  at ...` |
| Error Code | `error.code` | `LICENSE_EXPIRED` |
| Error Context | `error.context` | `batch_refresh` |
