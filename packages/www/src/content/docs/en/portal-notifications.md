---
title: Portal Notices and Email Notifications
description: The Notices page for license, backup and account alerts, and the Notifications page that sets which emails the portal sends.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: en
---

# Portal Notices and Email Notifications

The portal reports events in two places. Notices is the in-portal list of license, backup and account alerts. The Notifications page decides which of those events also arrive by email.

## Notices

The Notices page at **/account/notices** is for finding out what needs attention without waiting for an email: a license close to its refresh deadline, a backup that failed, a certificate about to expire. Notices are kept for 180 days. The bell in the portal header shows the unread count and opens the latest few, and View all leads to the full page.

Main actions:

- **Mark read** clears the unread state of one notice. **Mark all read** in the bell clears it for all.
- **Dismiss** removes a notice from the list.
- **Show details** expands a notice that groups several repositories or licenses. Repository names appear once config storage is unlocked, and until then each item shows the first 8 characters of its GUID.
- **Open the timeline** appears on a forensic anomaly notice and jumps to the timeline of the affected repository.
- **Next** pages further back in the history.

A license notice lists each license with its refresh-by and hard-expiry dates. `rdc plan status` shows the exact command that renews each one. A license whose repository no longer exists is removed with `rdc plan retire <guid>` or with Dismiss on the Plan page.

### Popups

A new notice also appears as a popup at the bottom right of the portal, in one tab of the browser at a time. Notices that existed before the first visit in a browser do not pop up.

- **Mark as read** clears the notice and the bell count.
- **Close** hides the popup and leaves the notice unread.
- Info and warning popups hide after 10 seconds, paused on hover and focus. Critical popups stay until acted on.
- At most three show at once, and a `+N more` opens the bell.

The switch **Show new notices as popups** under **In the portal** on the Notifications page turns popups off. The bell is unchanged.

## Notifications

The Notifications page at **/account/notifications** is for choosing which emails the portal sends. Preferences are per member, and each switch applies at once.

The page has three groups:

- **Security.** Password, email and two-factor changes are always sent and show a Required badge. New device sign-ins, CLI device approvals, API token creation, failed-login lockouts and revoked sessions can be switched off.
- **Organization and product.** Invitations accepted, role and team changes, repository refresh and expiry reminders, license renewal reminders, backup health, certificate, test license and delegation certificate expiry, and forensic anomaly warnings. An event is sent only when the member's role makes it relevant.
- **Newsletter.** Subscribe or Unsubscribe controls product updates and newsletter mail, independent of the account emails above.
