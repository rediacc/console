---
title: JSON Output Reference
description: Reference for the rdc JSON output envelope, error fields, next-action hints and dry-run output.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: en
---

Every `rdc` command can print its result as one JSON envelope, so a script or an AI agent parses a fixed shape instead of text. Output switches to JSON by itself when `rdc` runs without a terminal (piped, in a subshell or spawned by an agent). Add `--output json` (or `-o json`) to force it.

## Envelope

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| Field | Type | Description |
|-------|------|-------------|
| `success` | boolean | Whether the command completed |
| `command` | string | Full command path, such as `repo up` |
| `data` | object, array or null | Payload on success, `null` on error |
| `errors` | array or null | Error objects on failure, `null` on success |
| `warnings` | string[] | Non-fatal warnings |
| `metrics` | object | Execution metadata such as `duration_ms` |

To cut token use, limit the payload to chosen keys with `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Errors

A failed command returns `success: false`, `data: null` and one or more error objects.

| Field | Type | Description |
|-------|------|-------------|
| `code` | string | Stable machine-readable code, such as `NOT_FOUND` |
| `message` | string | Human-readable description |
| `retryable` | boolean | Whether the same command may succeed on retry |
| `guidance` | string | Free-text hint (legacy; prefer `next`) |
| `next` | object | Structured next-action hint, present only for errors with a defined recovery |

Only `NETWORK_ERROR`, `RATE_LIMITED` and `API_ERROR` are retryable, and so is the hosted MCP server's `REDIACC_RATE_LIMITED` after the seconds its message names. Authentication, not-found and invalid-argument errors need a fix first.

### Codes from MCP tool calls

An MCP tool result carries the same error code in `structuredContent.code`. Besides the codes of the CLI contract, the MCP layer raises five of its own, and the hosted server adds `REDIACC_RATE_LIMITED`.

| Code | Meaning |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | The grant's expiry passed. The result carries a `reauthUrl` for a new one. |
| `REDIACC_GRANT_REVOKED` | The grant was revoked in the account. |
| `REDIACC_KEY_ROTATED` | The config key rotated since the grant was made, so the grant needs re-authorization. |
| `POLICY_DENIED` | The opt-in or the organization's policy ceiling does not allow the tool. |
| `NEEDS_CONFIRMATION` | The call needs the user's confirmation before it runs. |
| `REDIACC_RATE_LIMITED` | More than 60 calls in a minute, or more than 5 at the same time, for one grant. The message names the seconds to wait. |

An executor running a config-changing command can also answer `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` or `AUDIT_UNAVAILABLE`, and a session the executor lost answers `EXECUTOR_SESSION_UNKNOWN`. See [Proxy & Executor](/en/docs/proxy-and-executor).

### Structured next-action hints

For errors such as `PRECONDITION_MISMATCH`, `next` lists the exact commands to offer the user. An agent relays `next.options[].run` verbatim and never invents its own command.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` is a one-line decision, `next.options[]` holds the alternatives, and each option has a `description` and a `run` command.

### Failure hint and feedback

After a failed command (any non-zero exit except a usage error), `rdc` prints `Unexpected? rdc feedback report --last` to stderr. In JSON output the same pointer joins `next.options[]`. The hint is absent for usage errors and for failing `rdc feedback` commands. Setting `REDIACC_FEEDBACK_HINT=0` turns it off.

`rdc feedback report` prints exactly what would be sent. Nothing is sent until `--yes` is passed or a person confirms.

## Dry run

These commands accept `--dry-run` and report what would happen with `"dryRun": true` in `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` and `repo sync download`. Other commands that accept it are listed in `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Parse the envelope

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## Related

- [AI Agent Safety](/en/docs/ai-agents-safety)
- [AGENTS.md template](/en/docs/agents-md-template)
- [MCP server setup](/en/docs/ai-agents-mcp)
- [Remote MCP](/en/docs/ai-agents-mcp-remote)
