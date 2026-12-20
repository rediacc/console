# PLAN: Repo secrets: Secrets tab, write-only rule, per-key audit, per-key fork policy, .env import, machine-seal opt-in (F11, F12', F16, F8', F36 UI)

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes
Priority: P1 -- the reveal gap is live today (repo secret values are shown after set in the CLI and the web), and rehearsal forks depend on the per-key fork policy (F16)
Concurrency: parallel -- FKC1, FK1, FK2 and FK3 start at once. repo-secret.ts: FK3, FK4, FK6, then PLAN-fu-foundation FDC1. console-events.ts: FK3, then PLAN-fu-foundation FD16, then PLAN-fu-apply FA7. The web locale catalog console.json: PLAN-run-animations RA13 first, then FK5 (English) and FK8 only. GEN files: FK4, then FK6.
Owns: agent/plans/PLAN-fu-secrets.md, packages/cli/src/commands/config.ts, packages/cli/src/commands/config/edit.ts, packages/cli/src/commands/repo-secret.ts, packages/cli/src/commands/__tests__/config-show-reveal-secret-paths.test.ts, packages/cli/src/commands/__tests__/repo-secret*.test.ts, packages/shared/src/config-schema/secrets-schema.ts, packages/shared/src/config-schema/__tests__/secrets-schema*.test.ts, packages/shared/src/audit/console-events.ts, packages/shared/src/audit/__tests__/console-events.test.ts, private/account/src/routes/console.ts, private/account/tests/integration/console-reveal.test.ts, private/account/web/src/pages/console/RepoDetail.tsx, private/account/web/src/pages/console/__tests__/repo-detail-secrets*.test.tsx, private/account/web/src/components/console/secrets/**, private/account/web/src/i18n/locales/*/console.json, packages/shared/src/cli-contract/data/contract.generated.ts, packages/cli/src/config/command-docs.ts, packages/cli/src/i18n/locales/*/cli.json
Live-Proof: bench -- account served code and the web change; account-smoke on the eu bench. The executor set and rotate proof is FKL1.

## Rulings

- F11: a Secrets tab on the repo detail page (key, mode, last changed, used-by, repo/fork switch; set and rotate run `repo secret` through the executor, so values never touch the server; per-key audit events; later `.env` import).
- F12' (supersedes F12): repo secret values are not shown after set in any Rediacc surface; this is a display and audit rule, since a member who can open the config holds the plaintext in their own client.
- F16: the Secrets tab, the write-only rule, the per-key audit and the per-key fork policy are their own plan inside the program, landing early, coordinated with PLAN-sma-secrets and the config-editor plans (FKC1).
- F8' with F8's per-key policy: managed secrets stay opt-in per key, `none` by default, with `placeholder` and `test-value` the other modes.
- F36: the admin opts in per repo to seal managed secrets to the machine key; FK7 is the UI half, PLAN-fu-foundation FD13 the machine half.
- I8: the header carries `no-dep`; every edge sits on a box.

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- The CLI reveal is `config show --reveal` (option at packages/cli/src/commands/config.ts:400), gated by `applyRevealGate` (packages/cli/src/commands/config.ts:253) and called at packages/cli/src/commands/config.ts:416; the gate refuses agents and non-TTY callers and audits, but reveals every path, repo secrets included. `config edit --reveal` and `--dump --reveal` (packages/cli/src/commands/config/edit.ts:70-85) write the whole unredacted config; FK1 covers every CLI reveal path, both commands.
- The server reveal route is `POST /reveal` (private/account/src/routes/console.ts:1494-1512): owner or admin, elevated, rate-limited and audited, with no exclusion for repo secret paths.
- The web locale catalogs live at private/account/web/src/i18n/locales/<locale>/console.json in 13 locales; private/account/web/src/components/console/secrets/ does not exist yet.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] FKC1 [lead] Ask the owners of PLAN-config-editor and PLAN-config-change-awareness (ConfigEditor.tsx) to hide reveal for repo secret paths; align with PLAN-sma-secrets SC5 and SC8; `ui/tabs.tsx` stays with PLAN-chat-surface.
  Depends on: none.
  Owns: the worklist items only. Accept: the worklist item ids recorded in the tick evidence
    (ticked) 2026-12-19T13:51:54Z by d778be9d: coordination recorded as correction lines at agent/plans/PLAN-config-editor.md:24 and agent/plans/PLAN-config-change-awareness.md:212; items filed for the owner's open work: #c35f334c, #86ef8292.
- [x] FK1 [writer] Every CLI reveal path keeps repo secret values as stubs: `config edit --reveal` and `--dump --reveal` (packages/cli/src/commands/config/edit.ts:70-85) and `config show --reveal` (packages/cli/src/commands/config.ts:253, :416).
  Depends on: none.
  Owns: packages/cli/src/commands/config.ts, packages/cli/src/commands/config/edit.ts, packages/cli/src/commands/__tests__/config-show-reveal-secret-paths.test.ts (new). Tests first: the test expects a stub for a repo secret path from each command and gets the value today. Accept: `cd packages/cli && npx vitest run src/commands/__tests__` rc 0
    (ticked) 2026-12-07T17:40:16Z by d778be9d: present (survey judge, round ecf12aa9): landed 01c6540312, every clause found in the tree; packages/cli/src/commands/config/edit.ts:77
- [x] FK2 [writer] The server reveal refuses repo secret paths (private/account/src/routes/console.ts:1494-1512).
  Depends on: none.
  Owns: private/account/src/routes/console.ts, private/account/tests/integration/console-reveal.test.ts. Tests first: a reveal of a repo secret path answers 200 today. Accept: `cd private/account && npx vitest run tests/integration/console-reveal.test.ts` rc 0
    (ticked) 2026-12-07T17:40:18Z by d778be9d: present (survey judge, round ecf12aa9): landed 74c1beba2f, every clause found in the tree; private/account/src/routes/console.ts:415
- [x] FK3 [writer] A per-key audit event carrying the key name and a change counter, never the value or a digest.
  Depends on: none.
  Owns: packages/shared/src/audit/console-events.ts, packages/shared/src/audit/__tests__/console-events.test.ts, packages/cli/src/commands/repo-secret.ts. Tests first: an event schema test for the new event. Accept: `(cd packages/shared && npx vitest run src/audit) && (cd packages/cli && npx vitest run src/commands)` rc 0
    (ticked) 2026-12-07T17:40:20Z by d778be9d: present (survey judge, round ecf12aa9): landed e875a987a6, every clause found in the tree; packages/shared/src/audit/console-events.ts:40
- [x] FK4 [writer] A per-key fork policy `none|placeholder|test-value`, `none` by default, plus one GEN edit.
  Depends on: FK3.
  Owns: packages/shared/src/config-schema/secrets-schema.ts, packages/cli/src/commands/repo-secret.ts, GEN (packages/shared/src/cli-contract/data/contract.generated.ts, packages/cli/src/config/command-docs.ts, packages/cli/src/i18n/locales/*/cli.json). Tests first: a registerFork fixture shows a value copied into the fork where the policy says `none`. Accept: `(cd packages/shared && npx vitest run src/config-schema) && npm run check:cli-docs` rc 0
    (ticked) 2026-12-16T03:57:30Z by d778be9d: box judge tick: landed commit:fceb1b9b0a3e commit:99c609a2cefd commit:1a2afd4f0ccd commit:2f204ec45679; 5/5 clause(s) met; accept: 1 command(s) rc 0
