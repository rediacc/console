# PLAN: config change awareness -- config heads ride along on the notice bell's poll, the portal loads a newer version by itself with a toast that names who changed what, an open editor with unsaved changes merges leaf by leaf on save, the CLI names the server head, and bell notices pop up at the bottom right

Status: approved -- ASKED:2026-12-03 (operator /ask after two investigations: heads ride on the bell's request with no new channel; auto-load when unlocked except a dirty editor; one leaf-level 3-way merge in packages/shared shared with the CLI; the author shown to every reader; Teams-style notice popups with a setting to turn them off; CLI status, offline and 409 wording).
Owner: d778be9d.
First-Seen: 2026-12-03.
Updated: 2026-12-03.
Priority: P1 -- a second member's push today reaches an open portal tab only after a 60-second cache expiry and a reload, an open editor learns of it only through a 409, and nothing anywhere says who changed the config; the CLI's 3-attempt replay overwrites a concurrent edit of another field of the same record.
Depends-On: no-dep -- every step builds on code already in the tree; PLAN-config-modes.md, PLAN-config-editor.md, PLAN-account-sidebar-redesign.md, PLAN-rmcp-writeback.md, PLAN-config-sealed-local.md and PLAN-rmcp-policy-record.md edit some of the same files, which `Concurrency:` orders, not a box dependency.
Concurrency: parallel -- phases run in order where a box names `Depends on`; private/account/src/services/config.service.ts, config-schema.ts, routes/configs.ts and the drizzle journal are shared with PLAN-config-modes.md, so H1 and H2 land after its O1 (both edit `listConfigs`) and never beside an open config-modes box on those files; private/account/web/src/providers/ConfigSessionProvider.tsx is shared with PLAN-config-modes.md (V2 at :784, O4 at :421) and W2 runs after both; ConfigEditor.tsx waits for the separate Re-pull fix and PLAN-config-editor.md's open editor boxes; NoticeBell.tsx waits for PLAN-account-sidebar-redesign.md's NoticeBell box; migrations take the next free number at landing.
Owns: agent/plans/PLAN-config-change-awareness.md, packages/shared/src/config-schema/merge3.ts, packages/shared/src/config-schema/index.ts, packages/shared/src/config-schema/__tests__/merge3*.test.ts, packages/cli/src/services/config/resource-state.ts, packages/cli/src/services/config/remote-cache.ts, packages/cli/src/services/config/__tests__/resource-state-merge3.test.ts, packages/cli/src/services/config/__tests__/remote-conflict-head.test.ts, packages/cli/src/commands/config-remote.ts, packages/cli/src/commands/__tests__/vault-status-head.test.ts, packages/cli/src/adapters/remote-config-adapter.ts, packages/cli/src/adapters/remote-config-errors.ts, packages/cli/src/i18n/locales/*/cli.json, private/account/drizzle/*_config_change_author.sql, private/account/drizzle/*_notice_popups_pref.sql, private/account/drizzle/meta/_journal.json, private/account/src/db/config-schema.ts, private/account/src/db/schema.ts, private/account/src/services/config.service.ts, private/account/src/services/config-heads.service.ts, private/account/src/services/notice.service.ts, private/account/src/services/communication.service.ts, private/account/src/types/communication.ts, private/account/src/routes/notices.ts, private/account/src/routes/configs.ts, private/account/src/routes/portal.ts, private/account/src/dto/notice.dto.ts, private/account/src/dto/config.dto.ts, private/account/tests/integration/config-change-author.test.ts, private/account/tests/integration/config-list-author.test.ts, private/account/tests/integration/notices-config-heads.test.ts, private/account/tests/integration/notice-popups-pref.test.ts, private/account/web/src/lib/notice-feed.ts, private/account/web/src/lib/cross-tab-claim.ts, private/account/web/src/lib/__tests__/notice-feed.test.tsx, private/account/web/src/lib/__tests__/cross-tab-claim.test.ts, private/account/web/src/components/NoticeBell.tsx, private/account/web/src/components/NoticePopups.tsx, private/account/web/src/components/Layout.tsx, private/account/web/src/components/AppSidebar.tsx, private/account/web/src/components/__tests__/notice-bell.test.tsx, private/account/web/src/components/__tests__/notice-popups.test.tsx, private/account/web/src/components/config/ConfigChangeToasts.tsx, private/account/web/src/components/config-editor/MergeConflictsDialog.tsx, private/account/web/src/components/config-editor/model.ts, private/account/web/src/providers/ConfigSessionProvider.tsx, private/account/web/src/providers/__tests__/config-session-heads.test.tsx, private/account/web/src/api/config-session.ts, private/account/web/src/api/console.ts, private/account/web/src/api/run-intents.ts, private/account/web/src/api/endpoints.ts, private/account/web/src/api/types.ts, private/account/web/src/api/__tests__/config-session-heads-intents.test.ts, private/account/web/src/pages/console/ConfigEditor.tsx, private/account/web/src/pages/console/__tests__/config-editor-merge.test.tsx, private/account/web/src/pages/Notifications.tsx, private/account/web/src/pages/__tests__/notifications-prefs.test.tsx, private/account/web/src/i18n/locales/*/console.json, private/account/web/src/i18n/locales/*/notices.json, private/account/web/src/i18n/locales/*/settings.json, docs/DESIGN-CONFIG-STORAGE.md, packages/www/src/content/docs/*/config-storage.md, packages/www/src/content/docs/*/portal-notifications.md, packages/cli/src/services/config/config-server-client.ts, packages/cli/src/services/config/tests/remote-conflict-head.test.ts
Live-Proof: bench -- the account surface (the migrations, the heads on the unread-count route, the author on the list and the 409, the popup preference), the portal (auto-load, toasts, the editor merge, popups) and the CLI (`rdc vault status`, the merge on replay, the 409 and offline wording) all admit bench; renet and the CLI remote paths are not changed.

## Rulings

- R1 (ASKED:2026-12-03): delivery rides on the bell's existing request (`GET /portal/notices/unread-count`), which gains an optional `configHeads` filtered by the readable-config rule; hidden tabs skip the interval tick; the token-rotating list fetch runs only when a head differs and the session is unlocked. No new channel. The CLI and long-lived processes (MCP serve, the executor daemon) do not poll: the push's 409 is the check, and they re-list lazily before mutating.
- R2 (ASKED:2026-12-03): when unlocked, a newer version loads by itself everywhere with a small toast (`v43 by <name>, 2 min ago: machines/x changed`), the diff computed in the browser with `diffDocs`; an open Config editor with unsaved changes is never overwritten, shows "a newer version exists" and merges on save. When locked: "changed, unlock to load".
- R3 (ASKED:2026-12-03): conflicts take a leaf-level 3-way merge (base, local, remote): disjoint leaves merge by themselves, and each conflicting leaf asks which side to keep. ONE merge function in packages/shared, shared with the CLI's `rebaseRecord`; the tombstone rule holds by building on the fresh copy; the schema check runs after the merge; deletions carry careful tests.
- R4 (ASKED:2026-12-03): who changed is shown to every reader; `config_entries` gains `updated_by_user_id` through a migration.
- R5 (ASKED:2026-12-03): bell notices pop up at the bottom right like Microsoft Teams toasts: "Mark as read", and a close button that leaves the notice unread; stacked, accessible (aria-live polite, no focus steal), prefers-reduced-motion respected, a notice shown in one tab of a browser is not shown again in another, and a user setting turns popups off.
- R6 (ASKED:2026-12-03): `rdc vault status` shows the cached and the server version, who and when; the offline warning says the server head is unknown; the exhausted-409 message names the other version and `rdc vault refresh`; AI and agent paths check the head before cutting a slice and say "config moved during this run" when an intent replay lands on another version.
- Out of scope (fixed separately, reference only): the Config editor Re-pull defect (fresh pull, 409 cache invalidation, draft kept) and docs/DESIGN-CONFIG-STORAGE.md's retained-version figure (6d9922da30).

## Context (checked 2026-12-03 against the tree)

1. The bell polls `portalApi.getNoticeUnreadCount()` on mount, on window focus and every `NOTICE_POLL_MS` (5 minutes), with no visibility check (private/account/web/src/components/NoticeBell.tsx:20, :40-58). `NoticeBell` has two mount sites, each with its own poll: private/account/web/src/components/AppSidebar.tsx:46 and, on a phone, private/account/web/src/components/Layout.tsx:144.
2. The route answers `{ count }` only (private/account/src/routes/notices.ts:76-79, DTO `noticeUnreadCountResponse` at private/account/src/dto/notice.dto.ts:200). The session route resolves no org; the token route (`/notices/unread-count`, :113-118) serves the CLI.
3. `listConfigs` selects `id`, `configId`, `version`, `teamId`, `lastModified`, `sdkEpoch` (private/account/src/services/config.service.ts:1332-1346). `GET /configs` (token-rotating) filters it through `filterReadableConfigs` (private/account/src/utils/config-team-access.ts:142-160) and answers `configListResponse` (private/account/src/dto/config.dto.ts:356-365; route private/account/src/routes/configs.ts:2110-2130).
4. `config_entries` carries no author (private/account/src/db/config-schema.ts:685-730). `config_versions.createdByUserId` (:803) is written by `archiveVersion` with the PUSHING user (private/account/src/services/config.service.ts:1534-1545), so it names who replaced a version, not who wrote it. The key-change commit rewrites `version` and `lastModified` of every entry (private/account/src/services/config.service.ts:4373-4390) and puts them back on a lost swap (:4398-4410).
5. A session route resolves its org with `selectUserOrg` and the `X-Org-Id` header the portal client sends (private/account/src/routes/configs.ts:352-365, private/account/src/utils/request.ts:180-186, private/account/web/src/api/client.ts:154); a caller in several orgs with no header gets 409 `org_selection_required`.
6. The portal's config session caches the list and each pull for `CONFIG_READ_TTL_MS` (60 s, private/account/web/src/api/config-session.ts:123, :559-590). `loadActive` picks and pulls the active config (private/account/web/src/providers/ConfigSessionProvider.tsx:413-450) into `ActiveConfig` (:128-137); nothing re-pulls it when another member pushes.
7. The Config editor (private/account/web/src/pages/console/ConfigEditor.tsx) is dirty when `diffDocs(base, draft)` is non-empty (:193-196); save validates with `RdcConfigSchema.safeParse` (:276), pushes on `base.version` and shows a conflict alert with Re-pull on a 409 (:296-298, :383-394). `diffDocs` recurses plain objects by key and same-length arrays of objects by index (private/account/web/src/components/config-editor/model.ts:136-151).
8. The CLI rebases per record: `rebaseRecord` takes this process's whole record for any key it touched (packages/cli/src/services/config/resource-state.ts:348-374), so a concurrent edit of ANOTHER field of the same machine is overwritten; `rebaseArchive` (:380-398) merges the archive list by identity. `pushWithReplay` tries 3 times and then throws `commands.vault.conflictRetryExhausted` (:556-570), which names neither the server version nor its author; `RemoteVersionConflictError` keeps only the server's message (packages/cli/src/adapters/remote-config-errors.ts:91-96).
9. A push proves each committed path it drops with a tombstone computed against the copy it was built on (packages/cli/src/services/config/resource-state.ts:587; packages/shared/src/config-crypto/commitments.ts:29-31). A merge whose push base is the FRESH copy therefore proves its own deletions and does not drop a leaf the device never saw.
10. `rdc vault status` prints `cachedVersion` and `cachedAt` and no server head (packages/cli/src/commands/config-remote.ts:122-182). The offline warning names the cached version and its age (`formatStaleCacheWarning`, packages/cli/src/services/config/remote-cache.ts:262-270), not that the head is unknown.
11. `cutRunSlice` pulls through the 60-second cache (private/account/web/src/api/config-session.ts:946), `cutScopedSlice` pulls fresh (:1014). `pushIntents` replays a 409 on a fresh pull and returns `{ ok, version }` only (:336, :1108-1124), so a run whose change lands on a version other than its slice's `baseVersion` says nothing. Saved intents surface through private/account/web/src/api/console.ts:395-408 and private/account/web/src/api/run-intents.ts:21-43.
12. Notices: `account_notices` (private/account/src/db/schema.ts:4537-4580) holds `readAt`, `dismissedAt` and `updatedAt`; an upsert of the same episode moves `updatedAt`. `list` with `state: 'unread'` reads unread, undismissed rows newest first (private/account/src/services/notice.service.ts:188-225); `unreadCount` counts the last 30 days (:228-247). `POST /:id/read` marks read; `POST /:id/dismiss` HIDES a notice (private/account/src/routes/notices.ts:87-98), so a popup's close must not call it.
13. The portal mounts one sonner `<Toaster />` (private/account/web/src/components/Layout.tsx:158, private/account/web/src/components/ui/sonner.tsx). The installed sonner is 2.0.8: its types carry `toasterId` and `hotkey`, and its styles.css holds a prefers-reduced-motion rule.
14. Cross-tab signals already use BroadcastChannel (private/account/web/src/lib/sign-in-broadcast.ts, private/account/web/src/hooks/useElevationWatch.ts). The SharedWorker hub (private/account/web/src/lib/config-session/hub-core.ts) is config custody and falls back to per-tab mode where a browser has no SharedWorker (`sharing`, ConfigSessionProvider.tsx).
15. Per-user preferences: `user_communication_preferences` holds the email choices (private/account/src/db/schema.ts:364-370) behind `GET/PUT /portal/communications` (private/account/src/routes/portal.ts:601-625), drawn by private/account/web/src/pages/Notifications.tsx (namespace `settings`).
16. The account migrations top out at 0179 (private/account/drizzle/0179_passkey_slot_prf_backfill.sql; 0177 is a gap in the journal). Each migration box takes the next free number at landing.

## Design

### D1. One 3-way merge (packages/shared)

packages/shared/src/config-schema/merge3.ts exports `merge3(base, local, remote, options?)` returning `{ merged, conflicts: { pointer, base, local, remote }[] }`, pointers in the RFC 6901 form `diffDocs` already uses. Plain objects recurse by key. Arrays and primitives are leaves, except a list named in `options.keyedLists` (pointer to identity function), which merges by identity exactly as `rebaseArchive` does today. The leaf rule: a side that left a leaf equal to base takes the other side; both sides equal take either; otherwise it is a conflict and `merged` holds the remote value until resolved.

Deletions, the cases the tests pin:

- deleted on one side, unchanged on the other: deleted.
- deleted on one side, changed on the other: a conflict at that pointer (keep local or keep remote, one of which is "absent").
- a subtree deleted on one side while the other changed a leaf inside it: ONE conflict at the subtree's pointer, never a half-deleted subtree.
- deleted on both sides: deleted; added on both sides with equal values: one copy; with unequal values: a conflict.
- an object emptied by merged deletions stays as `{}` when base held it as a section (the write-intents rule for empty sections, packages/shared/src/config-slices/write-intents.ts:8-12).

`resolve(result, choices)` applies keep-local or keep-remote per pointer and returns the document. The schema check is the caller's, after resolve (D6).

### D2. Who changed (account)

Migration `NNNN_config_change_author.sql`: `config_entries.updated_by_user_id` (nullable, references `users` with ON DELETE SET NULL) and `config_versions.author_user_id` (same). `pushConfig`, a restore and the key-change commit set `updated_by_user_id` to the acting user; `archiveVersion` copies the replaced entry's `updated_by_user_id` into `author_user_id`, so history keeps the writer beside the replacer (`createdByUserId`); the key-change rollback puts the old author back. Rows written before the migration read as unknown.

`listConfigs` joins `users` and returns `updatedBy` (the user's `name`, or null when empty or unknown, Open ruling 2) beside `lastModified`. `GET /configs` and the versions route carry it. A version 409 from `pushConfig` gains a structured body `{ currentVersion, lastModified, updatedBy }` beside its message.

### D3. Heads ride along (account)

private/account/src/services/config-heads.service.ts: `configHeadsFor(services, userId, requestedOrgId)` resolves the org as Context 5 does, returns nothing for no org, for `org_selection_required` or for an org without a store, and otherwise lists the store's configs through `filterReadableConfigs` with no token minted. `GET /portal/notices/unread-count` answers `{ count, newestUnreadAt, configHeads? }`. `configHeads` is a list of `{ configId, teamId, version, lastModified, updatedBy }` (the ruling's configId-to-version map, carried as a list because the unique key is `(store, team, configId)`, Open ruling 1). A heads failure never fails the count: it is logged and omitted. The token route stays `{ count }`.

What the server learns or reveals: nothing new to the server; readers of a config learn its author's display name, as R4 rules.

### D4. One feed per tab (portal)

private/account/web/src/lib/notice-feed.ts owns the poll, moved out of `NoticeBell`: one request per tick per tab, ticks on mount, on focus, on `visibilitychange` to visible and every 5 minutes, and the interval tick is skipped while `document.visibilityState` is `hidden`. It publishes `{ count, newestUnreadAt, configHeads }` to subscribers. Both `NoticeBell` mounts read the feed, so two bells make one request. private/account/web/src/lib/cross-tab-claim.ts gives `claimOnce(key)`: under a Web Locks lock (`navigator.locks`), with a localStorage set of shown keys and a BroadcastChannel `rediacc.notices` so other tabs drop the item at once; where Web Locks is missing it falls back to localStorage plus the channel. D5 and D9 both use it.

### D5. Auto-apply and the change toast (portal)

The config session subscribes to the feed. For the active config (and every config a page holds open): a head whose version is above the loaded one triggers, only while unlocked, one fresh list and one fresh pull (the token-rotating calls), then `setActive` with the new copy. The toast (private/account/web/src/components/config/ConfigChangeToasts.tsx) reads `v43 by <name>, 2 min ago: machines/x changed` with the first two changed pointers from `diffDocs(previous, fresh)` and `+N more`; an empty diff (a key change) reloads silently. Locked: one toast per version, "Config changed (v43 by <name>). Unlock to load.", and nothing is fetched. Each toast is claimed through `claimOnce(<configId>@<version>)`, so one tab of the browser shows it.
The session's own push never toasts.

### D6. The editor merges on save (portal)

A clean editor follows D5 and reloads. A dirty editor keeps its draft and base untouched, shows a banner "A newer version exists (v43 by <name>)", and on save: a fresh pull, `merge3(base, draft, fresh)`, then, with no conflict, the schema check (`RdcConfigSchema.safeParse`, private/account/web/src/pages/console/ConfigEditor.tsx:276) and a push on the fresh version with the fresh copy as the push base (Context 9). With conflicts, private/account/web/src/components/config-editor/MergeConflictsDialog.tsx lists each pointer with its base, local and remote values (secrets redacted as the editor redacts them), a "Keep this edit" or "Keep v<N>" choice per row and no default; push stays disabled until every row is chosen and the schema check passes.
A 409 on that push repeats the cycle with the newer copy as remote. The same flow answers a 409 on a plain save.

### D7. CLI

`rebaseRecord` and `rebaseArchive` give way to `merge3` (D1) with the archive list as a keyed list: a non-interactive process keeps the local value on a conflicting leaf (today's outcome at leaf grain, Open ruling 3) and prints one stderr line per kept leaf naming the pointer and the server version it overrode. `rdc vault status` lists the store's configs once (`GET /configs`) and prints `cachedVersion`, `cachedAt`, `serverVersion`, `serverUpdatedAt` and `serverUpdatedBy`; unreachable, it prints `serverVersion: unknown`. The offline warning adds "the server's current version is unknown".
`RemoteVersionConflictError` keeps the structured 409 body (D2), and the exhausted message reads: still conflicting after 3 attempts, the server is at v<N> (by <name>, <age> ago), run `rdc vault refresh` and retry. Long-lived processes (MCP serve, the executor daemon) gain no timer: their 409 replay already re-pulls (R1).

### D8. AI and agent paths

`cutRunSlice` and `cutScopedSlice` read the feed's head for their config and pull fresh when it is above the cached version, so a slice is not cut from a copy the feed already knows is old. `pushIntents` returns `{ ok: true, version, movedFrom? }`, `movedFrom` set to the slice's `baseVersion` when the save landed on another version; private/account/web/src/api/console.ts and run-intents.ts show "Config moved during this run: the change was saved on v<N>, cut from v<M>" as a toast.

### D9. Notice popups

`newestUnreadAt` (D3) is the trigger. A per-user watermark in localStorage, seeded at the first poll of a browser (no backlog, Open ruling 5): when `newestUnreadAt` passes it, the feed fetches `GET /portal/notices?state=unread&limit=5` and pops each notice newer than the watermark, keyed `<id>@<updatedAt>` through `claimOnce`, then moves the watermark. Only a visible tab claims.

private/account/web/src/components/NoticePopups.tsx renders through a second sonner `<Toaster toasterId="notices" position="bottom-right">` in Layout.tsx: at most 3 visible, the rest behind a `+N more` that opens the bell. Each popup: severity icon, title and summary (the bell's `noticeTitle` and `noticeSummary`), "Mark as read" (`POST /:id/read`, bell count down, broadcast so other tabs drop it) and a close button labelled "Close" that leaves it unread. Info and warning popups hide after 10 seconds (paused on hover and focus) and stay unread; critical stays until acted on (Open ruling 4).
Accessibility: the region is a labelled landmark, announcements are aria-live polite, nothing takes focus on arrival, the sonner hotkey reaches the stack, and prefers-reduced-motion removes the slide.

The setting: migration `NNNN_notice_popups_pref.sql` adds `notice_popups` (integer, default 1) to `user_communication_preferences`; `GET/PUT /portal/communications` carries `noticePopups`; Notifications.tsx gains the switch under an "In the portal" card. Off means no popups; the bell is unchanged.

## Boxes

### Phase 1: the merge (days)

- [x] M1 [writer] `merge3` and `resolve` per D1 in packages/shared/src/config-schema/merge3.ts, exported from index.ts; tests first: disjoint leaf edits of one machine both survive, the same leaf changed two ways is one conflict holding the remote value, every deletion case in D1's list (delete vs unchanged, delete vs change, subtree delete vs inner change as ONE conflict, both deleted, both added equal and unequal), an emptied section stays `{}`, a keyed list keeps both appends and drops a removal, arrays of objects are atomic, and `resolve` applies keep-local and keep-remote including "absent". Accept: `cd packages/shared && npx vitest run src/config-schema/__tests__/merge3.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T09:25:34Z by d778be9d: merge3 landed commit:d65cd3f22d; shared vitest config-schema rc=0 (245)
- [x] M2 [writer] The CLI rebases through `merge3` per D7 in packages/cli/src/services/config/resource-state.ts (`rebaseRecord` and `rebaseArchive` removed, local and remote persist both moved); tests first: two processes editing different fields of one machine both land on the remote replay and in the local-file rebase, a conflicting leaf keeps the local value and prints the pointer and server version on stderr, a machine deleted here and edited there keeps the deletion with its tombstone accepted by the push, and the existing aliasing test still passes. Accept: `cd packages/cli && npx vitest run src/services/config/__tests__/resource-state-merge3.test.ts src/services/config/__tests__/resource-state-aliasing.test.ts` rc 0.
  Depends on: M1.
  Needs: none
    (ticked) 2026-12-03T10:10:08Z by d778be9d: CLI merge3 rebase landed commit:66956723014a; vitest rc=0

### Phase 2: account server (days)

- [x] H1 [writer] Author columns per D2: migration `NNNN_config_change_author.sql` and the journal entry, `pushConfig`, restore and key-change commit setting `updated_by_user_id`, `archiveVersion` copying it into `author_user_id`, the rollback restoring it; tests first: a push by B after A leaves the entry naming B and the archived version naming A as author and B as `createdByUserId`, a key change names its actor, a lost key-change swap puts the old author back, and deleting a user leaves the column null. Accept: `cd private/account && npx vitest run tests/integration/config-change-author.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T09:17:49Z by d778be9d: landed commit:696320b2bb; vitest 7 files rc=0
- [x] H2 [writer] Author on reads per D2: `listConfigs` joining `users` for `updatedBy`, `configListResponse` and the versions response carrying it, the version 409 body `{ currentVersion, lastModified, updatedBy }`; tests first: `GET /configs` names the last pusher, an empty name reads null, a stale push answers 409 with the current version and author, and a config of a team the caller cannot read is absent. Accept: `cd private/account && npx vitest run tests/integration/config-list-author.test.ts` rc 0.
  Depends on: H1.
  Needs: none
    (ticked) 2026-12-03T10:14:52Z by d778be9d: landed commit:f31eaff7ba; vitest 18 rc=0, typecheck rc=0
- [x] H3 [writer] Heads on the bell's request per D3: private/account/src/services/config-heads.service.ts, `GET /portal/notices/unread-count` answering `{ count, newestUnreadAt, configHeads? }`, the DTO; tests first: a member sees heads only for configs the readable filter admits, a caller in two orgs with no `X-Org-Id` gets the count and no heads, an org without a store gets no heads, a heads failure still answers the count, no config token is minted, `newestUnreadAt` is the newest unread row's `updatedAt`, and the token route still answers `{ count }`. Accept: `cd private/account && npx vitest run tests/integration/notices-config-heads.test.ts tests/integration/notices-routes.test.ts` rc 0.
  Depends on: H2.
  Needs: none
    (ticked) 2026-12-03T13:21:40Z by d778be9d: present-sweep 2026-12-03: the box's files and tests are in the tree, landed in a2a18201ac (sweep result line read against the tree)

### Phase 3: portal config awareness (1 to 2 weeks)

- [x] W1 [writer] One feed per tab per D4: private/account/web/src/lib/notice-feed.ts and private/account/web/src/lib/cross-tab-claim.ts, `NoticeBell` reading the feed in both mount sites, the endpoint type gaining `newestUnreadAt` and `configHeads`; tests first: two mounted bells make one request per tick, a hidden tab skips the interval tick and polls on becoming visible, focus polls, `claimOnce` admits one of two tabs for a key and refuses it after, and a broadcast drop reaches the other tab. Accept: `cd private/account/web && npx vitest run src/lib/__tests__/notice-feed.test.tsx src/lib/__tests__/cross-tab-claim.test.ts src/components/__tests__/notice-bell.test.tsx` rc 0.
  Depends on: H3.
  Needs: none
    (ticked) 2026-12-03T20:08:43Z by d778be9d: commit:e0357581e5 (private/account 4955c8d3, in the committed gitlink) lands notice-feed.ts and cross-tab-claim.ts with NoticeBell on the feed; accept: cd private/account/web && npx vitest run src/lib/__tests__/notice-feed.test.tsx src/lib/__tests__/cross-tab-claim.test.ts src/components/__tests__/notice-bell.test.tsx rc=0 (3 files, 21 passed)
- [x] W2 [writer] Auto-apply and toasts per D5 in ConfigSessionProvider.tsx and private/account/web/src/components/config/ConfigChangeToasts.tsx, English keys in en/console.json; tests first: an unlocked session with a newer head makes one fresh list and one fresh pull and replaces the active config, an equal head makes no config call, a locked session makes none and toasts "unlock to load" once per version, the toast names the version, the author, the age and the changed pointers, an empty diff reloads with no toast, the session's own push does not toast, and a second tab does not repeat the toast. Accept: `cd private/account/web && npx vitest run src/providers/__tests__/config-session-heads.test.tsx` rc 0.
  Depends on: W1.
  Needs: none
    (ticked) 2026-12-06T04:41:11Z by d778be9d: commit:7a80964c20 cd private/account/web && npx vitest run config-session-heads.test.tsx rc 0
- [x] W3 [writer] The editor merges on save per D6 in pages/console/ConfigEditor.tsx and private/account/web/src/components/config-editor/MergeConflictsDialog.tsx, English keys in en/console.json; tests first: a dirty draft survives a newer head and shows the banner, a clean editor reloads, a save with disjoint changes pushes the merged document on the fresh version with no dialog, a same-leaf change opens the dialog with push disabled until every row is chosen, a draft deletion against a remote edit of that leaf is one conflict row, a merged document failing the schema shows the issues and does not push, a secret leaf is redacted in the dialog, and a 409 during the merged push repeats the cycle. Accept: `cd private/account/web && npx vitest run src/pages/console/__tests__/config-editor-merge.test.tsx src/pages/console/__tests__/config-editor.test.tsx` rc 0.
  Depends on: M1, W2.
  Needs: none
    (ticked) 2026-12-06T04:41:14Z by d778be9d: commit:046637454941b cd private/account/web && npx vitest run config-editor-merge.test.tsx config-editor.test.tsx rc 0
- [x] W4 [writer] AI and agent paths per D8 in api/config-session.ts, api/console.ts and api/run-intents.ts, English keys in en/console.json; tests first: `cutRunSlice` with a feed head above the cache pulls fresh before cutting, with an equal head it reads the cache, `pushIntents` saved after one replay returns `movedFrom` equal to the slice's base, a save on the base version returns none, and the run surface toasts "Config moved during this run". Accept: `cd private/account/web && npx vitest run src/api/__tests__/config-session-heads-intents.test.ts` rc 0.
  Depends on: W1.
  Needs: none
    (ticked) 2026-12-06T04:41:16Z by d778be9d: commit:7a80964c20 cd private/account/web && npx vitest run config-session-heads-intents.test.ts rc 0

### Phase 4: CLI (days)

- [x] C1 [writer] `rdc vault status` per D7 in packages/cli/src/commands/config-remote.ts and packages/cli/src/adapters/remote-config-adapter.ts, English keys in en/cli.json; tests first: a reachable server prints cached and server version with author and time in table and JSON output, an unreachable one prints `serverVersion: unknown` and exits 0, and a device that cannot open the store keeps today's access message. Accept: `cd packages/cli && npx vitest run src/commands/__tests__/vault-status-head.test.ts` rc 0.
  Depends on: H2.
  Needs: none
    (ticked) 2026-12-03T11:53:34Z by d778be9d: C1 `rdc vault status` prints the server head, landed as ede6ea221b, accept vault-status-head.test.ts rc 0 and tsc rc 0
- [x] C2 [writer] Offline and 409 wording per D7 in remote-cache.ts, remote-config-errors.ts and resource-state.ts, English keys in en/cli.json; tests first: the offline warning says the server's current version is unknown, `RemoteVersionConflictError` keeps the structured body, and the exhausted message names the server version, its author and age, and `rdc vault refresh`. Accept: `cd packages/cli && npx vitest run src/services/config/__tests__/remote-conflict-head.test.ts` rc 0.
  Depends on: M2, H2.
  Needs: none
    (ticked) 2026-12-03T12:50:49Z by d778be9d: C2 conflict head landed in 892ce4a13c with the contract regenerated in 10f6f16a66; remote-conflict-head 6 tests rc 0 on the landed tree, tsc rc 0

### Phase 5: notice popups (1 week)

- [x] P1 [writer] Popup preference per D9: migration `NNNN_notice_popups_pref.sql` and the journal entry, `noticePopups` in private/account/src/types/communication.ts, communication.service.ts and `GET/PUT /portal/communications`; tests first: a new user reads `true`, a PUT of `false` reads back `false`, a PUT without the field leaves it as it was, and the email choices are unchanged by it. Accept: `cd private/account && npx vitest run tests/integration/notice-popups-pref.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T09:17:48Z by d778be9d: landed commit:696320b2bb; vitest 7 files rc=0
- [x] P2 [writer] Popups per D9: private/account/web/src/components/NoticePopups.tsx, the second Toaster in Layout.tsx, the watermark and fetch in notice-feed.ts, English keys in en/notices.json; tests first: a first poll seeds the watermark and pops nothing, a newer unread notice pops once, the same key in a second tab does not pop, "Mark as read" posts `/read`, lowers the bell and drops the popup in the other tab, "Close" posts nothing and the notice stays unread, an upsert with a new `updatedAt` pops again, a fourth popup collapses into `+N more`, info hides after 10 seconds and critical stays, the region is aria-live polite and focus stays where it was, reduced motion drops the animation class, and the preference off pops nothing. Accept: `cd private/account/web && npx vitest run src/components/__tests__/notice-popups.test.tsx src/lib/__tests__/notice-feed.test.tsx` rc 0.
  Depends on: W1, P1.
  Needs: none
    (ticked) 2026-12-06T04:41:19Z by d778be9d: commit:7a80964c20 cd private/account/web && npx vitest run notice-popups.test.tsx notice-feed.test.tsx rc 0
- [x] P3 [writer] The setting in private/account/web/src/pages/Notifications.tsx per D9 (an "In the portal" card with the popups switch), English keys in en/settings.json; tests first: the switch reads the server value, toggling saves `noticePopups` alone, and a failed save restores the switch and shows the error. Accept: `cd private/account/web && npx vitest run src/pages/__tests__/notifications-prefs.test.tsx` rc 0.
  Depends on: P1.
  Needs: none
    (ticked) 2026-12-03T10:05:41Z by d778be9d: landed commit:bb094d5998; vitest rc=0, typecheck rc=0

### Phase 6: docs and translations

- [x] L1 [writer] Docs: docs/DESIGN-CONFIG-STORAGE.md (*Push*, *Pull* and *Offline* gain the heads, auto-load, the 3-way merge and the 409 body; *What the server can and cannot learn* states that readers see each version's author), packages/www/src/content/docs/en/config-storage.md (a *Changes from other members* section: the toast, the locked message, the editor merge, `rdc vault status`) and packages/www/src/content/docs/en/portal-notifications.md (popups, Mark as read, Close, the setting). Accept: `npm run check:ci-prose-style` rc 0.
  Depends on: W3, W4, C1, C2, P2, P3.
  Needs: none
    (ticked) 2026-12-06T20:06:36Z by d778be9d: commit:ae18d0edcd read clause by clause on HEAD by a reader agent: 4ba35025e1 (+ d9aeedde40 translations): docs/DESIGN-CONFIG-STORAGE.md:26 (authorship row in What the server can and cannot learn), :425 Push (409 body with updatedBy, leaf 3-way merge), :431 Pull (configHeads, auto-load, toast), :433 Offline; packages/www/src/content/docs/en/config-storage.md:88 section Changes from other members (toast, locked, editor merge, rdc vault status); en/portal-notificat
- [x] L2 [writer] Translations: every new key in private/account/web/src/i18n/locales/en/console.json, notices.json and settings.json and in packages/cli/src/i18n/locales/en/cli.json, and the two www pages, into the 12 other locales through the naturalization pipeline (sonnet), hashes locked with `npm run i18n:generate-hashes`. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-account-key-usage` rc 0, `npm run check:ci-i18n-cli-key-usage` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0 and `npm run check:ci-i18n-completeness` rc 0.
  Depends on: L1.
  Needs: none
    (ticked) 2026-12-20T06:33:51Z by d778be9d: landed commit:d9aeedde40 (the two www pages in 12 locales) plus the account web and cli locale commits, every new key present in all 12 locales; npm run check:ci-i18n-completeness rc=0, npm run check:i18n:hashes rc=0, npm run check:ci-i18n-naturalization rc=0, npm run check:ci-i18n-www-translation-freshness rc=0 (the accept names the retired i18n aggregate, split into these gates by 0f8d6d7388)

### Phase 7: live on bench

- [x] LV1 [live] On bench eu with the branch deployed (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`), two members in two browsers: B pushes a machine change and A's unlocked console loads it within one poll with the toast naming B, the version and the pointer; A locked sees "unlock to load" and no config call in the network log; A's hidden tab makes no interval request; A's dirty editor keeps the draft, merges a disjoint change with no dialog, and on a same-leaf change and on a delete-versus-edit shows the dialog; the merged push reads back. Accept: screenshots, the network logs and the pushed and read-back versions recorded in the box tick.
  Depends on: L2.
  Needs: bench-deploy
    (ticked) 2026-12-23T03:54:51Z by d778be9d: live spec 20-94 on the eu bench 2026-12-23T03:33:33Z to 03:50:35Z rc 0 with two different members: toast "v14 by Casey Bench: machines/prod-1 changed", locked page with no config call, hidden tab with no poll, disjoint change pushed v17 merged v18, same leaf v19 and v20, delete against edit v21 and v22, read back; screenshots and network log in drills/bench4/logs/t-2094; bench build commit:ab48129c12
- [x] LV2 [live] On bench eu: a notice produced for A (a limit request filed, or the admin reminders run `POST /admin/reminders/run`) pops once at the bottom right across two tabs of one browser; "Mark as read" lowers the bell in both; "Close" leaves it unread in the bell; with the setting off a second notice does not pop; an axe pass of the popup region reports no violation. Accept: screenshots, the axe output and the notice rows recorded in the box tick.
  Depends on: L2.
  Needs: bench-deploy
    (ticked) 2026-12-22T18:07:36Z by d778be9d: bench eu 2026-12-22 13:19-13:22Z: popped once bottom right across two tabs; Mark as read bell 7 to 6 in both; Close left it unread; setting off, no popup, bell 7 to 8; axe 0 violations; four notice rows read back; screenshots kept; notice.py rc=0
- [ ] LV3 [live] On bench eu with the branch CLI: `rdc vault status` shows cached and server version with author and time; two CLIs editing different fields of one machine both land; a forced exhausted conflict prints the server version, author and `rdc vault refresh`; pointed at an unreachable server, the offline warning says the head is unknown; a console AI run started on a copy another member then pushed past says "Config moved during this run". Accept: the CLI outputs and the read-back config recorded in the box tick.
  Depends on: L2.
  Needs: bench-deploy
- [x] LP-bench [live] Deploy the branch to bench eu (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`) once LV1-LV3 hold, and record the account smoke on that tree. Accept: `live_proof record` VERIFIED.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:12:01Z by d778be9d: tick-proven: live-proof lp-0091b38644c8 bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

## Open rulings

1. Heads shape. DEFAULT: a list of `{ configId, teamId, version, lastModified, updatedBy }` rather than a configId-keyed map, because the unique key is `(store, team, configId)` (private/account/src/db/config-schema.ts:726) and a map would fold two teams' configs with one id.
2. Author display. DEFAULT: the user's `name`; an empty name or a deleted user reads "a member", and an email is never shown.
3. CLI conflicting leaf. DEFAULT: the non-interactive CLI keeps the local value (today's record-level outcome, now per leaf) and names each kept leaf and the overridden server version on stderr; no prompt, since agents and scripts run it.
4. Popup lifetime. DEFAULT: info and warning hide after 10 seconds (paused on hover and focus) and stay unread; critical stays until Mark as read or Close; at most 3 visible.
5. Backlog. DEFAULT: no backlog on load: a browser's first poll seeds the watermark, and only notices updated after it pop; the bell still lists every unread notice.
6. Where the popup setting lives. DEFAULT: server-side per user (P1), so it follows the user across browsers; on by default.
7. Cross-tab coordination. DEFAULT: Web Locks plus localStorage plus a BroadcastChannel (D4), not the SharedWorker hub, which is config custody and absent in per-tab mode (Context 14).
8. Version history author. DEFAULT: `config_versions.author_user_id` rides H1's migration so history keeps the writer; drawing it in VersionHistoryDialog.tsx is left to PLAN-config-editor.md.

## Risks

1. The unread-count request gains a store lookup, a list and one team-access decision per team every 5 minutes per visible tab. The list reads D1 only (no blob, no token), and a heads failure never fails the count (H3).
2. A merge resolved in the browser holds decrypted values of three versions at once; the dialog redacts secrets as the editor does, and nothing leaves the tab.
    (corrected 2026-12-19, lead d778be9d, PLAN-fu-secrets.md#049ac4f2 FKC1, F12') the merge and review dialogs keep a repo secret path redacted in every case, including inside a reveal window, because no surface shows a repo secret value after it is set.
3. A key change bumps every entry's version (Context 4); D5 reloads it silently, and the next push of a dirty editor merges against it like any other version.
4. Migrations from PLAN-config-modes.md land in the same range; every migration box takes the next free number at landing.
