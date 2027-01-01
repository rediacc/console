---
title: Configuration Structure
description: The CLI config file, what each section holds and how to edit it safely
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: en
---

# Configuration structure

Each config is one JSON file in `~/.config/rediacc/`. The default is `rediacc.json`, and a named config uses its name as the filename (`production.json`). Fields are grouped by purpose, and the top-level `schemaVersion` (currently `3`) lets the CLI reject files it does not understand.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Sections

| Section | Contents |
|---|---|
| `id`, `version` | A fixed UUID and a counter that increases with each change, used to detect concurrent edits on the config store |
| `defaults` | Non-sensitive defaults such as `machine`, `language` and `universalUser` |
| `credentials` | The SSH key pair and known hosts, and the DNS API token |
| `resources.machines` | SSH connection details per machine |
| `resources.repositories` | Each repository's GUID and disk key |
| `resources.backupStrategies` | Schedule, mode, retention and destinations |
| `infra` | Certificate and DNS settings |
| `encryption.mode` | `plaintext` (default) or `master-password` |
| `remote` | Present only when the config syncs to the [encrypted config store](/en/docs/config-storage) |

With `master-password`, each secret is encrypted individually, and a prompt appears only when a command reads a secret, so `rdc machine list` never asks.

## Edit safely

Prefer the CLI over a text editor.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` changes one value. Sensitive fields need `--current`, which proves the old value is known.
- A secret never stands on the command line. `-` reads it from stdin, which keeps it out of shell history and the process list. One call reads one value, so `config field unset` takes the old one out first, and `--current null` then says that there is none. A value that is no secret, such as a port, can stay on the command line.
- `config edit` opens a redacted editor for humans. `--dump` prints a read-only copy that is safe for scripts and agents.
- `config audit` lists every change, refusal and reveal.

The file holds SSH keys, disk keys and tokens, so it is written with `0600` permissions. Never share it or commit it. Sensitive fields are [redacted by default](/en/docs/ai-agents-safety) and appear in plaintext only with `--reveal` on an interactive terminal.

## Synced configs

A synced config sends only encrypted content, and the server refuses a write that tries to change a sensitive value without proving the old one, or that drops a protected field. See [Config Storage Security](/en/docs/config-storage-security) and the [Security Model](/en/docs/security-model).

## Related

- [Architecture](/en/docs/architecture)
- [Config Storage](/en/docs/config-storage)
- [Enrollment and sync](/en/docs/config-storage-sync)
