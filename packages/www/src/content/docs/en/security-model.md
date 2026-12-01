---
title: Security Model
description: Who can see what in config storage, how keys are scoped, how dangerous commands are approved, what agents can reach, and what is recoverable.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: en
---

# Security Model

This page states what config storage protects, which key opens what, how dangerous commands are approved, and what each kind of caller can reach. For setup steps see [Config Storage](/en/docs/config-storage); for sessions and tokens see [Account Security & API](/en/docs/account-security).

## The rule

One organization key (the CEK) encrypts every team's configs. The server stores only ciphertext and never holds the CEK, a member's unlock secret or a member's private key, so it never decrypts a config.

## Who can see what

![Key hierarchy](/img/security-key-hierarchy.svg)

*The server holds the SDK and org passphrase keys; only members unwrap the CEK.*

![Who can see config content](/img/security-who-can-see.svg)

*What each kind of attacker can read.*

A stored config is encrypted in three layers. The outer and inner layers are keyed by the server. The middle layer is the config's own key under the CEK, which only members open: a member's unlock key opens their personal private key, which opens their sealed copy of the CEK.

| Attacker holds | Sees config content | Why |
|---|---|---|
| A database copy only | No | Config blobs live in object storage, not the database |
| The database and the object storage | No | The org passphrase layer needs a Worker secret, and the CEK layer needs a member's unlock key |
| A full server compromise | No | The server layers fall, but no CEK, unlock secret or private key is on the server |
| A removed member's device | What was already pulled | The next key change gives them nothing |
| A leaked agent URL | One config, as that user | See [Agents and remote MCP](#agents-and-remote-mcp) |

The server can still see metadata (config ids, teams, versions, timestamps, blob sizes) and can refuse, delay or delete requests. Every blob is bound to its store, config, team and version, so the server cannot swap or edit one undetected, and the CLI refuses a version older than one it has seen.

## Key scope

![Key scope](/img/security-key-scope.svg)

*One store and one CEK per organization; teams are access control, not separate keys.*

- One config store per organization, and one CEK per store. Teams are server-side access control, not cryptographic isolation.
- Each member has a personal key pair. The CEK is sealed to its public half, and each of the member's unlock keys (passkeys with PRF, and the recovery code) opens its private half.
- Each config has its own content key under the CEK. An agent grant carries one config's content key, so no other config opens with it.
- Each config's authorization policy is a separate record under a key derived from the CEK.
- A machine secret enrolls one headless machine and acts as the member who minted it.

## Passkey roles

| Role | Passkey | Purpose |
|---|---|---|
| Unlock key | A passkey with PRF: a security key, a phone, iCloud Keychain, Google Password Manager, 1Password | Opens the config |
| Approval key | Any passkey, Bitwarden included | Signs approvals; never opens the config |

One passkey does both by default when it can unlock. A member, or the organization, can require a separate approval key. Each member keeps the recovery code and a second unlock key.

## Approvals

- **Safe mode (default).** One tap per dangerous command. Each approval signs exactly that command and is valid once.
- **Dangerously allow.** The organization enables it (off by default). A member turns it on for 15 minutes to 8 hours; a banner shows while it is on, and it ends when the config locks.
- **Always asks.** Grand repositories, whole-repository deletions, and every command an AI proposes.
- **Scheduled routines.** Security and CVE checks, backups and health checks apply only the fix types an admin pre-approved, on the machines and repositories approved for them; anything else waits for a person.

## Key change

Changing the CEK seals the new key to every current member automatically, re-keys every config, its history and its policy, and replaces the server's own secret. Removed members receive nothing. Admins compare a short verification code with each member to confirm the server handed out the member's real key. An organization can choose to re-invite every member after a key change instead.

## The command service

The command service runs commands for the [web console](/en/docs/web-console) (see [Proxy & Executor](/en/docs/proxy-and-executor)).

- The browser verifies the service's signed key, pinned in the web app and the CLI, before sealing anything to it.
- What the browser seals is bound to the session, the organization and the target. Sessions end after 30 minutes idle and 8 hours at most.
- Every command and its output are sealed end to end. The hosted service receives only what each command needs, and unattended work receives only the machines and repositories approved for it.
- A machine without a recorded host identity is refused until an admin records it once (scan, then confirm).

The hosted service sees only what one command needs, for minutes. A self-hosted service and the CLI run on the organization's own hosts, so no Rediacc system sees a secret.

## Machine access

People reach machines with short-lived machine passes: SSH certificates of about 8 hours from an authority that admins hold. A removed member loses machine access when their pass expires, or at once through the emergency cut-off.

## Agents and remote MCP

![Remote MCP flow](/img/security-remote-mcp-flow.svg)

*A client call passes the MCP Worker to the organization executor; an expired grant sends the client back to re-authorize.*

An agent grant is the key holder behind a remote MCP URL. It carries one config's content key and the policy keys of the grant's own team config and of the organization-level config, never the CEK, so an agent reads exactly what its person reads.

- **Lifetime.** A URL lives 7 days by default and 30 days at most, then expires or is revoked. An expired grant is refused and the client re-authorizes.
- **Scope.** A grant reaches one config and belongs to one region (eu, us or asia). A URL presented to another region is refused with the right region named, never forwarded. On-premise installs are a single region.
- **Policy.** An agent acts only where a human opt-in and the policy ceiling both allow it, and each dangerous command it proposes waits for a person's approval. An agent cannot edit policy, read secret values or widen its own grant.
- **Blast radius.** A leaked URL acts as that user on its one config until it expires or is revoked.

Tool output reaches the model provider the user connects, which Rediacc does not choose.

### On-premise

There is no Cloudflare in the path. The Worker secrets of the cloud become environment variables or config on the customer host, so host access replaces the Worker-secret boundary in the table above, and tool calls run on the customer's own command service.

## Policy

![Policy ceiling](/img/security-policy-ceiling.svg)

*An agent acts only where the human opt-in and the intersected organization and team policy both allow it.*

The policy is a separate record, sealed per config entry with authenticated data that binds store, config, team, version and key generation. The server cannot read it, and a replayed or swapped record fails its integrity tag.

Only an organization owner or admin writes the organization policy, and only a team admin (or an owner or admin) writes that team's policy. A write needs 2FA, an elevated session and an approval. Every member and every command service serving them reads it. A key the organization locks is ignored in a team policy.

## In the browser

- The CEK stays inside one background worker and cannot be exported.
- Pages show secrets masked and reveal one value at a time, for 2 minutes.
- A strict content security policy allows scripts from the web app's own origin only.

What no design can stop: developer tools on a person's own unlocked browser, a script running in the page while it is unlocked, a malicious web app served by an untrusted server, and browser extensions with access to the page.

## What is recoverable

![Unlock and recovery paths](/img/security-unlock-recovery.svg)

*Every unlock method ends at the CEK, and the recovery kit is mandatory.*

| Situation | Recovery |
|---|---|
| Lost device | Unlock with the second unlock key, then add a replacement |
| Lost unlock keys | Unlock with the recovery kit, then enroll a new passkey |
| Lost kit | Regenerate it from a working unlock key; the old printout stops working |
| Everything lost | An owner or admin re-adds the member |
| Last key holder loses everything | Unrecoverable, which is why a second unlock key and a second key holder are asked for |
| Member removed | Their keys and tokens go at once; the next key change gives them nothing |

The server refuses an unlock key deletion, member removal or member leave that would leave fewer than two key holders and no recovery code.
