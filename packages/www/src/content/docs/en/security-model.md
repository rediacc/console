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

One organization key encrypts every team's configs. The server stores only ciphertext. It never holds the organization key, a member's unlock secret or a member's private key, so it cannot decrypt a config.

## Who can see what

![Key hierarchy](/img/security-key-hierarchy.svg)

![Who can see config content](/img/security-who-can-see.svg)

| Attacker holds | Sees config content | Why |
|---|---|---|
| A database copy only | No | Config data is not stored in the database |
| The database and the object storage | No | The server's own layers are not enough without a member's unlock key |
| A full server compromise | No | No organization key, unlock secret or private key is on the server |
| A removed member's device | What was already pulled | The next key change gives them nothing |
| A leaked agent URL | One config, as that user | See [Security model: agents and policy](/en/docs/security-model-agents) |

The server still sees metadata (config ids, teams, versions, timestamps, sizes) and can refuse, delay or delete requests. Every stored blob is bound to its store, config, team and version, so the server cannot swap or edit one undetected, and the CLI refuses a version older than one it has seen.

## Key scope

![Key scope](/img/security-key-scope.svg)

- One config store and one organization key per organization. Teams are server-side access control, not separate keys.
- Each member has a personal key that gives access to the organization key, and each of the member's unlock keys (passkeys and the recovery code) opens it.
- Each config has its own content key, so a grant for one config opens no other.
- A machine secret enrolls one headless machine and acts as the member who minted it.

## Approvals and passkeys

Each dangerous command needs one tap on an approval key, and the organization can allow timed exceptions. Roles and modes are in [Security model: approvals, key change and recovery](/en/docs/security-model-approvals). Each member keeps the recovery code and a second unlock key.

## Policy

An organization policy, narrowed by a team policy, is the ceiling for what an agent may do. It is stored encrypted, so the server cannot read it. Only owners and admins (and team admins for their team) write it, with 2FA, an elevated session and an approval. Details are in [Security model: agents and policy](/en/docs/security-model-agents#policy).

## Agents and remote MCP

A remote MCP URL carries one config's key and expires after 7 days by default. A leaked URL acts as that user on that one config until it expires or is revoked. Details are in [Security model: agents and policy](/en/docs/security-model-agents#agents-and-remote-mcp).

## Key change

Changing the organization key re-keys every config, and removed members receive nothing ([details](/en/docs/security-model-approvals#key-change)).

## What is recoverable

A lost device or lost unlock keys are recoverable through the second unlock key or the recovery kit. A member who loses everything is re-added by an owner or admin. If the last key holder loses everything, nothing is recoverable. See [recovery](/en/docs/security-model-approvals#what-is-recoverable).

## Related

- [Security model: agents and policy](/en/docs/security-model-agents)
- [Security model: approvals, key change and recovery](/en/docs/security-model-approvals)
- [Security model: console and browser](/en/docs/security-model-console)
- [Config Storage](/en/docs/config-storage)
- [Account Security & API](/en/docs/account-security)
