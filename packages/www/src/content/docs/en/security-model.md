---
title: Security Model
description: Who can see what in config storage, how keys are scoped, how dangerous commands are approved, and what is recoverable.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: en
---

# Security model

This page states what config storage protects, which key opens what, how dangerous commands are approved, and what is recoverable. For setup see [Config Storage](/en/docs/config-storage); for sessions and tokens see [Account Security & API](/en/docs/account-security).

## The rule

One organization key encrypts every team's configs, or one key per team when [team isolation](/en/docs/config-storage#team-isolation) is on. The server stores only ciphertext. It never holds any of these keys, a member's unlock secret or a member's private key, so it cannot decrypt a config. The hosted command service opens parts of a config in its working memory while it works. For the AI chat that is the whole config, but of the keys of AI providers only the one in use. [What it opens, and for how long](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Who can see what

![Key hierarchy](/img/security-key-hierarchy.svg)

![Who can see config content](/img/security-who-can-see.svg)

| Attacker holds | Sees config content | Why |
|---|---|---|
| A database copy only | No | Config data is not stored in the database |
| The database and the object storage | No | The server's own layers are not enough without a member's unlock key |
| A full server compromise | Not from the stored data | No organization key, unlock secret or private key is on the server. A server that serves a changed web app can use the key while a config is unlocked ([What no design can stop](/en/docs/security-model-console#what-no-design-can-stop)) |
| A removed member's device | What was already pulled | The next key change gives them nothing |
| A leaked agent credential | At most one config, as that user | See [Security model: agents and policy](/en/docs/security-model-agents) |

The server still sees metadata (config ids, teams, versions, timestamps, sizes) and can refuse or delay requests and delete configs. Every stored blob is bound to its store, config, team and version, so the server cannot swap or edit one undetected, and the CLI refuses a version older than one it has seen.

## Key scope

![Key scope](/img/security-key-scope.svg)

- One config store and one organization key per organization by default. Teams are then server-side access control, not separate keys. With [team isolation](/en/docs/config-storage#team-isolation), each team has its own store and key.
- Each member has a personal key that gives access to the organization key, and each of the member's ways to unlock, an unlock key or the recovery code, opens it.
- Each config has its own content key, so a grant for one config opens no other.
- A machine secret enrolls one headless machine and acts as the member who minted it.

## Approvals and passkeys

Each dangerous command needs one tap on an approval key, and the organization can allow timed exceptions. Roles and modes are in [Security model: approvals, key change and recovery](/en/docs/security-model-approvals). Each member keeps the recovery code. A separate approval key on another device is recommended.

## Policy

An organization policy, narrowed by a team policy, is the ceiling for what an agent may do. It is stored encrypted, so the server cannot read it. Only owners and admins (and team admins for their team) write it, with 2FA, an elevated session and an approval. Details are in [Security model: agents and policy](/en/docs/security-model-agents#policy).

## Agents and remote MCP

A remote MCP URL names a grant and holds no key. The credential travels in a header, and a credential in the URL is refused. A grant expires after 7 days by default. A leaked credential acts as that user on that one config until the grant expires or is revoked. Details are in [Security model: agents and policy](/en/docs/security-model-agents#agents-and-remote-mcp).

## Key change

Changing the organization key re-keys every config, and removed members receive nothing ([details](/en/docs/security-model-approvals#key-change)).

## What is recoverable

A lost device or a lost unlock key is recoverable through the recovery kit. A member who loses everything is re-added by an owner or admin. If the last key holder loses everything, nothing is recoverable. See [recovery](/en/docs/security-model-approvals#what-is-recoverable).

## Related

- [Security model: agents and policy](/en/docs/security-model-agents)
- [Security model: approvals, key change and recovery](/en/docs/security-model-approvals)
- [Security model: console and browser](/en/docs/security-model-console)
- [Config Storage](/en/docs/config-storage)
- [Account Security & API](/en/docs/account-security)
