---
title: "Monitoring: Repair"
description: "Apply the safe fixes for machine and repository health findings, set a maintenance window, and fix ACME challenge collisions."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: en
---

# Monitoring: repair

`rdc machine health` only reports. `rdc machine repair` acts on findings that have a safe fix, then re-checks the machine. Each fix first confirms its finding still exists, so a second run reports nothing to do.

## Run a repair

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Run with `--dry-run` to list what would run.
2. Run without it to apply the fixes allowed by default.
3. Read the re-check at the end. The exit code is `0` when nothing is left, `1` when warnings or operator-only items remain, and `2` when an error or critical finding remains or a fix failed. Repair never exits `3`.

Each action is written to the machine journal under the tag `rediacc-repair` and listed in the `actions` array of `--output json`.

## Fix classes

| Class | Behaviour |
|---|---|
| `auto-safe` | Runs by default |
| `auto-with-backup` | Runs only with `--with-backup`, after a successful snapshot; a failed snapshot cancels the fix |
| `operator-only` | Never runs. The command prints what to run by hand |

Anything that deletes named data or spends money is `operator-only`.

| Finding | Fix |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, then prune stopped containers, dangling volumes and unused images |
| `container.unhealthy`, `container.restart-loop` | Restart the container |
| A Rediacc service still runs a replaced version (the code ends in `.binary.replaced`) | Restart the affected repository services (maintenance window only) |
| `cert.expiry.near` | Restart the proxy so it retries renewal |
| `acme.challenge.cname-shared` | Add an ACME anchor record (below) |
| `repo.health.warning`, `repo.health.error` | Run the repository's `repair()` |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Printed as a command to run |

Findings with no fix, such as SMART failures, temperature, memory and a failed backup verify, are reported only. Pruning never touches hub user homes.

## Maintenance window

Some fixes run only inside the machine's maintenance window, written `HH:MM-HH:MM` in UTC (it may wrap midnight). A machine without a window never runs them on its own.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` runs window-only fixes by hand.

## Repository repair

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

The command runs the `repair()` functions a Rediaccfile declares ([Services](/en/docs/services)), with the same classes. A `repair()` with no declaration is `operator-only` and runs only after a prompt or with `--yes`. Health is checked again afterwards, and the exit code follows the final level: `0` ok or no check, `1` warning, `2` error or a failed repair.

## ACME challenge collisions

A wildcard DNS record that is a CNAME makes every `_acme-challenge.<host>` name follow it, so certificate renewals collide. The fix adds a TXT record with the value `rediacc-acme-anchor` at each colliding name, using the proxy's Cloudflare token, then restarts the proxy. Existing records are never changed. It also runs during `rdc machine infra push`.

For a deliberate delegation, such as `_acme-challenge.mail.example.com` pointing at another zone, list the certificate name in `ACME_DELEGATED_NAMES` in the proxy's `config.env`. Listed names are never anchored or reported. Without a usable Cloudflare token, a delegation leaves the finding `operator-only`. When the check cannot resolve a name, it reports `acme.challenge.unknown` as a warning.

## Related

- [Monitoring](/en/docs/monitoring)
- [Services](/en/docs/services)
- [Repositories](/en/docs/repositories)
