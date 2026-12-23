# CLI Telemetry

Service name: `rediacc-cli`

## Resource Attributes

| Attribute              | Value / Source                |
|------------------------|------------------------------|
| `service.name`         | `rediacc-cli`                |
| `service.version`      | `CLI_VERSION` (currently 0.3.6) |
| `deployment.environment` | build-time                 |
| `service.platform`     | `cli`                        |
| `os.type`              | detected at runtime          |
| `runtime.name`         | `nodejs`                     |
| `runtime.version`      | detected at runtime          |
| `session.id`           | per-invocation UUID          |

## Spans

| Span Name                    | When Created                      |
|------------------------------|-----------------------------------|
| `cli.command.{commandName}`  | Every command execution            |
| `cli.api.call`              | HTTP requests to account server    |
| `cli.error`                 | Error tracking                     |
| `cli.metric`                | Performance measurement points     |

### Span Attributes

**Command spans:** `cli.command`, `cli.args` (one mask per argument, so only their number), `cli.options` (option names; values only for flags, numbers and fixed choices), `cli.version`, `cli.success`, `cli.exit_code`, `cli.error`

**API spans:** `http.method`, `http.url`, `http.status_code`, `http.duration_ms`, `api.endpoint`

## Metrics

| Metric                  | Type      | Labels                             |
|-------------------------|-----------|-------------------------------------|
| `cli.command.count`     | Counter   | command name                        |
| `cli.command.duration`  | Histogram | ms                                  |
| `cli.error.count`       | Counter   | `error.type`                        |
| `cli.api.duration`      | Histogram | ms, `http.method`, `api.endpoint`   |

## User Context

Privacy-safe user attributes attached to spans:

- `user.email_domain` (domain only, not full email)
- `user.team`, `team.name`
- `subscription.id`, `subscription.plan_code`, `subscription.status`, `subscription.source`

## Logs

Command lifecycle logs emitted at `INFO` (started/completed) and `ERROR` (failed) severity.

## Sensitive Data Handling

The rule is an allowlist (`command-span-inputs.ts`):

- **Arguments:** never sent. Each one is a mask, including every word after `--`.
- **Options:** the name is sent. The value is sent only for a flag, or when the option is on `SENT_OPTION_VALUES` and the value is a number or one of the option's fixed choices in the CLI contract. Everything else is masked.
- **A new option** that takes a value fails `telemetry-input-decisions.test.ts` until it is added to the sent or the masked list in `telemetry-input-decisions.ts`. Until then it is masked.
- **Texts** (error messages, stack traces, span status, log lines, event attributes) pass `cleanText()`: the user's own inputs are removed and the shared scrubber (`packages/shared/src/feedback/scrub.ts`) removes tokens, keys, passwords, hosts, addresses and home paths. An error can still repeat text that a remote program printed and that has no recognisable shape.
- **Resource:** the OpenTelemetry resource detectors are off, because they add the process command line, its user and the host name to every signal.

## Key Code Files

- `packages/cli/src/services/telemetry/telemetry.ts`: CLI telemetry initialization and span management
- `packages/cli/src/services/telemetry/command-span-inputs.ts`: the masking of inputs and the cleaning of texts
- `packages/cli/src/services/telemetry/telemetry-input-decisions.ts`: the decision for each option
- `packages/shared/src/telemetry/attributes.ts` — attribute definitions
- `packages/shared/src/telemetry/utils.ts` — `anonymizeObject()` and sanitization helpers
- `packages/shared/src/telemetry/types.ts` — shared telemetry types
