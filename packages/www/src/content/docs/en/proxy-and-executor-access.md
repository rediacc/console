---
title: Executor Access and Machine Passes
description: How people and the command service reach machines, and how to restrict the addresses SSH keys may connect from
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: en
---

# Executor access and machine passes

People and the command service reach machines with short-lived passes, and an organization can restrict the network addresses each SSH key may connect from. For the execution model, see [Proxy & Executor](/en/docs/proxy-and-executor).

## Machine passes

A machine pass is an SSH certificate valid for about 8 hours, signed by an authority that the organization's admins hold. Machines trust the authority, not individual keys. A removed member loses machine access when the pass expires, or at once through the emergency cut-off.

## Record a host identity

The command service connects only to machines with a recorded host key. A changed host key is refused until an admin confirms the new one.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` shows the scan without recording it. The web console offers the same step and shows the fingerprint for confirmation.

## Restrict source addresses

The config's `access` section holds allowed IPv4 and IPv6 ranges for SSH keys, set config-wide, per key or per machine. A machine then accepts a key only from the addresses its executor connects from.

1. Register a key with the hosted executor's ranges:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   The two ranges are observed egress ranges of the hosted executor, not a published list, so they can change.

2. Assign the key to a machine:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` and `--clear-ranges` adjust the ranges for that machine.

3. Preview, then write the access lines to the machine:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Read the lines in effect with `rdc machine access show <machine>`.

`machine setup` re-applies the access lines, so a rebuilt machine regains its restrictions.

## Refused pushes

| Error | Meaning | Action |
|---|---|---|
| `ACCESS_LOCKOUT` | The push would lock out the current SSH session, because its address is outside the ranges of the key in use. Nothing is written. | Add the current address to the ranges, or push from an allowed address |
| `ACCESS_FILE_CHANGED` | The file changed on the machine in the meantime. Nothing was applied. | Retry the push |

## Related

- [Proxy & Executor](/en/docs/proxy-and-executor)
- [Security Model](/en/docs/security-model)
- [Web Console](/en/docs/web-console)
