# PLAN: email templates -- one shared, branded layout and typed building blocks for every account email, the sign-in alert first

Status: approved -- ASKED:2026-12-03T17:54Z (operator ruling "Plan all, start now", worklist #47336b1f; logo: "Render PNG from favicon. We already have public media R2. I suppose we can use it.") <!-- style-ok -->
Owner: d778be9d.
First-Seen: 2026-12-03.
Updated: 2026-12-03.
Priority: P2 -- about 70 account emails share only a bare heading and footer: no logo, no brand colour, no manage-notifications link, hand-built plain text that drifts from the HTML, and a sign-in alert that is one line and a bullet list.
Depends-On: no-dep -- every box builds on code in the tree (`renderCommonLayout` and `renderButton` in private/account/src/email/templates/shared.ts, `EmailService.sendEmail`, the emails.json catalogs, scripts/gates/check-account-email-templates.ts).
Concurrency: parallel -- ET1 (layout and blocks) and ET2 (logo asset) at once; then ET3 (sign-in alert) and ET4 (preview and snapshot harness) at once; then ET5 to ET8 (template families) at once, each owning its own template files; ET9 (gate) last.
Owns: agent/plans/PLAN-email-templates.md, private/account/src/email/**, private/account/src/i18n/locales/*/emails.json, private/account/tests/unit/email-*.test.ts, private/account/tests/integration/email-*.test.ts, private/account/scripts/email-preview.ts, scripts/gates/check-account-email-templates.ts
Live-Proof: bench -- the account Worker renders and sends every email, so ET-L1 delivers the new sign-in alert from eu-bench and reads it in the bench capture store.

## Context (checked 2026-12-03 against the tree)

- 23 template files under private/account/src/email/templates/ export about 70 `render*` functions, each returning `{subject, html, text}`; every one is sent through `EmailService.sendEmail` (private/account/src/services/email.service.ts:331).
- `renderCommonLayout(locale, title, content)` in shared.ts writes the whole page as a string: a 600 px body, an `h2`, the content, an `hr` and a footer (`common.footer` plus the region label or tenant host). `renderButton` is one olive `#556b2f` link. Grey `#666` appears 41 times by hand.
- Plain text is built per template with `buildLines(...)`, so HTML and text can drift. No `color-scheme`, `prefers-color-scheme`, viewport meta, `html lang`, `title` or preheader exists. No footer link to manage notifications or help, and no `List-Unsubscribe` header.
- `renderNewDeviceLoginEmail` (private/account/src/email/templates/security.ts:46) is sent from private/account/src/routes/auth.ts:351, :598 and :1167; it shows IP, the raw user agent and an ISO time. `getClientCountry`, `summarizeUserAgent` and `formatEmailInstant` already exist in the sign-in path.
- The gate scripts/gates/check-account-email-templates.ts checks every `t('...')` key against all locales via its TEMPLATE_FILES list; it does not check HTML structure. No snapshot test of rendered HTML exists.

## Design

D1. One layout. `layout.ts` replaces the body of `renderCommonLayout`, keeping its export name and signature so every template keeps working during the migration. Table-based, inline styles, no external CSS; `html lang` and `dir`, `title`, a hidden preheader, `meta name="color-scheme" content="light dark"`, a small `style` block for `prefers-color-scheme: dark` and narrow screens with the inline styles as fallback. A thin brand bar, the centred logo (D3), a white card, then the wordmark and footer below the card.

D2. Typed blocks. `blocks.ts` exports `paragraph`, `notice({severity: info|warn|danger|success})`, `kvTable(rows)`, `button`, `footer({manageUrl, helpUrl})`; each returns `{html, text}`, so the plain-text part is derived from the same call and cannot drift. Values are escaped in the block; catalog strings stay trusted. Colours live in one `theme.ts` matching the console brand.

D3. Logo. A 2x PNG rendered from the site favicon SVG, with the wordmark as HTML text beside it, published on the public media R2 bucket (served at media.rediacc.com) under an `email/` prefix with a content hash in its name; the layout references the absolute https URL and carries alt text.

D4. The sign-in alert is the model: an amber notice ("A new sign-in to your Rediacc account"), a detail table (account, IP address, location from `getClientCountry`, browser and device from `summarizeUserAgent`, time from `formatEmailInstant`), then two short paragraphs, the second linking to the password-change page. <!-- style-ok -->

D5. Footer links: manage notifications points at the portal notices or notification settings page, help at the docs. Newsletter and digest mails also carry a `List-Unsubscribe` header.

D6. Tests and preview: per template, a unit test renders fixture data and snapshots HTML and text for `en` and `ar` (right to left); one test asserts every link is absolute https, no `link` or external stylesheet appears, and every email has a non-empty text part. `scripts/email-preview.ts` renders every fixture into one local index page.

D7. The gate gains the new block and layout files in TEMPLATE_FILES, a control for them, and a check that no template builds `<html` or `<body` outside the layout.

## Boxes

- [x] ET1 [writer] Layout, theme and blocks per D1 and D2 in private/account/src/email/templates/{layout,blocks,theme}.ts, `renderCommonLayout` delegating to the layout; tests first: each block renders html and text, values are escaped, the layout carries lang, dir, title, preheader and color-scheme; control: a block that drops its text part fails. Accept: `cd private/account && npx vitest run --no-file-parallelism tests/unit/email-layout.test.ts` rc 0 and `npx tsc --noEmit -p .` rc 0.
    (ticked) 2026-12-03T20:01:03Z by d778be9d: commit:c7215356da (private/account c75019c0, in the committed gitlink): layout.ts, blocks.ts, theme.ts landed, renderCommonLayout delegates to renderLayout (private/account/src/email/templates/shared.ts:89); accept: vitest tests/unit/email-layout.test.ts rc=0 (21 passed, text-parity control at private/account/tests/unit/email-layout.test.ts:128) and npx tsc --noEmit -p . rc=0
- [x] ET2 [writer] Logo asset per D3: render the favicon SVG to a 2x PNG, publish it to the media R2 bucket under `email/` with a content-hashed name, and record the URL in theme.ts; control: an HTTP GET of the URL answers 200 with `image/png`. Accept: `curl -sI <url>` shows 200 and image/png.
    (ticked) 2026-12-06T04:42:08Z by d778be9d: commit:f0dde62edf curl -sI on LOGO_URL of logo.ts (the content-hashed PNG under media.rediacc.com/email/) answers HTTP/2 200 with content-type image/png
- [x] ET3 [writer] The sign-in alert per D4 on the blocks, with location and a readable browser; new `emailLayout.*` and alert keys in en and the 12 other locales; tests first. Accept: its snapshot test rc 0 and `npm run check:ci-i18n-account-email-templates` rc 0.
  Depends on: ET1.
    (ticked) 2026-12-06T04:41:57Z by d778be9d: commit:c53b0ae93e cd private/account && npx vitest run tests/unit/email-signin-alert.test.ts rc 0 (21 passed, snapshots) and npm run check:ci-i18n-account-email-templates rc 0
- [x] ET4 [writer] Snapshot harness and preview per D6. Accept: `cd private/account && npx vitest run --no-file-parallelism tests/unit/email-snapshots.test.ts` rc 0 and `npx tsx scripts/email-preview.ts` writes the index page.
  Depends on: ET1.
    (ticked) 2026-12-05T18:47:56Z by d778be9d: snapshot harness and preview landed in private/account 4af7fc3d; accept vitest rc 0, 161 tests commit:4af7fc3d
- [x] ET5 [writer] security.ts (13 emails, shared `renderSecurityEmail`) on the blocks, details as `kvTable`. Accept: snapshot tests rc 0, the i18n email gate rc 0.
  Depends on: ET1, ET4.
    (ticked) 2026-12-06T05:26:20Z by d778be9d: landed a93a80a81d51 (lease 633); accept: email snapshot + unsubscribe vitest rc 0 (165 passed), check:ci-i18n-account-email-templates rc 0, run 2026-12-06 on tip 472d9eda8e
- [x] ET6 [writer] auth.ts, organization.ts, identity-transfer.ts, delegation-*.ts, unattended.ts, forensics.ts, security-incident.ts, advisory.ts on the blocks. Accept: snapshot tests rc 0, the i18n email gate rc 0.
  Depends on: ET1, ET4.
    (ticked) 2026-12-06T05:26:23Z by d778be9d: landed a93a80a81d51 (lease 633); accept: email snapshot + unsubscribe vitest rc 0 (165 passed), check:ci-i18n-account-email-templates rc 0, run 2026-12-06 on tip 472d9eda8e
- [x] ET7 [writer] billing.ts, eligibility.ts, legal.ts, org-security-2fa-reminder.ts on the blocks. Accept: snapshot tests rc 0, the i18n email gate rc 0.
  Depends on: ET1, ET4.
    (ticked) 2026-12-06T05:26:26Z by d778be9d: landed a93a80a81d51 (lease 633); accept: email snapshot + unsubscribe vitest rc 0 (165 passed), check:ci-i18n-account-email-templates rc 0, run 2026-12-06 on tip 472d9eda8e
- [x] ET8 [writer] partner*.ts, digest.ts, newsletter.ts, contact.ts, lead-magnet.ts on the blocks, with `List-Unsubscribe` per D5 on newsletter and digests. Accept: snapshot tests rc 0, the i18n email gate rc 0.
  Depends on: ET1, ET4.
    (ticked) 2026-12-06T05:26:29Z by d778be9d: landed a93a80a81d51 (lease 633); accept: email snapshot + unsubscribe vitest rc 0 (165 passed), check:ci-i18n-account-email-templates rc 0, run 2026-12-06 on tip 472d9eda8e
- [x] ET9 [writer] Gate per D7 in scripts/gates/check-account-email-templates.ts with its control. Accept: `npm run check:ci-i18n-account-email-templates` rc 0, and the planted raw `<html` in a template fails it.
  Depends on: ET5, ET6, ET7, ET8.
    (ticked) 2026-12-20T23:04:18Z by d778be9d: box judge tick: landed commit:087ba952ce01; 4/4 clause(s) met; accept: 1 command(s) rc 0
- [x] ET-L1 [live] LP-bench: a new-device sign-in on eu-bench delivers the new alert; the received HTML matches the ET3 snapshot structure. Accept: the bench capture store holds the mail with the notice, the table and the footer links.
  Depends on: ET3.
    (ticked) 2026-12-22T21:30:48Z by d778be9d: bench eu at commit:ea3ef20def 2026-12-22T20:29Z: new-device alert captured with notice, detail table, password link in text and HTML and footer links; new_device_mail_proof --config eu-bench rc=0; .ci/cache/pause/d778be9d/drills/bench2/logs-a/s5-mail.out
- [x] LP-bench [live] Fresh bench receipt through worklist.py --live-proof, after this plan's bench-deployable boxes land.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-22T06:37:43Z by d778be9d: live-proof lp-df1d4ca2af26 bench account-smoke rc=0, bench Worker version 113ecf4d deployed from the proof snapshot
