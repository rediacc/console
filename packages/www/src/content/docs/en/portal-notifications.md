---
title: Portal Notices and Email Notifications
description: The Notices page for licence, backup and account alerts, and the Communications page that sets which emails the portal sends.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: en
---

# Portal Notices and Email Notifications

The portal reports events in two places. Notices is the in-portal list of licence, backup and account alerts. Communications decides which of those events also arrive by email.

## Notices

The Notices page at **/account/notices** is for finding out what needs attention without waiting for an email: a licence close to its refresh deadline, a backup that failed, a certificate about to expire. Notices are kept for 180 days. The bell in the portal header shows the unread count and opens the latest few, and View all leads to the full page.

Main actions:

- **Mark read** and **Mark all read** clear the unread state.
- **Dismiss** removes a notice from the list.
- **Show items** expands a notice that groups several repositories or licences. Repository names appear once config storage is unlocked, and until then each item shows the first 8 characters of its GUID.
- **Open the timeline** appears on a forensic anomaly notice and jumps to the timeline of the affected repository.
- **Load more** pages further back in the history.

A licence notice lists each licence with its refresh-by and hard-expiry dates and the exact command that renews it, such as `rdc plan status`. A licence whose repository no longer exists is removed with `rdc plan retire <guid>` or with Dismiss on the Plan page.

### Popups

A new notice also appears as a popup at the bottom right of the portal, in one tab of the browser at a time. Notices that existed before the first visit in a browser do not pop up.

- **Mark as read** clears the notice and the bell count.
- **Close** hides the popup and leaves the notice unread.
- Info and warning popups hide after 10 seconds, paused on hover and focus. Critical popups stay until acted on.
- At most three show at once, and a `+N more` opens the bell.

The switch **Show popups** under **In the portal** on the Communications page turns popups off. The bell is unchanged.

## Communications

The Communications page at **/account/notifications** is for choosing which emails the portal sends. Preferences are per member, and each switch applies at once.

The page has three groups:

- **Security.** Password, email and two-factor changes are always sent and show a Required badge. New device sign-ins, CLI device approvals, API token creation, failed-login lockouts and revoked sessions can be switched off.
- **Organization and product.** Invitations accepted, role and team changes, repository refresh and expiry reminders, licence renewal reminders, backup health, certificate, evaluation and delegation certificate expiry, and forensic anomaly warnings. An event is sent only when the member's role makes it relevant.
- **Newsletter.** Subscribe or Unsubscribe controls product updates and newsletter mail, independent of the account emails above.