- [x] FK5 [writer] The Secrets tab: key, mode, last changed, used-by and a repo/fork switch; set and rotate dispatch through the executor; English keys.
  Depends on: FK4, PLAN-run-animations.md#RA13.
  Owns: private/account/web/src/pages/console/RepoDetail.tsx, private/account/web/src/components/console/secrets/** (new), private/account/web/src/i18n/locales/en/console.json. Tests first: no secret value appears in the DOM, and rotate dispatches `repo secret set`. Accept: `cd private/account/web && npx vitest run src/pages/console/__tests__` rc 0
    (ticked) 2026-12-20T14:28:08Z by d778be9d: landed commit:5e2dd0ea1f; cd private/account/web && npx vitest run src/pages/console/__tests__ rc=0 (26 files, 281 tests)
- [ ] FK6 [writer] `.env` import from CLI stdin and from a dialog on the tab, plus one GEN edit.
  Depends on: FK5.
  Owns: packages/cli/src/commands/repo-secret.ts, private/account/web/src/components/console/secrets/EnvImport.tsx (new), GEN. Tests first: the import parses keys and logs no value. Accept: `(cd packages/cli && npx vitest run src/commands) && (cd private/account/web && npx vitest run src/components/console/secrets)` rc 0
- [ ] FK7 [writer] A "Seal to this machine" opt-in and revoke on the tab.
  Depends on: FK5, PLAN-fu-foundation.md#FD13, PLAN-fu-foundation.md#FDC1.
  Owns: private/account/web/src/components/console/secrets/SealToggle.tsx (new). Tests first: the toggle runs the seal verb, and revoke runs its revoke. Accept: `cd private/account/web && npx vitest run src/components/console/secrets` rc 0
- [ ] FK8 [writer] The 12 other locales for the FK5 to FK7 keys, naturalized per docs/i18n/CONVENTIONS.md.
  Depends on: FK7.
  Owns: private/account/web/src/i18n/locales/*/console.json. Tests first: the completeness gate is red after FK7. Accept: the retired i18n aggregate check rc 0
- [ ] FKV1 [live] Account vm:check over the plan's changes.
  Depends on: FK2, FK3, FK4, FK5, FK6.
  Accept: `npm run vm:check -- --changed` VERIFIED
- [ ] FKL1 [live] Bench: set and rotate a repo secret through the executor; the audit row shows the key and the counter only. No live check id exists for this.
  Depends on: FKV1.
  Accept: the evidence recorded under the box
- [x] LP-bench [live] The bench account Worker serves the branch.
  Depends on: FKV1.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:11:56Z by d778be9d: tick-proven: live-proof lp-e5f4c7b7e804 bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

## Risks

- **Other plans own neighbouring surfaces.** ConfigEditor.tsx and `ui/tabs.tsx` are not edited here; FKC1 carries the requests, and the Concurrency line names the file order for repo-secret.ts, console-events.ts and console.json.
- **Write-only is a display rule.** A member who can open the config still holds the plaintext in their client (F12'); the docs say "not shown after set", never "unreadable".
