# Plan coverage audit: design conversations of session d778be9d, 2026-12-02 and 2026-12-03

Method: the transcript d778be9d-...jsonl was scanned for user messages and AskUserQuestion answers from 2026-12-02 (234 rows; the last user row is 2026-12-03T09:09Z). Each topic was compared with agent/plans/*.md, agent/plans/QUEUE.md and agent/worklist/d778be9d.jsonl. Nothing was edited except this file.

## Summary table

| # | Topic | Plan file | Git state | In QUEUE Promoted | Rulings missing from the plan text |
|---|-------|-----------|-----------|-------------------|-------------------------------------|
| 1 | Config modes | agent/plans/PLAN-config-modes.md | committed (6011a2af66) and modified in the tree | yes, #156 | (a) The 07:54Z rulings are not recorded as rulings: Open rulings 1 and 2 still read as open DEFAULTs (history re-encrypt, one org SSH authority) and there is no R6/R7 with `ASKED:2026-12-03T07:54Z`. (b) Org-level config under isolation is NOT parked (see below). |
| 2 | Org security levels | agent/plans/PLAN-org-security-levels.md | committed (e02f6c717f), modified in the tree | yes, #157 | none found. R1-R7 carry ASKED:08:09Z. The 08:08Z "fix all three defects now" is R7. |
| 3 | Config change awareness | agent/plans/PLAN-config-change-awareness.md | committed (28a670e7d6) | yes, #158 | none found. R1-R6 cover bell piggyback, auto-load except a dirty editor, smart merge, author for all readers, Teams-style popups. The ASKED stamp is date-only. |
| 4 | Approve-page Decline, AP16, keyed step fingerprint | agent/plans/PLAN-cli-approval-tap.md | committed (85add7948c) | yes, item 2 | MISSING: the Decline ruling (07:56Z) has no box. The plan has no AP16, no "decline" and no "push token" text. Also missing: the 07:25Z ruling "Plan it now" for a keyed (HMAC) step fingerprint. R1-R5 (02 Dec) are present. |
| 5 | Partner leads share contact with consent | no plan; landed as code | commits 81c98aa343 (legal 2026-12-04 versions) and 300ebf8f87 (account c820dc68) | n/a | Worklist #57b785aa is ticked. PLAN-pricing-public-calculator.md and PLAN-pricing-partner-directory.md do not record the reversal of "company and domain only". The 12-locale pass is owed (#590c9bb1). |
| 6 | SSO / SCIM / social login | agent/plans/PLAN-identity-sso.md | UNTRACKED | NO (0 hits) | Content matches the rulings: R1-R7 (free only, Apple excluded, social on all plans, OIDC/domain/JIT from Professional, enforcement/SCIM/groups from Business, IdP MFA opt-in sign-in only, SAML/LDAP dedicated only, safety rules first). Not committed, not in QUEUE. Defect item #71ea9ff1 is only partly named. |
| 7 | Bench unlock defect from pending Terms | no dedicated plan | fixed in code | n/a | Commits: e3a22a82dc (CLI Terms refusal names its cause), 7e6acc2c01 (account bump, pending-Terms unlock message), c28b408f82 (Terms consent 409 fix and one-zod-copy bundle test), 20578e77d5 (bench unlock fix). Tests came with them. Nothing missing. |
| 8 | /tmp/findings.txt UI findings and plan-limits consolidation | MISSING | no plan file | no | Worklist #e09ec97e is open, leased to "lead", "lead writes the findings plan". All rulings below are unwritten. Copy of the file: .ci/cache/pause/d778be9d/findings-2026-12-03.txt (the /tmp original still exists). |
| 9 | Multi-config investigation and extras | see rows | | | #f1d864b6 (unsorted list) is covered by PLAN-config-modes O1-O3 (landed). #1db24192 (sealed poll rollback, config without resources.repositories, dead error classes, invitation over-issue) and #71ea9ff1 are open worklist defects with no plan box. |

## Topic 1: the parked question that is NOT parked

At 07:54Z the operator was unsure about the org-level config under team isolation and asked for a consult and a re-ask.
- Consult a803156b2a8ca5f75 returned (worklist #30a6ff24, ticked 08:00Z): it recommends option E, an admin-only org config with the policy ceiling copied into each team store. Option A needs a cross-store pointer fix.
- The note says the question waits for the security-level investigation. The later /ask rounds (08:08Z, 08:16Z, 08:35Z, 08:41Z, 08:47Z, 09:04Z) never asked it again.
- No open [?] item exists for it. The plan's Open ruling 3 still carries the old DEFAULT: the org config stays in the org store, readable and writable by every org member.
- That default contradicts the consult recommendation. Fix: park a `[?]` with `DEFAULT: E`, or ask it at the next /ask.
- Ruled 07:54Z (still to be written into the plan as rulings): history fate = "Re-encrypt it all (Recommended)"; SSH authority = "Keep one org authority (Recommended)".

## Topic 4: rulings to write into PLAN-cli-approval-tap.md

1. AP16 (Decline), `ASKED:2026-12-03T07:56Z`. The operator answered "Push token + passkey (Recommended)". Worklist #2a977087 (ticked) carries the ruling text, and #819cb982 (open) is the implementation order.
   - Decline = push capability token + passkey (consult options C+F).
   - The push payload carries HMAC(server key, id) in the URL fragment, so a decline from the notification needs no sign-in.
   - A CLI-printed link declines with one passkey tap.
   - Never decline on id alone or on a match code.
   - Audit method is `session|passkey|link`, with the IP recorded for `link`.
   - The CLI reports a link decline distinctly ("declined from the notification").
   - Test: a leaked CLI-printed id alone cannot decline.
   - Evidence: id is randomUUID (122 bits, action-request.service.ts:197), TTL 10 min, decideLimit 20/min/IP. The real risk is ids leaked through CLI output (tap.ts:118) and request logs.
   - Files: private/account src/routes/action-requests.ts, src/services/action-request.service.ts, web/src/pages/approve/action-api.ts, web/src/sw/push-handler.ts, packages/shared/src/approval/request.ts, packages/cli/src/services/approval/tap.ts.
   - Background: the operator first asked whether Decline without sign-in is safe against brute force, and whether anyone in the world could cancel; the consult answered that.
2. Keyed step fingerprint, `ASKED:2026-12-03T07:25Z`. The operator answered "Plan it now (Recommended)". Today the CLI sends a plain per-value hash, so a weak secret can be guessed from the server database. The fix uses a key the CLI and machine share but the server lacks, and changes every stored fingerprint (recipe grants, fix plans, approvals). The plan has AP15 (secret-blind digest) but no keyed box.
3. Already present (R1-R5, 02 Dec): build it and cover agent flows via push; per-person window with org override and org max; renet monitor-first; keep "Dangerously allow"; MCP grant approvals by the grant owner only.

## Topic 8: rulings to write into a new PLAN (findings: docs proof system, screenshots, run layout, plan limits)

Operator request, 2026-12-03T08:51Z: a UI agent had produced many findings in /tmp/findings.txt; analyse them with sub-agents, ask the questions first, then plan.

Answers at 09:04Z and 09:07Z:
1. Docs structure: the CLI reference page may stay huge. Every other page is made better at about 500 words, with screenshots where possible (one short page per portal screen).
2. Changed proof (the code a doc section points to changed): the operator first asked for something between fail and warn, then chose "Fail unless agent confirms". A missing file or symbol fails outright. A changed proof fails unless the triage agent confirms.
3. Agent confirmation: "Yes, with written reason (Recommended)". The Sonnet triage agent, run in CI, may approve "still correct" on its own, with a written reason recorded.
4. Screenshots: "English, light; git as WebP (Recommended)". They are generated from a local seeded portal (never bench or production). Only English and the light theme. The images are stored in git as WebP.
5. Run layout: "Dock + Runs history (Recommended)". A dock (Terminal | Runs) plus a Runs history. Jobs merged into Runs, and every run gets a Details page (per worklist #e09ec97e).
6. Translations: English first, but all translations must ship when the English docs are finished (all 12 locales before the change is done).
7. Business plan limits: the operator did not remember and asked to check the latest pricing plans, and to keep one consolidated place to refer to, to avoid inconsistencies. Lead finding (#e09ec97e update 09:08Z): the ruled model is PLAN-pricing-plan-model R7 (ASKED 2026-11-27): one machine PER floating licence. Business 1-39 licences, Professional 1-5, Enterprise 40+. The portal's 20 is the subscription's own maxActivations. A single source exists at packages/shared/src/subscription/constants.ts (PLAN_LIMITS, PLAN_CAPS, PLAN_PRICING, PLAN_FLOATING_LICENCES). Consolidate with:
   - a PLAN_LIMIT_TABLE view
   - generated doc and en.json regions
   - placeholders in locale prose
   - check-pricing-consistency.ts extended to account-management.md and the machine semantics
8. Remaining UX questions (G1-G7, screenshot storage details, pilot pages, coverage) default to the analysts' recommended options. The analyst reports (A/B docs and proofs, C screenshots, D UX with 17 questions) are not on disk under agent/. They need re-running or retrieval via the agent ids ae89901f70b189aa4, a2855e4299d1630db, a8fd1670a93cac93b.
9. Context: the findings split into A (information architecture), B (proof hashes plus agent triage), C (automated local screenshots), D (portal UX fixes). Existing neighbours: agent/plans/PLAN-page-docs.md, PLAN-console-dock-prompt.md, PLAN-funnel-metrics.md.

## Other rulings in the window, coverage

| Ruling (ASKED) | Where it lives |
|---|---|
| 12-02 05:47Z: repo outbound setting also binds `rdc term` with an opt-out; keep human approval for agent-grant config changes; add a picker for unattended approvals; machine keys re-approved at most every 30 days with a reminder | Not checked line by line. grep found no plan text for the shell opt-out (PLAN-repo-resource-limits.md has no shell/opt-out hit). Worth a Plan agent's check. |
| 12-02 11:01-11:15Z queue promotions; free plan 1 user and partners exempt; new server-side funnel plan, utm stored on the user and disclosed | QUEUE.md and PLAN-funnel-metrics.md exist. The partner exemption is stated in PLAN-identity-sso.md context 10, but defect #71ea9ff1(1) says partner orgs have no seat cap today. |
| 12-02 12:33Z: AI chat "+" picker with chips, names only, build now; investigate why the chat sometimes denies an earlier action | Landed (5d2ab8d1cc, the composer's resource picker). The chat-continuity investigation result is not checked. |
| 12-02 13:14Z: agents may delete their own scratch repos; use org A's member for unlock probes | No plan text found. Agent policy only (hz-lat-scratch has no hit in plans). |
| 12-03 03:38Z: skipped tests must fail loudly; non-EU business customers pay no VAT (export of services) | VAT: PLAN-pricing-billing-upgrade.md mentions it. Loud skips: no plan hit, treated as a gate or code change. |
| 12-03 03:47Z: replace miniflare in the shared tests | No plan hit. Commit 8b4f2a63df adds a one-edge exception instead of a replacement, which differs from the ruling. Check. |
| 12-03 03:56Z: restore-only window is deleted with the subscription, but behind a bool switch so it can be enabled later | Not found as a plan clause (PLAN-backup-program.md and the pricing plans mention restore-only). Check. |
| 12-03 08:35Z, 08:41Z: sign-up gives no session until the email is proven (#9143c719); SSO sessions bound to one org | PLAN-identity-sso.md R7 and the D-sections. |

## Parked items worth acting on (open worklist)

- #819cb982: implement Decline (the AP16 box), open.
- #e09ec97e: findings plan unwritten, open, leased to "lead".
- #71ea9ff1 and #1db24192: defects with no plan box.
- #590c9bb1: 12-locale pass for the partner-consent keys.
- No `[?]` item exists for the org-level config under isolation.

## Actions for a Plan or writer agent

1. Commit agent/plans/PLAN-identity-sso.md and add it to QUEUE.md Promoted, because the operator approved it (ASKED 08:48Z).
2. Add AP16 (Decline) and a keyed-fingerprint box to PLAN-cli-approval-tap.md using the text above.
3. In PLAN-config-modes.md: write R6 (history re-encrypted) and R7 (one org SSH authority) with `ASKED:2026-12-03T07:54Z`, delete the matching Open rulings, and either park Open ruling 3 as `[?]` with `DEFAULT: E` or ask it.
4. Write agent/plans/PLAN-docs-proof-system.md (or similar) from the Topic 8 section, and add it to QUEUE.md Promoted.
5. Add partner-consent wording to PLAN-pricing-public-calculator.md.
6. Verify the miniflare, restore-window and outbound-shell rulings against code.
