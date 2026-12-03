---
title: Partner Portal
description: Joining the Rediacc partner program, managing the partner team and profile, and getting certified.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: en
---

# Partner Portal

The partner portal is the part of the web portal for members of the Rediacc partner program, under **/account/partner**. It covers joining the program, getting certified, managing customers and evaluation licenses, and registering deals and building offers. A person who belongs to both the program and a regular account picks one at sign-in and can switch from the sidebar. An account outside the program sees a notice that partner access is needed. Customers, deals and offers are described in [Partner customers, deals and offers](/en/docs/partner-portal-customers).

## Join the program

1. Open the link in the invitation email. It leads to **/account/partner/invite/accept**.
2. The link joins the partner organization and continues to the portal.

A link without its token, one that expired or one already used shows an explanation. A partner administrator can send a new invitation.

## Dashboard, team and profile

| Page | Path | Use |
|---|---|---|
| Dashboard | `/account/partner` | Tier progress with the next tier's requirements, a warning when certificates expire within 30 days, recent deals, achievements and the drill streak |
| Team | `/account/partner/team` | Members and pending invitations. Partner admins can **Invite member** by work email, **Remove** a member and **Cancel** an invitation. Other members see the list only |
| Public profile | `/account/partner/profile` | The listing in the public Find a partner directory. Listing is opt-in. Fields are display name, description, logo URL, countries, languages and services. **Save listing** stores them |

An administrator approves each listing, and changing any public field sends it back for approval. Only a partner admin can edit.

## Get certified

1. Open **/account/partner/study**. Three tracks (sales, technical and clustering) are sequences of modules.
2. Open a module. Its lesson holds interactive activities, and **Mark complete** unlocks after every activity has been tried.
3. When the modules of a track are done, **Take the exam** becomes the next step.
4. Open **/account/partner/exam/:track** and select **Start exam**. The exam has 20 questions in 30 minutes. **Submit exam** scores it.
5. A score of 10 or more passes and issues a standard certificate. A score of 17 or more issues the Pro certificate. After a miss, the result view recommends modules to revisit.

The daily drill at **/account/partner/drill** is five questions a day with no timer. A wrong answer costs nothing, each answer shows an explanation and the summary shows the current and longest streaks.

## Certificates

The page at **/account/partner/certificates** lists certificates with number, holder, track, dates and status. **Download PDF** saves one, and **Copy verification link** gives a link anyone can open. Renewal dates drive the dashboard warnings.

The public page at **/account/verify** checks a certificate number, and **/account/verify/:certificateNumber** opens the result directly. No sign-in is needed. It shows the holder, track, program, status and dates, or states that the number was not found.

## Sales enablement

The index at **/account/partner/enablement** collects talking points and guides: what Rediacc is, an elevator pitch, core capabilities, a first-meeting guide, objection handling, competitive positioning, a solution selector, product versus services and a pricing explainer. Each topic opens at **/account/partner/enablement/:slug**.

## Related

- [Partner customers, deals and offers](/en/docs/partner-portal-customers)
- [Partner administration](/en/docs/admin-portal-partners)
- [Subscription & Licensing](/en/docs/subscription-licensing)
