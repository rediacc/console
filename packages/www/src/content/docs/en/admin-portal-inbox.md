---
title: Contact, Feedback and Newsletter Administration
description: How root administrators review contact messages, CLI feedback reports, newsletter subscribers and lead magnet downloads.
category: Guides
tags:
  - account
subcategory: account
order: 16.2
language: en
---

# Contact, Feedback and Newsletter Administration

These root-only pages under **/account/admin** collect what visitors and users send in.

## Contact

| Page | Path | Use |
|---|---|---|
| Overview | `/account/admin/contact` | Counts of contact-form submissions: total, last seven days and by subject |
| Submissions | `/account/admin/contact/submissions` | Each message with name, subject, source and language. Filter by status (new, read, replied, archived) and subject. Set a status or delete a message |

## Feedback

Feedback comes from the `rdc feedback` command.

| Page | Path | Use |
|---|---|---|
| Overview | `/account/admin/feedback` | Distinct fingerprints and total occurrences, with a link to the reports |
| Reports | `/account/admin/feedback/reports` | Reports grouped by fingerprint with command, error, occurrences, reporters, organizations, versions, and first and last seen. Change the status of a group here. A fixed group records the version that fixed it |

## Newsletter

| Page | Path | Use |
|---|---|---|
| Growth | `/account/admin/newsletter` | Subscribers by source, conversion rate and lead magnet downloads |
| Subscribers | `/account/admin/newsletter/subscribers` | Subscribers with source, language and status (pending, confirmed or unsubscribed). Filter by status or source, and delete a subscriber |
| Lead magnets | `/account/admin/newsletter/lead-magnets` | Downloads of the gated website resources, with the magnet and date |

## Related

- [Admin Portal](/en/docs/admin-portal)
- [Partner Administration](/en/docs/admin-portal-partners)
