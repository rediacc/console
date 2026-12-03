---
title: "Security Model: Console, Machines and Browser"
description: "How the command service, machine passes and the browser protect secrets, and what no design can stop."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: en
---

# Security model: console, machines and browser

This page covers what protects a command run from the web console, how people reach machines, and what the browser guards. The wider model is in [Security model](/en/docs/security-model).

## The command service

The command service runs commands for the [web console](/en/docs/web-console) ([Proxy & Executor](/en/docs/proxy-and-executor)).

- The browser verifies the service's signed key, pinned in the web app and the CLI, before sealing anything to it.
- What the browser seals is bound to the session, the organization and the target.
- Sessions end after 30 minutes idle and 8 hours at most.
- Every command and its output are sealed end to end. The service receives only what each command needs, and unattended work receives only the machines and repositories approved for it.
- A machine without a recorded host identity is refused until an admin records it once: scan, then confirm.

The hosted service sees only what one command needs, for minutes. A self-hosted service and the CLI run on the organization's own hosts, so no Rediacc system sees the secret.

## Machine access

People reach machines with short-lived machine passes: SSH certificates valid for about 8 hours, issued under an authority that admins hold. A removed member loses machine access when the pass expires, or at once through the emergency cut-off.

## In the browser

- The organization key stays inside one background worker and cannot be exported.
- Pages show secrets masked and reveal one value at a time, for 2 minutes.
- A strict content security policy allows scripts from the web app's own origin only.

## What no design can stop

- Developer tools on a person's own unlocked browser.
- A script running in the page while it is unlocked.
- A malicious web app served by an untrusted server.
- Browser extensions with access to the page.

## Related

- [Security model](/en/docs/security-model)
- [Web console](/en/docs/web-console)
- [Proxy & Executor](/en/docs/proxy-and-executor)
