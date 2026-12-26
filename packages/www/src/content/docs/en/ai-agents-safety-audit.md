---
title: Audit Log for AI Agent Actions
description: Read and verify the tamper-evident local audit log that records every config mutation, refusal and reveal made through rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: en
---

Every change of the config, every refusal and every `--reveal` grant made through `rdc` writes one line to a local audit log. Each line carries the hash of the line before it, so editing or deleting any line breaks the chain for every line after it. The log never holds secret values, which makes it safe to share with a security reviewer or attach to a bug report. The chain has a limit: the log is a file on the computer where `rdc` runs, so a person who controls that computer could still replace the whole file.

## What a line records

Each line is JSON with the time, the actor (`human`, or `agent` with the signals that identified it), the command, the config paths touched, the outcome and the hash of the previous line. The outcome is `ok`, `refused` (with a reason) or `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

The log lives in the user's Rediacc config directory, is readable only by that user, and rotates at 10 MB. For organizations that use the encrypted config store, the server keeps a second chain per organization and day.

## Read the log

1. List recent entries: `rdc config audit log --since 24h`.
2. Narrow by path: `rdc config audit log --path '/credentials/*'`.
3. Show only agent actions: `rdc config audit log --actor agent`.
4. Follow new entries live: `rdc config audit tail` (Ctrl+C stops it).

## Verify the chain

Run `rdc config audit verify`. It reports either that the chain is intact across N entries, or the first line where the file was edited or corrupted.

## What the log never contains

- Plaintext secret values, passphrases, tokens and SSH keys.
- The old and new values of a failed `--current` check. Only the 8-character digest prefix appears.

## Related

- [AI Agent Safety](/en/docs/ai-agents-safety)
- [Secrets, redaction and forks](/en/docs/ai-agents-safety-secrets)
- [Security model](/en/docs/security-model)
