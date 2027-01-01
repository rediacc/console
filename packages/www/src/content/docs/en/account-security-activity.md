---
title: Activity, Sessions and Settings
description: Review sign-in sessions and account events, and manage profile, password and two-factor settings.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: en
---

# Activity, Sessions and Settings

Two portal pages cover personal security: Activity shows who did what and from where, and Account settings holds sign-in details.

## Activity and sessions

The Activity page at **/account/activity** lists every signed-in session with its IP address and device.

- **Revoke** ends one session.
- **Revoke other sessions** ends all but the current one.

Below the sessions is the event history, with a type filter, the source and actor of each event and **View details** for the full record.

The history has two scopes. Personal shows only the member's own events. Organization shows every member's events to owners and admins, and a scope selector narrows it to the current team or to all teams.

`rdc` adds its commands on machines to this history. Such an event holds the names of the machine and the app, the command, its result and, after a failure, an error text. It is kept for three months. On a [self-hosted account server](/en/docs/on-premise) it is kept as long as the other events there.

## Account settings

The Account tab of the settings dialog, at **/account/settings**, holds sign-in details. A security summary shows the active session count and the latest security event, with a link to Activity.

- **Profile.** The company name and account email. An email change is verified by mail.
- **Display name.** A change is submitted with a reason and takes effect when an administrator approves it. A pending or rejected request shows its note.
- **Password.** Change the current password, or set one on an account that signs in only with magic links.
- **Two-factor authentication.** Enable an authenticator app, or disable it by confirming a verification code.
- **Feedback reports.** Choose whether failure reports from the CLI are shared with the organization's admins, and whether the console offers to send a bug report when a Rediacc problem causes a failure.

## Related

- [Account Security & API](/en/docs/account-security)
- [Account Management](/en/docs/account-management)
