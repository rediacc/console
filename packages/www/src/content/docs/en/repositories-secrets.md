---
title: "Repository secrets"
description: "Inject deploy-time credentials into containers without writing them to the repository image, and keep them out of forks."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: en
---

# Repository secrets

Per-repository secrets are deploy-time credentials delivered to containers without being written to the encrypted repository image. They live apart from the repository's data, so a fork never inherits them. A fork starts with an empty secrets map and cannot act as the production principal against external services.

Secrets are write-only. `get` returns a SHA-256 digest, never the value, to humans and agents alike. A forgotten value is looked up in a password manager and rotated.

For a guided run through set, deploy, verify and rotate, see the [Managing Secrets tutorial](/en/docs/tutorial-managing-secrets).

## Manage secrets

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Set** a new key with `--current ""`.
2. **Unset** an existing key with `--current -` and its current value on stdin, as the proof that you know it. To **overwrite** a key, unset it first, then set the new value.
3. **Rotate** without knowing the previous value by passing `--rotate-secret` instead. It is audited as a rotation. `--current` and `--rotate-secret` are mutually exclusive.

`-` reads a value from stdin, which keeps it out of shell history and the process list. One call reads one value, which is why an overwrite takes two commands. A secret never stands on the command line. `DB_HOST` above is an address and no secret, so its value may stand there.

## Delivery modes

| Mode | Delivery | Use for |
|---|---|---|
| `env` | Exported as `REDIACC_SECRET_<KEY>`, referenced in compose as `${REDIACC_SECRET_<KEY>}` | Connection strings that the application already reads from the environment |
| `file` | Written to a memory-backed file on the host, mounted through compose `secrets:`, read at `/run/secrets/<name>` | Anything sensitive. The value does not appear in `docker inspect` or the process environment |

A compose file that uses both:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

The lowercase name (`stripe_live_key`) is the filename inside the container. The uppercase tail of the host path matches the `--key` given to `secret set`. `renet compose` fills in `${REDIACC_NETWORK_ID}`.

## Isolation rules

- A compose `secrets:`, `configs:` or `env_file:` path that points at another repository's secrets directory is rejected, and `--unsafe` does not override it.
- The Rediaccfile sandbox can read only its own repository's secrets.
- `rdc repo fork` does not copy secrets. Run `rdc repo secret set` on the fork to give it its own.

## Agents

`repo secret list` and `repo secret get` are available to AI agents as MCP tools and return names and digests only. `set` and `unset` stay in the CLI, where agents face the same `--current` gate as humans. When the gate refuses, the JSON error carries commands in `errors[].next.options[].run`, which an agent relays verbatim to the user. See [AI agent safety](/en/docs/ai-agents-safety).

## Related

- [Repositories](/en/docs/repositories)
- [Services](/en/docs/services)
- [Command cheat sheet](/en/docs/rdc-cheat-sheet#per-repo-secrets)
