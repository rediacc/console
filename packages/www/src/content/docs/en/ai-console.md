---
title: AI in the Web Portal
description: The console assistant chat, the AI provider list and the AI usage and credits page in the Rediacc web portal.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 13
language: en
---

# AI in the Web Portal

The web portal carries three AI pages: the assistant chat, the provider list the chat draws on, and a page that reports model usage and the Rediacc AI credit balance. Each section below names what the page is for and its main actions.

## Assistant Chat

The assistant chat at **/account/console/ai** is a conversation with a model that can read and operate the organization's infrastructure through the same commands the [web console](/en/docs/web-console) offers. It is for questions such as which repositories are running, when each backup last ran, or whether anything is unhealthy, and for acting on the answer.

Main actions:

- **Ask or give an instruction.** The composer sends a message, and Stop ends a reply that is still streaming. Starter suggestions on the empty chat cover machines, repositories, backups and health.
- **Add context.** A chat opened from a machine or repository page can attach that resource, so the question needs no names.
- **Pick the model and effort.** Both pickers default to the provider profile's own setting and apply to the next message.
- **Approve commands.** Every command the assistant proposes that changes or deletes data asks for its own approval: the chat shows the full command, and one tap of the approval key runs exactly that command, once. This holds in every mode, Dangerously allow included, so the assistant never runs a dangerous command without a person's tap. See [Approvals](/en/docs/config-storage#approvals).
- **Edit and branch.** An edited message keeps the earlier version, and the version arrows move between branches.
- **Manage history.** Conversations are listed by recent use, can be pinned, opened again and deleted. Opening a stored conversation requires the config to be unlocked.

The chat reads its AI profile from the encrypted config, so sending is disabled while the config is locked. See [Config Storage](/en/docs/config-storage) for unlocking. The token counters beside a reply show input and output tokens, and a credit chip shows the balance when the Rediacc AI is the provider.

## AI Providers

The provider list at **/account/console/ai-providers** decides which models the assistant can use. Each provider is a profile: a preset (for example Anthropic or a custom endpoint), a base URL, a model, a maximum output size and an optional default effort. Keys are written to the encrypted config and are never sent to Rediacc.

Main actions:

- **Add provider** opens the profile form, and Edit changes an existing profile. A key left blank keeps the stored one.
- **Test** runs a real call in which the model must call a test tool and answer. The result reports pass or fail with a reason, the HTTP status, the latency and the capabilities observed (streaming, tools).
- **Make default** marks the profile the assistant starts with.
- **Remove** deletes the profile from the config.

Providers are scoped to a config. Organization providers apply to every team that has none of its own, and team providers take precedence for that team. Owners and admins manage the organization's providers, and team admins manage their team's. An organization can also restrict which models its members may use, from the model policy block on the same page.

## AI Usage and Credits

The page at **/account/ai-credits**, shown as the AI tab of the account settings, reports what the models were used for and what the Rediacc AI credit balance is. It is for checking cost and spotting an unexpected spender.

Main actions:

- **Choose a period.** The period selector sets the window for every table.
- **Read usage.** Usage is broken down by day, by model and by member, with calls, failed calls and input, output and cached tokens. An owner or admin sees every member on every provider, and a member sees only personal usage.
- **Export CSV** downloads the usage for the period.
- **Read the credit balance.** On plans that include the Rediacc AI, the balance and the credit lots show what was granted, when each lot expires and its state (active, expired or refunded). A low balance is flagged, and credits are added through support. When the Rediacc AI is switched off for the organization, or paused for everyone, the page says so.

Usage on the organization's own provider keys is reported here too, whether or not the plan includes Rediacc AI credits.
