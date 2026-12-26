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

## When anything is sent

- **A device of a customer:** only after its user said yes to the question at setup or in `rdc telemetry on` (`telemetry-switch.ts`). The answer is one line in the file `telemetry` in the config directory: choice, version of the question, time, language. Scripts, CI, `--yes` and AI agents are never asked. A changed question needs a new `TELEMETRY_QUESTION_VERSION`, which asks every device again.
- **The container of the hosted console** (`rediacc-proxy-executor`): without asking, because it runs on Rediacc's own systems. It is recognised by its target (`container-telemetry.ts`); a company's own container counts as a customer's device.

## The one identifier

Spans and log lines carry `user.organization`, the ID of the organization. Nothing names a person, team, machine, repository, subscription, job or session. Metrics carry no ID at all, and a command of the hosted console is counted only while the owner of the organization allows the statistics.

## Logs

Command lifecycle logs emitted at `INFO` (started/completed) and `ERROR` (failed) severity.

## Sensitive Data Handling

The rule is an allowlist (`command-span-inputs.ts`):

- **Arguments:** never sent. Each one is a mask, including every word after `--`.
- **Options:** the name is sent. The value is sent only for a flag, or when the option is on `SENT_OPTION_VALUES` and the value is a number or one of the option's fixed choices in the CLI contract. Everything else is masked.
- **A new option** that takes a value fails `telemetry-input-decisions.test.ts` until it is added to the sent or the masked list in `telemetry-input-decisions.ts`. Until then it is masked.
- **Texts** (error messages, stack traces, span status, log lines, event attributes) pass `cleanText()`: the user's own inputs and the names in the config (`config-names.ts`) are removed and the shared scrubber (`packages/shared/src/feedback/scrub.ts`) removes tokens, keys, passwords, hosts, addresses and home paths. An error can still repeat text that a remote program printed and that has no recognisable shape.
- **Resource:** the OpenTelemetry resource detectors are off, because they add the process command line, its user and the host name to every signal.

## Key Code Files

- `packages/cli/src/services/telemetry/telemetry-switch.ts`: whether anything may be sent
- `packages/cli/src/services/telemetry/otlp-credentials.ts`: the login, and what renet is handed
- `packages/cli/src/services/telemetry/telemetry.ts`: CLI telemetry initialization and span management
- `packages/cli/src/services/telemetry/command-span-inputs.ts`: the masking of inputs and the cleaning of texts
- `packages/cli/src/services/telemetry/telemetry-input-decisions.ts`: the decision for each option
- `packages/shared/src/telemetry/attributes.ts` — attribute definitions
- `packages/shared/src/telemetry/utils.ts` — `anonymizeObject()` and sanitization helpers
- `packages/shared/src/telemetry/types.ts` — shared telemetry types
