---
title: Secrets, Redaction and Forks for AI Agents
description: How the --current precondition, redaction stubs and per-repo secrets keep an AI agent from reading or replacing credentials, and what a fork still inherits.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: en
---

Sensitive changes follow the `passwd(1)` rule: to change a secret, prove the current value is known. Humans and agents pass through the same gate, with no keyboard bypass. Secrets are also redacted on read, so an agent can track a value without seeing it.

## The `--current` precondition

1. The caller hands the current plaintext over with `--current -`, through stdin.
2. The CLI hashes it and compares the hash with the stored value's digest.
3. A match writes the change. A mismatch is refused and audited.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` reads a value from stdin, which keeps it out of shell history and the process list. One call reads one value, so the old one is taken out first, and `--current null` then says that there is none. For a per-repo secret the two commands are `rdc repo secret unset <repo> --key <KEY> --current -` and `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

An agent that never had the old value cannot satisfy the gate. The gate blocks silent rotation, blocks probing for plaintext (the digest response carries none), and catches setting a test value from a production shell.

To rotate without the old value, a human at an interactive terminal runs `rdc config field rotate --pointer <pointer> --new -`, or passes `--rotate-secret` to `rdc repo secret set`. Agents and scripts without a terminal still need `--current`.

To list the fields a caller must treat as sensitive, run `rdc config field list --sensitive --output json`. It returns each pointer template and its kind (`secret`, `credential`, `pii` or `identifier`).

### Next-action hints

A failed precondition returns an `errors[].next` object in the JSON envelope. An agent relays `next.options[].run` verbatim to the human rather than inventing a command. The rotation option is for the human to run, and it is refused to the agent. The field layout is in [JSON output](/en/docs/ai-agents-json-output#structured-next-action-hints).

## Redaction

Reads such as `config show`, `config field get` and `config edit --dump --redacted` return stubs for secret fields:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

The 8-character suffix is a short digest. It distinguishes two values and cannot be reversed. `--reveal` works only for a human on an interactive terminal. Agents are refused, and each grant or refusal is audited.

The [web portal chat](/en/docs/ai-console) also masks secrets in tool output before the model reads it. The redactor knows the exact values of the secrets the conversation has opened (config fields of kind `secret` or `credential`, and registered repo secrets), expanded into their common spellings, and also masks values that match known secret patterns, such as key-value pairs, command-line flags and credentials inside URLs. The model reads a placeholder in place of each value.

A second check scans the whole outgoing prompt for known values. A value that slipped past the first mask is replaced there, and the event is counted as `secret_redacted_late`.

The person reading the chat still sees the real output. Each masked value is drawn as a chip reading "Hidden from AI: " followed by the secret's label. Clicking the chip shows the value in that place. The value comes from the copy of the output the page already holds, and no request is made to fetch it.

The chat states the limit itself: known secrets are hidden from the AI, and that is not a promise that every secret is. A secret the redactor has no value or pattern for reaches the model as plain text, so credentials stay out of files and command output where possible ([per-repo secrets](/en/docs/repositories-secrets)). Secrets with fewer than six characters are not always masked.

## What Rediacc does not isolate

A fork starts as an exact copy of the parent repository. Code, data and `.env` files are identical in the fork. A long-lived credential for a third-party service (a payment key, a cloud access key) inside the repository is therefore readable by an agent working in the fork, and the third-party service cannot tell the fork from production.

| Boundary | Owner |
|---|---|
| Repository data, access scope, agent guards, audit log, secret injection at deploy time | Rediacc |
| Application code that uses secrets, and credentials baked into an image | Repository developer |

The built-in mitigation is [per-repo secrets](/en/docs/repositories-secrets). They live apart from the repository disk and are not copied into a fork, so a fork boots with an empty secrets map. The same `--current` gate protects them. A compose file in one repository cannot reference another repository's secrets.

Two practices close the remaining gaps:

1. Keep production credentials out of the repository's own files. A `.env` committed into the image, or a credential written to a volume during `up()`, is copied into every fork. Move existing ones into per-repo secrets.
2. Restrict a fork's outbound network where the application allows it. A new fork gets the `registry` policy: the fork itself reaches nothing outside, and only its Docker daemon downloads images. The fork itself can still look up names through the name servers of its machine, and `none` ends that too. `rdc repo policy set <fork> --egress` narrows it to `none` or widens it to a host list ([Fork egress](/en/docs/repositories-limits#fork-egress)).

## Related

- [AI Agent Safety](/en/docs/ai-agents-safety)
- [Audit log](/en/docs/ai-agents-safety-audit)
- [Encrypted config store](/en/docs/config-storage)
