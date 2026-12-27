---
title: Config Storage Security
description: "Can Rediacc read stored passwords and keys? What config storage protects, what it cannot protect, and how to fix common errors."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: en
---

# Config storage security

Rediacc cannot read passwords, keys or other values from a stored config, because its server holds no key that opens one. A command or a chat that runs on the hosted command service is different: that service opens the parts it needs in its working memory for a limited time ([what it opens, and for how long](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Config storage is built so that a compromise of the server's stored data does not expose a config. A server that serves a changed web app is a different case. This page states what is protected, what no design can stop and how to resolve common errors.

## What is protected

Stored configs stay confidential against a compromise of the server: it holds no organization key, no unlock secret and no private key. Every config is bound to its store, team and version, so the server cannot swap or alter one undetected.

By default, teams are separated by **server-side access control, not cryptographic isolation**: one organization key encrypts every team's configs, and the server enforces which teams a member may read. With [team isolation](/en/docs/config-storage#team-isolation), each team has its own key; moving an organization to it is not available in this version.

## What no design can stop

Developer tools on a person's own unlocked browser, a script running in the page while it is unlocked, a malicious web app served by an untrusted server, and browser extensions with access to the page.

## What the server can and cannot do

| The server can | The server cannot |
|---|---|
| See config ids, teams, version numbers, timestamps, blob sizes, field counts and types, and client IP addresses | See machine, repository or storage names (they are blinded) or any config value |
| See the number of sealed parts of a config (each machine, repository and AI provider is a part of its own, and so are settings and keys), and so see that a part was added or removed | See the name of a part |
| Refuse, delay or delete configs and their history | Serve one config's content as another's, or edit it, without the device detecting it |
| Serve an old version to a device that never saw a newer one | Serve the CLI a version older than one it already saw |
| Hide a version from its owner, or keep a copy of an erased one | Pass one version off as another |

## In the browser

- The organization key stays inside one background worker of the browser and cannot be exported. One unlock serves every open tab.
- Secrets appear masked, and one value at a time is revealed for 2 minutes.
- The config locks on request, on sign-out, or after the idle time the member chooses (5 minutes to 4 hours, 30 minutes by default), capped by the organization. A lock also ends command sessions and Dangerously allow.

## Other safeguards

- **Deletion needs knowledge.** Removing a committed value requires proving the value was known, so an agent with partial access cannot silently drop fields.
- **Rotating tokens.** Config tokens rotate on every request, are bound to the IP address of first use and expire after 7 days without use.
- **Sealed at rest.** The local cache and token files hold secrets only as ciphertext under a key in the OS keyring, so a copied config file or backup does not expose them while sealing is on (`rdc config seal off` and `REDIACC_SECRET_STORE=file` turn it off; see [Config storage sync](/en/docs/config-storage-sync)).
- **Revocation.** Removing a member deletes their keys and tokens at once. What they already pulled stays on their device, and the next key change keeps their old key from opening later versions.

## Troubleshooting

| Error | Cause | Fix |
|---|---|---|
| PRF not supported | The passkey cannot produce a PRF secret | Use it as an approval key and unlock with a PRF provider or a phone over QR |
| X25519 not supported | Browser too old | Update to Chrome 133+, Edge 133+, Firefox 130+ or Safari 17+ |
| Already configured | A store exists for the organization | Manage it at `/account/config-storage` |
| Token expired | No activity for 7 days, or a network change | Run `rdc auth login` or `rdc vault enable` |
| Config came back at an older version | The server returned an older copy than the device already saw | Retry, and report it if it persists |
| Cannot remove last member | It would lock the store permanently | Add another member first |
| Approval refused | The command changed after approval, or the approval was used | Run the command again and approve it |

## Related

- [Config Storage](/en/docs/config-storage)
- [Security Model](/en/docs/security-model)
- [Proxy & Executor](/en/docs/proxy-and-executor)
