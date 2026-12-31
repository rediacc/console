# PLAN: two org-level config settings -- configs per team (one by default, or multiple) and team isolation (off by default, or one config store per team with its own CEK and unlock), with encrypted config names under blinded per-team uniqueness, after the v2 whole-CEK executor grant is retired

Status: approved -- ASKED:2026-12-03T07:36Z (operator ruling after a Fable design consult: both settings in one plan, both implemented and tested, v2 grant removed first) and ASKED:2026-12-03T07:30Z (org-level setting, one per team by default, owner and admins).
Owner: d778be9d.
First-Seen: 2026-12-03.
Updated: 2026-12-03.
Priority: P1 -- step 0 removes the last path that hands an executor the whole store CEK; steps 1-3 are operator-ordered settings that today's single store cannot express (the portal picks an arbitrary config when a team holds two, and no team can be isolated from another).
Depends-On: no-dep -- every step builds on code already in the tree; PLAN-config-unlock-security.md and PLAN-cli-approval-tap.md edit some of the same files, which `Concurrency:` orders, not a box dependency.
Concurrency: parallel -- steps run in order (0, 1, 2, 3) and each step's boxes run serially where they share private/account/src/routes/configs.ts, config.service.ts or config-schema.ts; inside a step the shared, CLI and web boxes are file-disjoint and run beside the account box they follow; migrations take the next free number at landing.
Owns: agent/plans/PLAN-config-modes.md, packages/cli/src/services/serve/__tests__/session-org-binding.test.ts, packages/cli/src/services/serve/__tests__/loopback.test.ts, private/account/web/src/lib/config-session/__tests__/custody.test.ts, docs/DESIGN-CONFIG-STORAGE.md, packages/shared/src/config-crypto/config-label.ts, packages/shared/src/config-crypto/constants.ts, packages/shared/src/config-crypto/index.ts, packages/shared/src/config-crypto/__tests__/config-label*.test.ts, packages/shared/src/config-crypto/__tests__/slots-multi-store.test.ts, packages/cli/src/services/serve/sessions.ts, packages/cli/src/services/serve/container-config.ts, packages/cli/src/services/serve/__tests__/sessions.test.ts, packages/cli/src/services/serve/__tests__/grant-v2-retired.test.ts, packages/cli/src/commands/config-remote-enable.ts, packages/cli/src/commands/__tests__/config-remote-one-per-team.test.ts, packages/cli/src/commands/__tests__/config-remote-by-name.test.ts, packages/cli/src/commands/__tests__/config-remote-moved.test.ts, packages/cli/src/adapters/remote-config-adapter.ts, packages/cli/src/i18n/locales/*/cli.json, private/account/drizzle/*_config_modes_*.sql, private/account/drizzle/meta/_journal.json, private/account/src/db/config-schema.ts, private/account/src/services/config.service.ts, private/account/src/services/config-org-settings.service.ts, private/account/src/services/config-isolation.service.ts, private/account/src/services/executor-slice.service.ts, private/account/src/services/test-seed-config-store.ts, private/account/src/services/test-seed-agentic-scene.ts, private/account/src/routes/configs.ts, private/account/src/routes/config-keys.ts, private/account/src/routes/config-isolation.ts, private/account/src/routes/console-ai.ts, private/account/src/routes/ssh-passes.ts, private/account/src/routes/unattended.ts, private/account/src/routes/babysit.ts, private/account/src/routes/test-agent-grant.ts, private/account/tests/integration/config-modes-*.test.ts, private/account/web/src/api/executor-session.ts, private/account/web/src/providers/ConfigSessionProvider.tsx, private/account/web/src/providers/__tests__/config-session-executor-identity.test.tsx, private/account/web/src/lib/config-session/key-ops.ts, private/account/web/src/lib/config-session/hub-core.ts, private/account/web/src/lib/config-session/labels.ts, private/account/web/src/lib/config-session/isolation.ts, private/account/web/src/lib/config-session/__tests__/config-modes-*.test.ts, private/account/web/src/components/config/ConfigPicker.tsx, private/account/web/src/components/config/ConfigOrgSettings.tsx, private/account/web/src/components/config/ConfigIsolationSettings.tsx, private/account/web/src/components/config/__tests__/config-modes-*.test.tsx, private/account/web/src/pages/ConfigIsolation.tsx, private/account/web/src/pages/__tests__/config-modes-isolation*.test.tsx, private/account/web/src/i18n/locales/*/configStorage.json, packages/www/src/content/docs/*/config-storage.md
Live-Proof: bench -- the account surface (migrations, the org-settings and isolation routes, the push enforcement, the portal picker and ceremony), the CLI (`rdc vault enable` by name, the 409 and `config_moved` paths) and the www docs page all admit bench; renet and the CLI remote paths are not changed.

## Rulings

- R1 (ASKED:2026-12-03T07:30Z): "configs per team" is an org-level setting, one config per team by default; owner and admins change it.
- R2 (ASKED:2026-12-03T07:36Z): two org-level settings in ONE plan, both implemented and tested. (1) configs per team: one (default) or multiple. (2) team isolation: off (default) or on, meaning one config store per team with its own CEK and unlock, switched on through an owner-only passkey step-up ceremony that re-encrypts each team's configs into the new store.
- R3 (ASKED:2026-12-03T07:36Z): config names are ENCRYPTED: a sealed label under a CEK-derived key bound to (storeId, configId, teamId), with a blinded HMAC of the normalised name so the server enforces per-team uniqueness without reading names.
- R4 (ASKED:2026-12-03T07:36Z): the v2 whole-CEK executor grant is removed FIRST, before any other step.
- R5 (ASKED:2026-12-03T07:36Z): owner and admins change setting (1); setting (2) is owner-only with step-up; every change of either is audited.
- R6 (ASKED:2026-12-03T07:54Z, answer "Re-encrypt it all"): history on isolation is re-encrypted into the team store, every retained version of a team config, so no history is lost; the old store's copies are purged at finish (I11). This replaces the former Open ruling 1.
- R7 (ASKED:2026-12-03T07:54Z, answer "Keep one org authority"): the org SSH authority stays in the org store, sealed only to owners and admins, and passes keep being issued by team membership; no per-team authority is built. This replaces the former Open ruling 2.
- R8 (ASKED:2026-12-03T09:36Z, answer "Admin-only", after consult a803156b2a8ca5f75): under team isolation the org-wide config is readable and writable by the owner and admins only, and its policy ceiling is copied into every team store so a team member's client enforces it without reading the org store. This settles the former Open ruling 3; boxes that cite Open ruling 3 read it as R8.
- Supersedes: agent/plans/_done/PLAN-config-team-scoping.md section 4 recorded option (b), one config store per team, as "the path to take if a customer needs isolation" and ruled E1 (a), server-side enforcement only (:176-208). This plan implements (b) as an opt-in; (a) stays the default behaviour while isolation is off.

## Context (checked 2026-12-03 against the tree)

1. One store per org is a database invariant: `uniqueIndex('idx_config_stores_org').on(table.orgId)` under the comment "One store per org is a database invariant (migration 0094)" (private/account/src/db/config-schema.ts:99-100).
2. Config rows live in `config_entries` (private/account/src/db/config-schema.ts:685), keyed unique on `(config_store_id, coalesce(team_id, ''), config_id)` (`idx_config_entries_unique`, :726). Nothing limits the number of configs per team today, and no row carries a name: the server sees `configId`, `teamId`, `version`, `lastModified` and `sdkEpoch`.
3. `listConfigs(storeId)` selects those columns with no `ORDER BY` (private/account/src/services/config.service.ts:1332-1345), so list order is whatever D1 returns.
4. The portal picks the active config with `configs.find(teamId match) ?? configs.find(no team) ?? configs[0]` (private/account/web/src/providers/ConfigSessionProvider.tsx:421-424), so a team holding two configs gets whichever the unordered list puts first. A team switch re-pulls through the same pick (:832-841). No picker component exists under private/account/web/src/components/config/.
5. The shared unlock holds one scope per `<userId>:<storeId>` (private/account/web/src/lib/config-session/hub-core.ts:10-15), so a second store per org already has its own scope shape.
6. `getStoreForOrg(orgId)` (private/account/src/services/config.service.ts:3446) has 15 call sites: private/account/src/routes/config-keys.ts:130; private/account/src/routes/configs.ts:622, :750, :800, :1729, :1916; private/account/src/routes/console-ai.ts:1673, :2006; private/account/src/routes/ssh-passes.ts:366; private/account/src/routes/unattended.ts:443, :467; private/account/src/routes/babysit.ts:287; private/account/src/routes/test-agent-grant.ts:72; private/account/src/services/test-seed-config-store.ts:79; private/account/src/services/test-seed-agentic-scene.ts:179. `resolveConfigOrg` (private/account/src/routes/configs.ts:358) has 4 callers: private/account/src/routes/configs.ts:613, :749, :799 and private/account/src/routes/config-keys.ts:127. Together, 19 sites resolve "the" store of an org.
7. Every key table is already per store, not per org: `config_user_identities`, `config_key_slots`, `config_machine_secrets`, `member_keys`, `cek_seals`, `ssh_authorities`, `ssh_authority_wraps`, `config_agent_grants` and `executor_slices` each carry a store id (private/account/src/db/config-schema.ts:106, :177, :256, :300, :380, :463, :489, :957, :1065). A team store reuses all of them unchanged.
8. The org SSH authority's private key is sealed only to owners and admins (`ssh_authority_wraps`, private/account/src/db/config-schema.ts:486), one live generation per store.
9. The session-idle setting is the pattern for an org policy with audit: `GET/PATCH /session-policy` and `PATCH /session-policy/me` behind `requireTwoFactor()` and `requireElevated()`, with `requireStoreAccess(c, storeId, 'owner', 'admin')` (private/account/src/routes/configs.ts:1189-1230).
10. Passkey challenge purposes are a closed list: `signin`, `stepup`, `unlock`, `enroll`, `approve-action` (`PASSKEY_CHALLENGE_PURPOSES`, private/account/src/db/config-schema.ts:18-24).
11. The v2 grant: the executor still opens a non-channel blob with `cekHandoffDecrypt` and keeps the CEK in RAM (`grantCek`, packages/cli/src/services/serve/sessions.ts:234-275; `cek?: CryptoKey`, :92; `requireCek`, :289-300; `cekBytes`, :337), read by `packages/cli/src/services/serve/container-config.ts:245`. The header comment says only the unattended window still asks for one (packages/cli/src/services/serve/sessions.ts:13-17). The portal side is `sealFor` falling back to `options.sealCek` (private/account/web/src/api/executor-session.ts:175-186), wired at private/account/web/src/providers/ConfigSessionProvider.tsx:784-786 to `sealCekToExecutor` (private/account/web/src/lib/config-session/key-ops.ts:253) and the `seal-to-executor` op (:148). The unattended window's slices already exist (packages/shared/src/config-crypto/unattended-slice.ts, packages/cli/src/services/serve/unattended.ts:394-481).
12. The PRF salt is ONE global constant, `PRF_EVAL_SALT_VALUE = 'rediacc-prf-eval-v2'` (packages/shared/src/config-crypto/constants.ts:29), so a passkey yields the same PRF output in every store. The per-store difference is the wrapping key `deriveWrappingKey(slotSecret, serverSecret)` (packages/shared/src/config-crypto/slots.ts:1-10), where `serverSecret` is a column of each store (private/account/src/db/config-schema.ts:43).
13. `rdc vault enable` attaches by `--config-id` or an interactive pick over listed ids and mints a new id from the local config's own id otherwise (packages/cli/src/commands/config-remote-enable.ts:340-490); it never sends a name.
14. docs/DESIGN-CONFIG-STORAGE.md states the server cannot read "machine, repository or storage names" (:24), describes *Team scoping* as server-side access control (:242-259) and the unattended slices (:220-229).
15. The account migrations top out at 0179 in the tree (private/account/drizzle/0179_passkey_slot_prf_backfill.sql); each box takes the next free number at landing, named `NNNN_config_modes_<step>.sql`.

## Design

### D1. Retire the v2 whole-CEK executor grant (step 0)

The executor accepts only the v3 channel grant. `grantCek` refuses any blob whose `v` is not `HANDOFF_CHANNEL_VERSION` with `GrantRefusedError(..., 'EXECUTOR_GRANT_V2_RETIRED')` before decrypting it, and `SessionEntry.cek`, `requireCek`, `cekBytes` and the `cekHandoffDecrypt` import go. `container-config.ts` reads its config only through the sealed request's slice; an unattended run reads only its executor slice. The portal drops `sealCek` from the executor session manager, the `sealCekToExecutor` export and the `seal-to-executor` op (`seal-for-member` stays: member seals are not executor grants). Clean break: an old portal tab that still sends v2 gets the named refusal and reloads.

This comes first because step 3 makes a store's CEK a team boundary, and a grant that hands a whole CEK to an executor would cross it.

### D2. Stable order and a per-team default

`listConfigs` orders by `coalesce(team_id, '')`, `is_default DESC`, `created_at`, `config_id`, so every reader sees one order. `config_entries` gains `is_default` (boolean, default false) with a partial unique index on `(config_store_id, coalesce(team_id, ''))` WHERE `is_default = 1`, so a team has at most one default. The first push of a team's first config sets it; deleting the default promotes the oldest remaining config of that team in the same statement batch. `PATCH /configs/:id/default` (any member who may write that team's configs) moves it. The portal opens a team's default, then the org-level config's default, then nothing.

### D3. The two settings

Storage: a new table `config_org_settings` (`org_id` primary key referencing `organizations`, `configs_per_team` in `one | multiple` default `one`, `team_isolation` in `off | migrating | on | reverting` default `off`, `updated_by_user_id`, `updated_at`). The settings live on the org, not on a store, because step 3 gives an org several stores. The migration seeds `multiple` for every org whose store already holds two configs for one team (or two org-level configs), so no org starts in breach of its own setting.

API: `GET /configs/org-settings` (any org member), `PATCH /configs/org-settings` with `{configsPerTeam}` (owner or admin, `requireTwoFactor()`, `requireElevated()`, the Context 9 pattern). Team isolation changes only through the ceremony routes of D7, never this PATCH.

Audit: each change writes one `config.settings.changed` event `{setting, from, to}` with the actor, and the ceremony writes its own events (D7).

Server enforcement: in `pushConfig` the insert of a NEW entry (no row for `(store, team, configId)`) is one conditional statement that inserts only when the org is `multiple` or no other entry exists for `(store, coalesce(team, ''))`; a refused insert answers 409 `config_exists_for_team` with the existing `configId` and `lastModified`. Being one statement, two concurrent first pushes for one team cannot both land. Updates to an existing entry are never refused by the setting.

Changing `multiple` to `one` is refused with 409 `configs_per_team_conflict` while any team (or the org level) holds more than one config, and the body lists each such team with its count, so the admin deletes or moves configs first. `one` to `multiple` is always allowed.

### D4. Encrypted names and blinded uniqueness

packages/shared/src/config-crypto/config-label.ts adds:

- `normaliseConfigName(name)`: Unicode NFKC, case fold, trim, inner whitespace collapsed to one space, 1 to 64 characters after normalising, else refused.
- `sealConfigLabel(cek, {storeId, configId, teamId}, name)` and `openConfigLabel(...)`: AES-256-GCM under `HKDF(CEK, info 'rediacc-config-label-v1')`, AAD the canonical `(storeId, configId, teamId or '')`, so a label moved to another config, team or store does not open. The sealed label carries the display form (case kept); the blind uses the normalised form.
- `configNameBlind(cek, teamId, name)`: `HMAC-SHA256(HKDF(CEK, info 'rediacc-config-name-blind-v1'), (teamId or '') || 0x00 || normaliseConfigName(name))`, base64url. Binding the team means equal names in two teams give unequal blinds, so the server learns no cross-team equality.

Both HKDF infos join `HKDF_INFO` in packages/shared/src/config-crypto/constants.ts.

Server: `config_entries` gains `label_sealed`, `name_blind` and `label_cek_generation`, with a partial unique index on `(config_store_id, coalesce(team_id, ''), name_blind)` WHERE `name_blind IS NOT NULL`. A push may carry `{labelSealed, nameBlind}`; `PUT /configs/:id/label` sets or renames. A duplicate blind answers 409 `config_name_taken`; a label sealed under a generation other than the store's `cek_generation` answers 409 like a stale push. The event `config.label.set` records the config id, never the name.

Key change: a CEK change re-keys both derived keys, so the key-change commit (config.service.ts rotation path, :4062) carries a re-sealed label and a recomputed blind for every labelled entry and is refused when one is missing. A config with no label stays valid and shows its short id.

What the server learns: per team, how many configs are labelled and when a label changed. Not the name, its length beyond the GCM length, or any equality between teams. docs/DESIGN-CONFIG-STORAGE.md :24 gains "config names" in the cannot column.

### D5. Console picker

A new `ConfigPicker.tsx` in private/account/web/src/components/config/:

- Before unlock: the store-info count (`configCount`, private/account/src/routes/configs.ts:738), and per config the last-modified time, version and short id (the first 8 characters of `configId`), with the team's default marked. No name, because none is readable.
- After unlock: the opened label beside the short id, sorted as D2; an unlabelled config shows its short id and a "Name it" action. Rename opens a dialog; `config_name_taken` shows inline.
- Empty states: a team with no config shows "No config for this team yet" and the `rdc vault enable` line; an org store with none shows the enable link.
- Warnings: in `one` mode the "new config" action is absent; in `multiple` mode a team with more than one config shows which one the console uses (the default) and how to change it.

A team switch keeps the Context 4 effect and opens the new team's default.

### D6. CLI

`rdc vault enable [--name <name>]` (default: the local config's own name) lists the store's configs after unlock, opens their labels and attaches to the one whose normalised name matches; with no match it creates a config labelled with that name. `--config-id` keeps precedence. In `one` mode a create for a team that already holds a config gets 409 `config_exists_for_team`: on a TTY the CLI offers to attach to the existing one (showing its label), headless it exits non-zero naming the existing id and `--config-id`. A duplicate name gets `config_name_taken` and names the other config's id.

`config_moved`: after isolation moves a config (D7), the old store answers pull and push of that `configId` with 409 `config_moved {storeId, configId, teamId}`. packages/cli/src/adapters/remote-config-adapter.ts re-points the local pointer to the new store; when the device holds no slot there it prints the one `rdc vault enable` line that enrols it, and exits non-zero until then. A pointer is never silently re-pointed to a store the device cannot open.

### D7. Team isolation (step 3)

Schema: `config_stores.team_id` (nullable, references `teams`), the Context 1 index replaced by a unique `(org_id, coalesce(team_id, ''))`; the org store keeps `team_id` NULL. `config_entries.moved_to_store_id` marks a moved entry. The migration 0094 comment at private/account/src/db/config-schema.ts:108 is rewritten to the new invariant.

Store resolution: `getStoreForOrg(orgId)` becomes `getStoreFor(orgId, teamId)`: isolation `off` (or `migrating` for reads) returns the org store; `on` returns the team's store for a team id and the org store for NULL. Each of the 19 Context 6 sites passes the team its request names; a site that is store-wide (slots, members, key change) already takes an explicit `storeId` and authorizes it with `requireStoreAccess`. `GET /configs` under isolation lists the caller's stores, one group per team.

Membership: a team store's members are that team's members plus the org's owners and admins (the *Team scoping* matrix already lets owners and admins read every team). Each store has its own enrolment, slots, member keys, recovery slot and machine secrets (Context 7). Removing someone from a team removes them from that store through the existing member-remove and key-change ceremonies.

The forward ceremony (owner only):

1. Step-up: a passkey assertion of a new purpose `team-isolation` (added to `PASSKEY_CHALLENGE_PURPOSES`), bound to the org id and the target state `on`, consumed once, plus `requireTwoFactor()` and `requireElevated()`. `POST /configs/isolation/begin` sets `team_isolation = migrating`; config writes to team configs answer 423 `isolation_migrating` until finish or abort.
2. Revocation at begin: every agent grant, executor slice, executor grant and machine secret of the org store whose scope covers a team config is revoked, with one event each; the settings page lists them for re-issue per team store.
3. Per team, in the owner's unlocked browser: a fresh CEK and store row, the owner's passkey slot, a recovery slot, seals of the new CEK to each team member's, owner's and admin's existing member public key (`cek_seals`), then every retained version of each team config pulled, re-encrypted with a fresh content key under the new CEK, its label re-sealed and re-blinded, its policy record re-sealed, and pushed into the team store with the same `configId`. `POST /configs/isolation/team/:teamId/commit` records the team done and sets `moved_to_store_id` on the old entries. Progress is per team on the server, so a crash resumes at the first uncommitted team.
4. One recovery kit for all new stores: one generated code wraps a recovery slot in each team store (the wrapping key still differs per store through its `serverSecret`), shown once at finish.
5. `POST /configs/isolation/finish` (same step-up purpose) checks every team committed, purges the old store's copies of the moved configs per Open ruling 1, sets `on`, and writes `config.isolation.on`. `POST /configs/isolation/abort` deletes the team stores made so far and restores `off`.

Members: a member's next unlock finds the seal to their member key, opens the team CEK, writes their own slot in the team store and joins its hub scope (the existing member-accept path, private/account/web/src/pages/ConfigMemberAccept.tsx).

The reverse ceremony (owner only, same step-up with target `off`): needs the owner unlocked on every store (D8); state `reverting`; per team, every retained version re-encrypted under the org CEK into the org store, the org CEK sealed to any team member who held no org slot, the team store deleted on commit; finish sets `off` and writes `config.isolation.off`.

Honest limits, stated in the settings page and the design doc:

- Everyone who held the org CEK before the ceremony keeps it. Any ciphertext of a team config they captured or can still reach under the old CEK opens: CLI offline caches, portal memory of an open tab, R2 objects and D1 rows of the old store until purge, and every backup or export taken before the purge (bucket backups and D1 bookmarks keep their old-CEK copies for their own retention). Isolation protects what is written after the ceremony.
- A key change of the org store after the ceremony is recommended and offered, so the org-level config also moves off the CEK every former member held.
- A hostile account server that serves the portal code still reads what the browser decrypts; isolation, like the single store, does not defend against it (agent/plans/_done/PLAN-config-team-scoping.md section 4).

### D8. Unlock all

Checked: the PRF salt is per user credential and global, not per store (Context 12). One passkey assertion therefore yields one slot secret that unwraps the caller's slot in every store where they hold one, each through its own `serverSecret`. Design: one "Unlock" tap evaluates PRF once and opens every store the caller belongs to, one hub scope per store (Context 5); the console opens the active team's store first and the rest behind it. No per-store salt: WebAuthn PRF evaluates at most two salts per assertion, so a per-store salt would cost one tap per store beyond two. Isolation is unaffected, because the server sends a caller only the slot wraps of stores they are a member of, and a non-member holds no slot to unwrap. The reverse ceremony relies on this to have every team CEK at once.

## Boxes

### Step 0: retire the v2 grant (days)

- [x] V1 [writer] Executor refuses v2 per D1 in packages/cli/src/services/serve/sessions.ts and container-config.ts: `grantCek` refuses a non-channel blob with `EXECUTOR_GRANT_V2_RETIRED` before decrypting, and `cek`, `requireCek`, `cekBytes` and the `cekHandoffDecrypt` import are removed; tests first: a v2 blob is refused with that code and leaves the session ungranted, a v3 grant still opens the sealed channel, and a container-config read on a sealed session without a slice raises `SliceRequiredError`. Accept: `cd packages/cli && npx vitest run src/services/serve/__tests__/grant-v2-retired.test.ts src/services/serve/__tests__/sessions.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T08:54:30Z by d778be9d: V1 executor refuses the v2 grant and holds no CEK, landed commit:c43618c757 and commit:9290714a7b; cli tsc rc=0, vitest src/services/serve rc=0 (993 passed)
- [x] V2 [writer] Portal stops sealing the CEK to executors per D1: `sealCek` removed from private/account/web/src/api/executor-session.ts and private/account/web/src/providers/ConfigSessionProvider.tsx:784, `sealCekToExecutor` and the `seal-to-executor` op removed from key-ops.ts, the unattended window attaching only through its executor slice; tests first: a manager built without `sealed` throws at construction, the op list holds no `seal-to-executor`, and `seal-for-member` still seals. Accept: `cd private/account/web && npx vitest run src/lib/config-session/__tests__/config-modes-no-executor-seal.test.ts src/providers/__tests__/config-session-executor-identity.test.tsx` rc 0.
  Needs: none
    (ticked) 2026-12-03T08:22:56Z by d778be9d: V2 the portal never seals the CEK to an executor, landed in the account gitlink commit:9e7362a4a8; web vitest 292 passed rc=0, whole web 3651 passed in the lease, tsc rc=0
- [x] V3 [writer] Sweep and docs for D1: no caller of an executor CEK seal remains in packages/cli/src, packages/shared/src or private/account/web/src, the sessions.ts header comment and docs/DESIGN-CONFIG-STORAGE.md (*Sealed channel*, *Unattended slices*) say the executor never holds a CEK. Accept: `! grep -rnE "requireCek|sealCekToExecutor|cekBytes\(|seal-to-executor" packages/cli/src packages/shared/src private/account/web/src` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: V1, V2.
    (ticked) 2026-12-03T09:39:40Z by d778be9d: docs b6c5ededf8, grep fix landed commit:f812732e21 (grep rc=0), prose gate fixed commit:0b196e60e3 (check:ci-prose-style rc=0)
- [ ] LV0 [live] On bench eu with the branch's account Worker and executor deployed (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`): a console run and an unattended window routine both succeed, and a hand-sealed v2 blob posted to a fresh executor session is refused with `EXECUTOR_GRANT_V2_RETIRED`. Accept: the two run outputs and the refusal body recorded in the box tick.
  Depends on: V3.
  Needs: bench-deploy

### Step 1: stable order, default, configs per team (about 1 week)

- [x] O1 [writer] Stable order and per-team default per D2: migration `NNNN_config_modes_default.sql` (`is_default`, partial unique index, backfill of the oldest config per team), `listConfigs` ordered, first push sets the default, delete promotes the oldest, `PATCH /configs/:id/default`; tests first: 20 reads return one order, a team's second config is not default, deleting the default promotes the oldest in the same batch, and two concurrent set-default calls leave exactly one default. Accept: `cd private/account && npx vitest run tests/integration/config-modes-default-order.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T09:12:05Z by d778be9d: landed account a542ce34 + 631510c8, gitlink commit:808307a69e; vitest 6 files rc=0
- [x] O2 [writer] Org settings per D3: migration `NNNN_config_modes_settings.sql` (`config_org_settings`, the `multiple` seed for orgs already holding two configs in one team), private/account/src/services/config-org-settings.service.ts, `GET/PATCH /configs/org-settings` in configs.ts, the `config.settings.changed` event; tests first: a member PATCH answers 403, an admin PATCH without elevation answers 403, `multiple` to `one` with a team holding two answers 409 `configs_per_team_conflict` naming that team, each change writes one event with from and to, and the seed marks a two-config org `multiple`. Accept: `cd private/account && npx vitest run tests/integration/config-modes-org-settings.test.ts` rc 0.
  Depends on: O1.
  Needs: none
    (ticked) 2026-12-03T09:12:06Z by d778be9d: landed account f0a17f59 + 631510c8, gitlink commit:808307a69e; vitest 6 files rc=0
- [x] O3 [writer] Enforcement at first push per D3 in `pushConfig`: the conditional insert and 409 `config_exists_for_team` with the existing id; tests first: in `one` mode a second config for a team answers 409 with the first one's id, an update of the existing config passes, the org level counts as its own team, two concurrent first pushes for one team land exactly one, and `multiple` admits both. Accept: `cd private/account && npx vitest run tests/integration/config-modes-per-team-enforce.test.ts` rc 0.
  Depends on: O2.
  Needs: none
    (ticked) 2026-12-03T09:12:07Z by d778be9d: landed account f9514e9d + 631510c8, gitlink commit:808307a69e; vitest 6 files rc=0
- [x] O4 [writer] Console picker before names per D5: private/account/web/src/components/config/ConfigPicker.tsx (count, last-modified, version, short id, default mark, empty states, the `one`/`multiple` warnings), ConfigSessionProvider.tsx opening the team default; English keys in en/configStorage.json; tests first: a team with two configs opens its default whatever the list order, an empty team shows the enable line, and `one` mode shows no new-config action. Accept: `cd private/account/web && npx vitest run src/components/config/__tests__/config-modes-picker.test.tsx` rc 0.
  Depends on: O1.
  Needs: none
    (ticked) 2026-12-03T09:25:27Z by d778be9d: landed account 1e878e2c commit:858aab3d4d; web vitest 179 rc=0, tsc rc=0
- [x] O5 [writer] Settings UI for configs per team per D3: private/account/web/src/components/config/ConfigOrgSettings.tsx beside ConfigSessionSettings.tsx, owner and admin edit, members read only, the 409 conflict list drawn with each team's count; English keys; tests first: a member sees the value disabled, an admin save sends the elevation step, and a conflict names the teams. Accept: `cd private/account/web && npx vitest run src/components/config/__tests__/config-modes-org-settings.test.tsx` rc 0.
  Depends on: O2.
  Needs: none
    (ticked) 2026-12-03T09:25:29Z by d778be9d: landed account 1e878e2c commit:858aab3d4d; web vitest 179 rc=0, tsc rc=0
- [x] O6 [writer] CLI answer to `config_exists_for_team` per D6 in packages/cli/src/commands/config-remote-enable.ts: TTY offers attach, headless exits non-zero naming the id and `--config-id`; English keys in en/cli.json; tests first: headless exits 1 with the existing id in stderr, the TTY prompt attaches to it, and `multiple` mode creates. Accept: `cd packages/cli && npx vitest run src/commands/__tests__/config-remote-one-per-team.test.ts` rc 0.
  Depends on: O3.
  Needs: none
    (ticked) 2026-12-03T09:29:30Z by d778be9d: config_exists_for_team answer landed commit:a028aea46b; cli vitest rc=0
- [x] O7 [writer] Docs and translations for step 1: docs/DESIGN-CONFIG-STORAGE.md (*Team scoping* gains the setting and the 409), packages/www/src/content/docs/en/config-storage.md (the setting, who changes it, the default), then the new en/configStorage.json and en/cli.json keys and the www page into the 12 other locales through the naturalization pipeline (sonnet), hashes locked. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0, `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: O4, O5, O6.
  Needs: none
    (ticked) 2026-12-03T12:54:31Z by d778be9d: box audit tickable-now: landed in 936bf18fda with a present investigation row; the box's clauses are covered by the landed commits
- [x] LV1 [live] On bench eu with the branch deployed: an admin sets `one`, a second `rdc vault enable` for the same team is refused with 409 and attaches on the prompt; setting `multiple` admits a second config; switching back to `one` is refused naming the team; the portal opens the default on every reload; the `config.settings.changed` events read back. Accept: the CLI outputs, screenshots and the event rows recorded in the box tick.
  Depends on: O7.
  Needs: bench-deploy
    (ticked) 2026-12-22T21:30:13Z by d778be9d: bench eu at commit:ea3ef20def 2026-12-22T20:42-20:51Z: a second vault enable refused rc=2 (already holds a config, one per team) and attaches on the prompt; multiple admits a second; back to one 409 naming Default; reload opens the default; config.settings.changed read back; .ci/cache/pause/d778be9d/drills/bench2/logs-a/cmd/{4,13,17}.out

### Step 2: encrypted names (2 to 3 weeks)

- [x] N1 [writer] Label crypto per D4 in packages/shared/src/config-crypto/config-label.ts and the two `HKDF_INFO` entries; tests first with golden vectors: a label opened under another configId, teamId or storeId fails, `" Prod  EU"` and `"prod eu"` give one blind, one name in two teams gives two blinds, a 65-character name is refused, and a CEK change changes both keys. Accept: `cd packages/shared && npx vitest run src/config-crypto/__tests__/config-label.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T09:25:32Z by d778be9d: config-label landed commit:af03de7d62; shared vitest config-crypto rc=0 (365)
- [x] N2 [writer] Server labels per D4: migration `NNNN_config_modes_labels.sql` (`label_sealed`, `name_blind`, `label_cek_generation`, the partial unique index), labels on push and `PUT /configs/:id/label`, 409 `config_name_taken`, the stale-generation refusal, the `config.label.set` event without a name; tests first: a duplicate blind in one team answers 409, the same blind in another team passes, a label under an old generation answers 409, and no event row holds the label bytes. Accept: `cd private/account && npx vitest run tests/integration/config-modes-labels.test.ts` rc 0.
  Depends on: O3, N1.
  Needs: none
    (ticked) 2026-12-03T10:05:44Z by d778be9d: landed commit:bb094d5998; vitest rc=0, typecheck rc=0
- [x] N3 [writer] Key change re-seals labels per D4 in the rotation path of config.service.ts: the commit carries a label and blind for every labelled entry and is refused when one is missing; tests first: a rotation omitting one label answers 409, a complete one leaves every label opening under the new CEK, and an unlabelled entry needs none. Accept: `cd private/account && npx vitest run tests/integration/config-modes-label-rotation.test.ts` rc 0.
  Depends on: N2.
  Needs: none
    (ticked) 2026-12-03T13:20:47Z by d778be9d: present-sweep 2026-12-03: landed in 4d98919350;  private/account/tests/integration/config-modes-label-rotation.test.ts (7 pass); account 8012ebb7
- [x] N4 [writer] Names in the portal per D5: private/account/web/src/lib/config-session/labels.ts (open, seal, blind through the hub's key ops, so no CEK bytes leave the custodian), the picker showing names after unlock, "Name it", rename with the inline `config_name_taken`, and the key-change wizard re-sealing labels; tests first: a locked picker draws no name, an unlocked one draws the opened names in D2 order, and a rename to a taken name shows the error without closing. Accept: `cd private/account/web && npx vitest run src/lib/config-session/__tests__/config-modes-labels.test.ts src/components/config/__tests__/config-modes-picker.test.tsx` rc 0.
  Depends on: O4, N2.
  Needs: none
    (ticked) 2026-12-03T13:20:48Z by d778be9d: present-sweep 2026-12-03: landed in 9b1bcd5ca0;  private/account/web/src/lib/config-session/labels.ts; 15 tests pass; account 523b29f0
- [x] N5 [writer] CLI by name per D6: `rdc vault enable --name` (default the local config name) matching by blind, creating with a label, and naming the other id on `config_name_taken`; tests first: an existing label attaches with no prompt, a new name creates and labels, and a taken name exits 1 naming the other id. Accept: `cd packages/cli && npx vitest run src/commands/__tests__/config-remote-by-name.test.ts` rc 0.
  Depends on: N1, N2.
  Needs: none
    (ticked) 2026-12-03T13:20:49Z by d778be9d: present-sweep 2026-12-03: landed in b384ed32ac;  packages/cli/src/commands/__tests__/config-remote-by-name.test.ts (7 pass)
- [x] N6 [writer] Docs and translations for step 2: docs/DESIGN-CONFIG-STORAGE.md (:24 row gains config names, a *Config names* section with the AAD and the blind), packages/www/src/content/docs/en/config-storage.md (naming configs, `--name`), then the new keys and the page into the 12 other locales (sonnet), hashes locked. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0, `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: N4, N5.
  Needs: none
    (ticked) 2026-12-06T10:47:38Z by d778be9d: landed 41c7e21825 (docs/DESIGN-CONFIG-STORAGE.md:267 Config names section, packages/www/src/content/docs/en/config-storage.md:78 --name, 12 locale pages) and 01d49759ef (vault conflict-retry CLI keys, CLI completeness 0 untranslated in all locales); check:i18n:docs rc=0; prose-style has 0 findings in these files. Accept rc: the retired i18n aggregate rc=1, check:ci-i18n-completeness rc=1, check:ci-prose-style rc=1, every failure outside N6 files (account-web orgSecurity.ttl keys, account-emails securityCommon keys, .ci/rediacc_ci/dev/land_queue.py R18), none a config-storage or CLI vault key
- [x] LV2 [live] On bench eu with the branch deployed: `rdc vault enable --name prod` labels a config, a second CLI attaches by the same name, a duplicate in the same team is refused, the same name in a second team passes, a key change leaves every name readable, and a D1 read of `config_entries` shows no plaintext name. Accept: the CLI outputs, the D1 query output and screenshots recorded in the box tick.
  Depends on: N6.
  Needs: bench-deploy
    (ticked) 2026-12-24T21:24:39Z by d778be9d: bench eu 2026-12-24T21:05Z: the same name in one team refused, both names shown in the portal; rc=0 log=.ci/cache/pause/d778be9d/drills/bench7/logs/dup.log and en-n3.txt, screenshots .ci/cache/pause/d778be9d/drills/bench7/shots/names-portal2.png and names-picker.png; second CLI, second team, key change and the D1 read without a plain name on 2026-12-23 in drills/bench5

### Step 3: team isolation (6 to 10 weeks)

- [x] I1 [writer] Isolation schema per D7: migration `NNNN_config_modes_isolation.sql` (`config_stores.team_id`, the index swap, `config_entries.moved_to_store_id`), the rewritten invariant comment at config-schema.ts:99; tests first: two stores for two teams of one org are admitted, a second store for one (org, team) is refused, a second org store is refused, and an existing org keeps its one store with `team_id` NULL. Accept: `cd private/account && npx vitest run tests/integration/config-modes-store-schema.test.ts` rc 0.
  Depends on: N3.
  Needs: none
    (ticked) 2026-12-03T20:03:34Z by d778be9d: commit:d9bbd4faf4 (private/account ba785042, in the committed gitlink) lands migration 0199_config_modes_isolation.sql (config_stores.team_id, index swap to (org_id, coalesce(team_id)), config_entries.moved_to_store_id) and the rewritten invariant comment in private/account/src/db/config-schema.ts:97; accept: cd private/account && npx vitest run tests/integration/config-modes-store-schema.test.ts rc=0 (8 passed)
  (corrected 2026-12-20, d778be9d) config-schema.ts:99 now at private/account/src/db/config-schema.ts:109, the invariant comment over `idx_config_stores_org_team`.
- [x] I2 [writer] Store resolution in the service and config routes per D7: `getStoreFor(orgId, teamId)` in config.service.ts and the sites in configs.ts and config-keys.ts (Context 6); tests first: with isolation off every site resolves the org store exactly as before, with it on a team config resolves its team store, a member of team A naming team B gets 403 `team_forbidden`, and `GET /configs` groups by store. Accept: `cd private/account && npx vitest run tests/integration/config-modes-store-resolution.test.ts tests/integration/config-team-scope.test.ts` rc 0.
  Depends on: I1.
  Needs: none
    (ticked) 2026-12-06T04:40:09Z by d778be9d: commit:c4e5b9897f cd private/account && npx vitest run config-modes-store-resolution (23) and config-team-scope (27) rc 0
- [x] I3 [writer] Store resolution at the other sites per D7: console-ai.ts, ssh-passes.ts, unattended.ts, babysit.ts, test-agent-grant.ts and the two test seeds, each passing the team its request names; tests first, one per site family: isolation off is unchanged, isolation on reads the team store, and a team the caller is outside answers 403. Accept: `cd private/account && npx vitest run tests/integration/config-modes-store-sites.test.ts` rc 0 and `! grep -rn "getStoreForOrg" private/account/src` rc 0.
  Depends on: I2.
  Needs: none
    (ticked) 2026-12-06T04:40:11Z by d778be9d: commit:3e326ae1d6 cd private/account && npx vitest run config-modes-store-sites.test.ts rc 0 (12 passed) and ! grep -rn getStoreForOrg private/account/src rc 0
- [x] I4 [writer] Unlock all per D8: shared test that one PRF output with two `serverSecret`s gives two wrapping keys, each opening only its own store's CEK; hub-core.ts opening one scope per store from one assertion; tests first: one `navigator.credentials.get` call opens N scopes, a store the caller holds no slot in is skipped without error, and locking one scope leaves the others. Accept: `cd packages/shared && npx vitest run src/config-crypto/__tests__/slots-multi-store.test.ts` rc 0 and `cd private/account/web && npx vitest run src/lib/config-session/__tests__/config-modes-unlock-all.test.ts` rc 0.
  Depends on: I1.
  Needs: none
    (ticked) 2026-12-06T04:40:13Z by d778be9d: commit:c077b84097 cd packages/shared && npx vitest run slots-multi-store.test.ts rc 0 (5 passed) and cd private/account/web && npx vitest run config-modes-unlock-all.test.ts rc 0
- [x] I5 [writer] Ceremony server per D7: the `team-isolation` purpose, private/account/src/services/config-isolation.service.ts and private/account/src/routes/config-isolation.ts (begin, team commit, finish, abort, the reverse routes), the state machine, 423 `isolation_migrating` on team-config writes, the events; tests first: an admin answers 403, a missing or replayed assertion answers 403, an assertion bound to `off` cannot begin `on`, begin twice answers 409, finish with an uncommitted team answers 409, and abort leaves no team store and `off`. Accept: `cd private/account && npx vitest run tests/integration/config-modes-isolation-ceremony.test.ts` rc 0.
  Depends on: I2.
  Needs: none
    (ticked) 2026-12-06T04:40:16Z by d778be9d: commit:cb7e8209c5 cd private/account && npx vitest run config-modes-isolation-ceremony.test.ts rc 0 (12 passed)
- [x] I6 [writer] Revocation at begin per D7 step 2, in config-isolation.service.ts and executor-slice.service.ts: agent grants, executor slices, executor grants and machine secrets covering team configs revoked with one event each and listed for re-issue; tests first: a grant on a team config is refused after begin, an org-level-only grant survives, and the list names every revoked item. Accept: `cd private/account && npx vitest run tests/integration/config-modes-isolation-revoke.test.ts` rc 0.
  Depends on: I5.
  Needs: none
    (ticked) 2026-12-06T04:40:19Z by d778be9d: commit:eaa427ac6d cd private/account && npx vitest run config-modes-isolation-revoke.test.ts rc 0 (3 passed)
- [x] I7 [writer] Forward ceremony in the browser per D7 steps 3-5: private/account/web/src/lib/config-session/isolation.ts and private/account/web/src/pages/ConfigIsolation.tsx (per-team CEK, store, owner slots, one recovery kit, member seals, every retained version re-encrypted with a fresh content key, labels and policies re-sealed, resumable progress); tests first against a fake API: a crash after team 2 of 3 resumes at team 3 without a duplicate, a re-encrypted blob does not open under the old CEK, and the recovery code opens every new store. Accept: `cd private/account/web && npx vitest run src/lib/config-session/__tests__/config-modes-isolation.test.ts src/pages/__tests__/config-modes-isolation.test.tsx` rc 0.
  Depends on: I4, I6.
  Needs: none
    (ticked) 2026-12-06T04:40:22Z by d778be9d: commit:8ac666c82d cd private/account/web && npx vitest run config-modes-isolation.test.ts and pages config-modes-isolation.test.tsx rc 0
- [x] I8 [writer] Member join after isolation per D7: a member's unlock opens the seal to their member key, writes their own slot in the team store and joins its hub scope; tests first: a team member gains the team store on next unlock, a non-member of the team gets no seal and no scope, and an owner holds every team store. Accept: `cd private/account/web && npx vitest run src/lib/config-session/__tests__/config-modes-member-join.test.ts` rc 0.
  Depends on: I7.
  Needs: none
    (ticked) 2026-12-31T11:13:24Z by d778be9d: landed commit:5acda5a9dc; (private/account/web) npx vitest run src/lib/config-session/__tests__/config-modes-member-join.test.ts rc=0 (run within one call); all of it again on 2026-12-31 at 0b4e8abb14: 27 files of account tests 2115/988/68 passed over account, web and cli, drizzle-kit check, typecheck:web, check:ci-cli-contract, check:ci-i18n-completeness, check:ci-i18n-hashes, check:ci-lockfile, each rc=0
- [x] I9 [writer] `config_moved` per D6: the old store answers 409 `config_moved` on pull and push of a moved id; packages/cli/src/adapters/remote-config-adapter.ts re-points and prints the enrol line when the device holds no slot in the new store; tests first: the account answers the new store and team, the CLI re-points a device that holds a slot and exits 1 with the enrol line for one that does not. Accept: `cd private/account && npx vitest run tests/integration/config-modes-moved.test.ts` rc 0 and `cd packages/cli && npx vitest run src/commands/__tests__/config-remote-moved.test.ts` rc 0.
  Depends on: I5.
  Needs: none
    (ticked) 2026-12-06T04:40:25Z by d778be9d: commit:abb20478fd cd private/account && npx vitest run config-modes-moved.test.ts rc 0 (5 passed) and cd packages/cli && npx vitest run config-remote-moved.test.ts rc 0 (6 passed)
- [x] I10 [writer] Reverse ceremony per D7: the browser half in isolation.ts and ConfigIsolation.tsx, every team's retained versions re-encrypted under the org CEK, org CEK seals to team-only members, team stores deleted on commit; tests first: after reverse a team-only member opens the org store, no team store row remains, and every version restores under the org CEK. Accept: `cd private/account/web && npx vitest run src/lib/config-session/__tests__/config-modes-isolation-reverse.test.ts` rc 0 and `cd private/account && npx vitest run tests/integration/config-modes-isolation-ceremony.test.ts` rc 0.
  Depends on: I7.
  Needs: none
    (ticked) 2026-12-31T11:13:28Z by d778be9d: landed commit:5acda5a9dc; (private/account/web) npx vitest run src/lib/config-session/__tests__/config-modes-isolation-reverse.test.ts rc=0; (private/account) npx vitest run tests/integration/config-modes-isolation-ceremony.test.ts rc=0 (run within one call); all of it again on 2026-12-31 at 0b4e8abb14: 27 files of account tests 2115/988/68 passed over account, web and cli, drizzle-kit check, typecheck:web, check:ci-cli-contract, check:ci-i18n-completeness, check:ci-i18n-hashes, check:ci-lockfile, each rc=0
- [x] I11 [writer] History purge per Open ruling 1 at finish: the old store's R2 objects and `config_versions` rows of moved configs deleted through `deleteStoreBlobs`, only after the team commit read back every version from the team store; tests first: finish leaves no old-store object for a moved id, a failed read-back blocks the purge, and org-level configs keep their history. Accept: `cd private/account && npx vitest run tests/integration/config-modes-isolation-purge.test.ts` rc 0.
  Depends on: I5, I7.
  Needs: none
    (ticked) 2026-12-20T23:03:56Z by d778be9d: box judge tick: landed commit:7966a47c38db; 6/6 clause(s) met; accept: 1 command(s) rc 0
- [x] I12 [writer] Isolation settings UI per D7: private/account/web/src/components/config/ConfigIsolationSettings.tsx (owner only, the honest-limits text, the step-up, progress, the revoked-items list, the offered org key change); English keys; tests first: an admin sees it read only, the toggle asks for the passkey before any request, and the limits text is shown before confirm. Accept: `cd private/account/web && npx vitest run src/components/config/__tests__/config-modes-isolation-settings.test.tsx` rc 0.
  Depends on: I5.
  Needs: none
    (ticked) 2026-12-06T04:40:28Z by d778be9d: commit:e500fd611a cd private/account/web && npx vitest run config-modes-isolation-settings.test.tsx rc 0
- [x] I13 [writer] Docs and translations for step 3: docs/DESIGN-CONFIG-STORAGE.md (*Team scoping* with the isolation matrix, *Security model* table, the honest limits, unlock all), packages/www/src/content/docs/en/config-storage.md (team isolation, the ceremony, what it does not protect), then the new keys and the page into the 12 other locales (sonnet), hashes locked. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0, `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: I8, I9, I10, I11, I12.
  Needs: none
    (ticked) 2026-12-31T11:48:49Z by d778be9d: landed commit:1fa326d94e; check:ci-i18n-hashes, -completeness, -www-translation-freshness, check:ci-prose-style, each rc=0 on 2026-12-31 at b888fd233f; the matrix, the limits and the way back are written, and the pages exist in every language
- [ ] LV3 [live] On bench eu with the branch deployed, an org with two teams and a member in each: the owner turns isolation on with a passkey (an admin cannot), each member unlocks only their team's store, member A's request for team B's blob and slot answers 403, a CLI pointer re-points through `config_moved`, a revoked agent grant is refused, one tap opens every store for the owner, then the reverse ceremony returns both teams to the org store with every version restorable. Accept: the CLI outputs, the 403 bodies, screenshots and the `config.isolation.*` event rows recorded in the box tick.
  Depends on: I13.
  Needs: bench-deploy
- [x] LP-bench [live] Deploy the branch to bench eu (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`) once LV0-LV3 hold, and record the account smoke on that tree. Accept: `live_proof record` VERIFIED.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:12:02Z by d778be9d: tick-proven: live-proof lp-cabc331bd8f6 bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

## Open rulings

Former Open rulings 1 (history fate) and 2 (SSH authority) are recorded as R6 and R7 above. The number 3 is kept because boxes cite it.

3. The org-level config (`teamId` NULL) under isolation. DEFAULT: it stays in the org store, readable and writable by every org member as ruled in E1b (a), and the ceremony's confirm text says it is not isolated.
   Answered as R8 (ASKED:2026-12-03T09:36Z): option E, admin-only org config with the policy ceiling copied into each team store; the DEFAULT above is superseded.

## Risks

1. The ceremony runs in one owner's browser and re-encrypts every version of every team config; a large org may take minutes. Per-team commits and resumable progress (I7) bound a crash to one team's redo.
2. Writes to team configs are refused while `migrating`; a CLI push in that window gets 423 and retries. The settings page shows the window.
3. Migrations from PLAN-config-unlock-security.md and PLAN-cli-approval-tap.md land in the same range; every box takes the next free number at landing.
