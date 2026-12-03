---
title: Unattended Window and Machine Key
description: Let the Rediacc agent keep working while no one is present, for a fixed window or with a permanent machine key, and the risks of each.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: en
---

By default nothing happens on a team's machines while no one is present. A team admin can allow the agent to keep working unattended for a fixed window, and an organization owner can instead opt in to a permanent machine key. Both apply only to auto-safe fixes ([Agentic Operations](/en/docs/agentic-operations#findings)).

## Open a window

1. At unlock, a team admin ticks **Let the agent work while no one is here**.
2. Tick the danger checkbox first. It starts unticked, and the acceptance is recorded with the text version, the time, the user and the organization. A new text version asks again before the next use.
3. Pick 8, 12 or 24 hours.

During the window:

- The executor holds the config key in memory only, never on disk, until the window ends.
- It runs the checks on the team interval and applies auto-safe fixes only.
- Every other fix, every advisory strategy and every choice that could lose data waits as a question card in the automated chat, and the team admins get a notice and an alert.
- The executor reports every 2 minutes. A window silent for 10 minutes is marked stopped, an agent-stopped finding opens, and the admin who opened it and the team admins are alerted.

## End of the window

The executor starts no new work and asks the admin who opened the window to choose one of two answers. Continue lets the running task finish for at most 2 hours, then removes the container. Remove now removes it at once. Either way the key is dropped and the agent's chat history is kept.

## Risks

While no one watches, the agent can stop a service, delete data that a fix touches or apply a wrong change. Rediacc uses AI, and AI can make mistakes. The Rediacc Terms apply to everything the agent does in a window.

Data-loss steps are never covered by a window, an allowance or a grant. Each asks its own question when it runs. The mode stays off for every installation until the consent text in force is marked reviewed by Rediacc, and the option is disabled with that reason until then.

## The permanent machine key

An organization owner can opt in to a machine-held key that unlocks a copy of the organization key for unattended checks with no window. It has the same auto-safe limit and the same review gate.

The danger text is stricter: until revoked, the key on the machine can read every config of the organization. Acceptance is recorded separately, and the key is listed with a **Revoke** button. A stolen key is a breach, and the owner is told through the breach notice. Enable it only on a machine that is physically and administratively trusted.

## Related

- [Agentic Operations](/en/docs/agentic-operations)
- [Security Advisories](/en/docs/security-advisories)
- [Security model](/en/docs/security-model)
