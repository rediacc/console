# PLAN: own backup storage with a key that cannot delete or overwrite, clean-up from the portal after the passkey, and the passkey on every delete by hand

Status: approved -- ASKED:2026-12-27T13:42Z (operator, all of it before 5.0.0)
Owner: d778be9d.
First-Seen: 2026-12-27.
Updated: 2026-12-27.
Priority: P1 -- ruled into 5.0.0 (R4); the chat offers an own store from 5.0.0 on (PLAN-chat-app-installs.md BP16, BP17), so the rule for its key has to stand on the same day.
Depends-On: PLAN-chat-app-installs.md, PLAN-cli-approval-tap.md
Concurrency: parallel -- five file-disjoint groups. A (account server): CU1, then CU3, then CU2; CU4 and CU12 beside them; CU13 by the engine session. B (CLI): CU5, then CU6 after CU3. C (portal): CU7 after CU6. D (own server): CU8. E (texts): CU9, CU10 (partners), CU11. CU1, CU5, CU8 and CU9 start together. packages/cli/src/config/command-metadata.ts is edited after BP16 of PLAN-chat-app-installs.md. CV1 and CV2 run as soon as CU1 has landed, since CU6 waits for what CV2 shows.
Owns: agent/plans/PLAN-own-storage-cleanup.md, private/account/src/services/backup-store-conformance.ts, private/account/src/services/backup-store-registry.ts, private/account/src/services/backup-cleanup-plan.service.ts, private/account/src/services/backup-gc.service.ts, private/account/src/services/backup-refset.ts, private/account/src/services/backup-replicate.service.ts, private/renet/pkg/chunkstore/grants.go, private/account/src/routes/backup-stores.ts, private/account/src/routes/backups.ts, private/account/src/middleware/delete-receipt.ts, private/account/web/src/pages/BackupStorage.tsx, packages/cli/src/commands/backup-store-clean.ts, packages/cli/src/commands/backup-store-key.ts, packages/cli/src/services/backup/store-clean-check.ts, packages/cli/src/services/backup/store-lock-r2.ts, packages/cli/src/services/server/box-scripts.ts, private/elite/docker-compose.yml, private/elite/docker-compose.standalone.yml, private/elite/BACKUP.md, packages/www/src/content/docs/en/backup-destinations.md
Live-Proof: vm, bench -- the engine takes the answer of a locked bucket, and the account server and the command service change; the steps CV1 to CV6 beside them are run by hand on real buckets and a test machine

## Rulings

- R1 (ASKED:2026-12-27T12:31Z): on the hosted service a customer's own store takes only a key that cannot delete. "If we keep the key, we're responsible."
- R2 (ASKED:2026-12-27T12:31Z): clean-up is a menu item in the portal. It shows what would go and how much space that frees, and deletes only after the passkey, with a delete key that lies in the customer's end-to-end encrypted config. A growing own store gets a reminder.
- R3 (ASKED:2026-12-27T12:31Z): the same menu, with passkey, for backups stored at Rediacc. The automatic clean-up by the customer's own retention stays.
- R4 (ASKED:2026-12-27T12:31Z): both in 5.0.0. On a customer's own server the installer creates `ACCOUNT_BACKUP_STORE_KEK`, so a second own store works there.
- R5 (ASKED:2026-12-27T13:42Z): overwriting counts too. "Yes, demand it. Let's also update our pricing and solution pages accordingly." S3 needs versioning, or a key policy that refuses the overwrite, and the probe checks it.
- R6 (ASKED:2026-12-27T13:42Z): own R2 storage is accepted only with a bucket lock, proven by a refused delete, and first shown on a real bucket. For a clean-up the customer's own stronger key opens the lock for a moment, deletes, and closes it.
- R7 (ASKED:2026-12-27T13:42Z): every delete by hand needs the passkey on the server, scripts with an API token included. The automatic clean-up after the set time stays.
- R8 (ASKED:2026-12-27T13:42Z): stores registered before this plan are counted at the deploy. Such a store gets 14 days to bring a new key. A customer's own server may keep a delete-capable key.
- Replaced in part: the decision "Credentials of customer stores live on the server only" (agent/plans/PLAN-backup-multi-target.md:38). The write key stays on the server. The delete key lies in the config only.

## Context (checked 2026-12-27 against the tree)

1. A customer store's key pair is sealed at private/account/src/services/backup-store-registry.ts:489 and opened in two places, private/account/src/services/backup-store-registry.ts:839 and private/account/src/services/backup-store-registry.ts:908. The table is `backup_stores` (private/account/src/db/schema.ts:6847).
2. The registration probe writes two objects under `probe/store-conformance/` (private/account/src/services/backup-store-conformance.ts:33) and deletes them (private/account/src/services/backup-store-conformance.ts:160). A store that refuses that delete is registered today with clean-up off (private/account/src/services/backup-store-registry.ts:478).
3. On a store with clean-up off, maintenance deletes nothing. Expired snapshots are marked in the database (private/account/src/services/backup-gc.service.ts:5047), the chunk reap returns at once (private/account/src/services/backup-gc.service.ts:3874), and the digest carries a `prune-stalled` line (private/account/src/services/backup-gc.service.ts:2136).
4. The parts of "what would go" exist: the referenced set (private/account/src/services/backup-gc.service.ts:2836), the chunk scan (private/account/src/services/backup-gc.service.ts:2880), the freed-space estimate (private/account/src/services/backup-gc.service.ts:5520) and a retention preview job (private/account/src/routes/backups.ts:539).
5. A reap claims chunks through `claim_seq`, and a commit that names a claimed chunk aborts its batch (private/account/src/db/schema.ts:6346).
6. The delete routes by hand take the token scope `backup:manage`: retention (private/account/src/routes/backups.ts:490, private/account/src/routes/backups.ts:507), snapshot delete (private/account/src/routes/backups.ts:575), the delayed-deletion window (private/account/src/routes/backups.ts:629), lineage purge (private/account/src/routes/backups.ts:686) and chunk repair (private/account/src/routes/backups.ts:721).
7. The CLI marks `backup purge` and `backup snapshots delete` destructive (packages/cli/src/config/command-safety.ts:43, packages/cli/src/config/command-safety.ts:54), and `backup immutability set` and `backup repair` as caution (packages/cli/src/config/command-safety.ts:39, packages/cli/src/config/command-safety.ts:45). The MCP surface leaves out the delete commands (packages/cli/src/config/command-metadata.ts:227, packages/cli/src/config/command-metadata.ts:242, packages/cli/src/config/command-metadata.ts:248) and carries `backup repair` (packages/cli/src/config/command-metadata.ts:276).
8. A passkey approval bound to the digest of one command exists for the web console, and a request that a second device approves exists for the terminal and for agents (agent/plans/PLAN-cli-approval-tap.md:28, agent/plans/PLAN-cli-approval-tap.md:51). The terminal question comes with 5.0.0 (agent/plans/PLAN-cli-approval-tap.md:22).
9. The portal's backup page is a list (private/account/web/src/pages/BackupStorage.tsx). It has no delete entry.
10. The hosted command service reaches the account server through one allowlist (workers/proxy/src/egress.ts:1), fed by the route table (packages/shared/src/subscription/executor-account-routes.ts:1). Whether its container reaches an S3 host over HTTPS was not verified; CV4 shows it.
11. The installer generates the server's secrets on the machine (packages/cli/src/services/server/box-scripts.ts:74) and names the keys of the recovery bundle (packages/cli/src/services/server/box-scripts.ts:17). `ACCOUNT_BACKUP_STORE_KEK` is not among them, and the compose file passes a fixed list without it (private/elite/docker-compose.yml:42). The server answers 503 for an own store without the key (private/account/src/types/env.ts:497).
12. An own store's endpoint must be HTTPS on port 443 at a public address (private/account/src/services/backup-store-registry.ts:295). Bytes in an own store are not counted toward the plan (private/account/src/services/backup-store-registry.ts:86).
13. Cloudflare R2, read in its documentation on 2026-12-27: token levels are Admin Read & Write, Admin Read only, Object Read & Write and Object Read only. Object levels can be limited to buckets, not to prefixes or operations. A bucket lock prevents deletion and overwriting for a period or indefinitely, per prefix, and wins over lifecycle rules. A token with the right to edit bucket configuration may change a lock. R2 has no versioning and no S3 Object Lock (agent/plans/PLAN-backup-critical-tier.md:298). A rule can be removed while it stands (Context 17).
14. A manifest collapse rewrites an object at the same key (agent/plans/PLAN-backup-critical-tier.md:305). On a store that refuses overwrites this write cannot succeed; Design 3 and Open point 2 deal with it.
15. A secret of the config is a leaf with a row in the sensitivity table (packages/shared/src/config-schema/sensitivity.ts:87). A gate fails a leaf without one.
16. PLAN-chat-app-installs.md BP16 asks for a probe delete that succeeds (agent/plans/PLAN-chat-app-installs.md:114), and BP17 for a page on where keys are made (agent/plans/PLAN-chat-app-installs.md:115). Design 9 gives their new words.
17. Tried on 2026-12-27 on two buckets made for it and removed again, with a token that may edit buckets. Under a rule of one day and under an indefinite rule, writing over an object answered "The object is locked by the bucket policy", a delete answered as done while the object stayed readable, and new objects were taken. Both rules could be removed while they stood, and the delete then took the object away. Over the S3 interface the answers are exact: a PUT with `If-None-Match: *` on a locked key gives 409 `ObjectLockedByBucketPolicy`, where an unlocked key gives 412 `PreconditionFailed`; a plain PUT and a DELETE give the same 409; a new key gives 200; keys outside the prefix of the rule are free. The done of a delete came from the command-line tool alone. Not tried: a key of the level Object Read & Write, and a rule on a bucket with many objects.
18. The engine writes nothing at an existing key; chunks, manifests and indexes go up with `If-None-Match: *`. It takes 412 alone as "is there already" (private/renet/pkg/chunkstore/grants.go), so on a locked bucket each chunk that exists would fail.
19. The server writes at existing keys in more places than the collapse: `v/refset` and `v/recount` (private/account/src/services/backup-refset.ts:167), the way back of a collapse (private/account/src/services/backup-gc.service.ts:4630), and a resumed replication puts without a condition (private/account/src/services/backup-replicate.service.ts:885).
20. Without a collapse a kept snapshot can be a delta on an expired one. A chain starts anew with a full manifest after at most 32 (private/renet/pkg/chunkstore/grid.go:47), and the server refuses a depth above 64.

## Design

1. Two keys. The store key is held by the account server, sealed as today, and can write, read and list. It can neither delete nor replace an object. The delete key is a secret leaf of the config, `credentials.backupStores.<storeId>`, never sent to the account server and masked in every output. On R2 the delete key is an API token that may edit the bucket's lock and delete objects.

2. The probe at registration and at every rotation. It works only on objects it wrote itself, under the subscription's own prefix, so nothing of the customer is touched.
   - Write a probe object, read it back.
   - Try to delete it, then look whether it is still there. The answer to the delete decides nothing: R2 answers a delete of a locked object as done and keeps the object (Context 17). An object that is gone refuses the registration, with nothing saved.
   - Try to write it again without a condition. The store passes when the write is refused, or when the bucket reports versioning on and both versions are listed afterwards.
   - On a versioned bucket, try to delete the older version by its id. A delete that succeeds refuses the registration.
   - The existing checksum and create-only checks stay.
   - A canary object per store is tested the same way once a day in maintenance, because a key policy can differ by prefix and can change later. A canary that deletes or is replaced suspends the store and notifies the owner and admins at once.
   - The probe objects stay in the bucket until the first clean-up removes them. They are a few bytes each.

3. What the server still does on an own store: it signs upload and restore addresses, reads manifests, lists, and writes new objects. It deletes nothing and rewrites nothing there. Collapse and every other rewrite at an existing key are skipped on such a store (Open point 2). The accounting objects under `v/` of such a store are kept in the main store of the server, so the lock may cover the whole bucket. The replication into an own store puts with a condition and takes "is there already" as done.

4. S3 with versioning.
   - Rights of the store key: PutObject, GetObject, GetObjectVersion, ListBucket, ListBucketVersions, GetBucketVersioning. Not DeleteObject, not DeleteObjectVersion, not PutBucketVersioning, not PutLifecycleConfiguration.
   - Rights of the delete key in the config: DeleteObject, DeleteObjectVersion, ListBucketVersions, GetObject.
   - An overwrite leaves the old version in place, and a plain delete only adds a marker, so old versions and markers take space. The clean-up therefore removes versions by id and markers, and the space shown counts every version, not only the current ones.
   - The help page says that a lifecycle rule which expires old versions sooner than the delayed-deletion window removes what versioning is meant to keep.

5. R2 with a bucket lock (R6).
   - Registration: the customer sets an indefinite lock rule on the bucket, or on the prefix `t/`. The probe of Design 2 then sees the delete and the second write refused.
   - Clean-up, step by step: (1) the person approves the plan with the passkey; (2) the command tells the account server "lock opens, closes by <time>", at most 30 minutes ahead, before it touches the bucket; (3) it removes the lock rule with the delete key; (4) it deletes in batches; (5) it sets the same rule again, and from step 2 to here the server gives no upload address for this store; (6) it asks the server to test the canary; (7) the server sees the delete refused and clears the note.
   - A break-off while the lock is open: the command sets the rule again in its final step whatever failed before. A rerun closes first and continues after. When the time of step 2 passes with no closed report, the server tests the canary, marks the store "lock open", notifies the owner and admins at once, and the portal shows one entry "close the lock", which runs step 5 after the passkey. Rediacc holds no key that could set the rule, so the closing always runs on the customer's side.
   - Temporary credentials were looked at and not chosen. A credential limited to PutObject cannot delete, but it can replace an object, so R5 would still need the lock. It also expires, so unattended backups would stop whenever nobody renews it, and the parent key would have to lie where a renewal can run without a person.

6. The clean-up of an own store: plan, check, delete, prove.
   - Plan. The server computes, for one store, what its own clean-up would remove now: expired manifests and their indexes past the delayed-deletion window, chunks that no kept manifest names, and the probe objects. The list is one object in the store; the database keeps the plan's id, hash, counts, bytes and expiry. The chunks are claimed as a reap claims them (Context 5).
   - Check, on the customer's side, before any delete. The command refuses the whole plan unless: every key lies under the subscription's prefix and has the shape of a chunk, manifest, index or probe object; the kept manifests, read from the bucket by the command itself, name no listed chunk; no listed manifest is an ancestor of a kept one up to its full manifest, and the chunks that those ancestors name count as kept; no repository loses its newest snapshot, except by a purge approved separately with the passkey; and the plan's hash is the one the passkey approved.
   - Delete. In batches; deleting an absent object succeeds, so a rerun is harmless.
   - Prove. The server checks with its own read right that each object is gone, and only then removes the rows. No report of the command is taken on trust.
   - A break-off. The plan stays open and resumes. A plan past its expiry releases its claims. Objects gone while rows remain are settled at the next proof.
   - Where it runs. In `rdc`, as one command with a preview by default. From the portal the hosted command service runs it with the delete key opened from the unlocked config for that one command, in memory only. From a terminal it runs on the person's computer.

7. Growth and the reminder. Until its first clean-up an own store loses nothing and frees nothing: expired snapshots, unreferenced chunks, old versions and probe objects all stay, and the storage provider bills them. The reminder appears on the portal's backup page and in the backup digest when the space a clean-up would free passes 10 percent of the store or 5 GiB, whichever is larger, or when 30 days have passed since the last clean-up with anything to free. It repeats at most once in 7 days per store.

8. Deletes by hand at Rediacc (R3, R7). The routes of Context 6 that remove or shorten take a receipt of a passkey approval bound to the exact request: snapshot delete, lineage purge, a retention change that keeps less, a retention clear, and a shorter delayed-deletion window. A request without a valid receipt is refused, whatever token it carries. A script raises a request, a person approves it on the approve page, and the script sends the receipt. Changes that keep more, undelete and purge cancel need none. The automatic clean-up by retention is untouched. The portal's backup page gets the same menu for hosted backups.

9. PLAN-chat-app-installs.md.
   - BP16, new words: "`rdc backup store add --endpoint --bucket --region --key-id --secret` (secret sensitive), with optional `--delete-key-id --delete-secret` that are saved in the config only; a write and a read of a probe object, then a delete and a second write that the store must refuse, before saving. Control: a key that can delete or replace an object is refused, with nothing saved."
   - BP17, new words: "after a green install the chat offers one card (store when none exists, strategy, schedule); the page shows how the two keys are made on S3 (versioning on) and on R2 (bucket lock on), which rights each has, and that clean-up runs from the portal after the passkey, with a date. Control: a scripted Free account is offered an own store, never the hosted one."
   - BP28 reads the contract texts against "Rediacc holds a key that can add backups and cannot delete or replace them".

10. Stores registered before this plan (R8). From the deploy on, the server deletes nothing on any hosted own store. The deploy step counts the own stores whose key can delete. Each such store is marked, its owner and admins are told, and after 14 days without a new key the store is suspended and the sealed key erased.

11. A customer's own server (R4, R8). The rule of Design 2 is a server setting, on for the hosted service and off on an own server. With a delete-capable key the automatic clean-up runs as today; with a key that cannot delete, the menu of Design 6 applies. The installer generates `ACCOUNT_BACKUP_STORE_KEK`, the compose file passes it, and the recovery bundle carries it.

## Boxes

### Phase A: account server

- [x] CU1 [writer] private/account/src/services/backup-store-conformance.ts, private/account/src/services/backup-store-registry.ts, private/account/src/types/env.ts: the probe of Design 2 and the setting of Design 11. Control: a stub store that deletes is refused, one that replaces without versioning is refused, and both pass with the setting off. Accept: `cd private/account && npx vitest run tests/integration/backup-store-no-delete.test.ts` (3 days)
    (ticked) 2026-12-31T11:47:39Z by d778be9d: landed commit:29f17de779; vitest backup-store-no-delete 14 passed, each rc=0 on 2026-12-31 at b888fd233f; the probe of the store key, the setting, the refusal and its tests for delete, replace and versioning exist
- [ ] CU3 [writer, wire] private/account/src/services/backup-cleanup-plan.service.ts (new), private/account/src/routes/backup-stores.ts, private/account/src/dto/backup.dto.ts, a migration with its sweep, rows in packages/shared/src/subscription/executor-account-routes.ts: plan, proof, expiry and the lock note of Designs 5 and 6, with versions counted. Control: a proof for an object still present removes no row, and a plan broken off resumes. Accept: `cd private/account && npx vitest run tests/integration/backup-cleanup-plan.test.ts` (5 days)
- [ ] CU2 [writer] private/account/src/services/backup-gc.service.ts: the daily canary, no delete and no rewrite on a hosted own store, the reminder rule of Design 7, and the 14 days of Design 10. Control: a store whose canary deletes is suspended, and a reminder is not repeated inside 7 days. Accept: `cd private/account && npx vitest run tests/integration/backup-store-canary.test.ts` (3 days)
- [x] CU4 [writer] private/account/src/routes/backups.ts, private/account/src/middleware/delete-receipt.ts (new), packages/cli/src/config/command-safety.ts: the receipt of Design 8 on the five routes, and the commands behind them marked destructive. Control: a token without a receipt is refused on snapshot delete, and a retention change that keeps more passes. Accept: `cd private/account && npx vitest run tests/integration/backup-delete-passkey.test.ts` (3 days)
    (ticked) 2026-12-31T11:47:43Z by d778be9d: landed commit:747c2b654e; vitest backup-delete-passkey 29 passed, each rc=0 on 2026-12-31 at b888fd233f; the receipt is asked for at snapshot delete, purge, retention set and clear and window shorten

- [ ] CU12 [writer] private/account/src/services/backup-refset.ts, private/account/src/services/backup-replicate.service.ts: the accounting objects of an own store live in the main store, and a replication into it puts with a condition. Control: a store stub that refuses every second write at a key passes a visit, a recount and a resumed replication. Accept: `cd private/account && npx vitest run tests/integration/backup-own-store-writes.test.ts` (2 days)
- [ ] CU13 [writer] private/renet/pkg/chunkstore/grants.go: a 409 with the code `ObjectLockedByBucketPolicy` on a create-only PUT counts as "is there already", any other 409 stays an error. Control: a 409 with another code fails. Accept: `cd private/renet && go test ./pkg/chunkstore/ -run TestCreateOnlyPutLocked` (0.5 days)
- [x] CU14 [writer] private/account/src/services/backup-expectation-end.service.ts (new), private/account/src/routes/backup-expectations.ts, private/account/src/routes/account-closure.ts, packages/cli/src/commands/repo-delete-settle.ts, packages/cli/src/utils/command-policy.ts: a delete by a script ends only the expectation of new backups, rdc keeps its own passkey question where the server does not ask, and closing an account that holds backups asks for the passkey (R7). Control: the ended expectation deletes nothing through a clean-up. Accept: `cd private/account && npx vitest run tests/integration/account-closure-passkey.test.ts tests/integration/backup-expectation-end.test.ts` (2 days)
    (ticked) 2026-12-31T11:47:47Z by d778be9d: landed commit:00450c9d8e; vitest account-closure-passkey and backup-expectation-end 16 passed, each rc=0 on 2026-12-31 at b888fd233f; the end of an expectation, the passkey at account closure and the question of rdc exist with both test files

### Phase B: CLI

Wire: none -- the commands register themselves, and CU3 wires their routes

- [x] CU5 [writer] packages/shared/src/config-schema/schemas.ts, packages/shared/src/config-schema/sensitivity.ts, packages/cli/src/commands/backup-store-key.ts (new): the delete key as a secret leaf, and `rdc backup store key set|remove`. Control: the coverage gate fails without the sensitivity row. Accept: `npm run check:ci-schema-coverage` (1.5 days)
    (ticked) 2026-12-31T11:47:51Z by d778be9d: landed commit:c4fdff236f; npm run check:ci-schema-coverage, each rc=0 on 2026-12-31 at b888fd233f; backupStores stands in the config schema with secret rows, and the key commands are registered
- [ ] CU6 [writer] packages/cli/src/commands/backup-store-clean.ts (new), packages/cli/src/services/backup/store-clean-check.ts (new), packages/cli/src/services/backup/store-lock-r2.ts (new), packages/cli/src/config/command-metadata.ts: `rdc backup store clean`, a preview by default, the four checks, deletes by version, and the lock steps with their final closing. Control: a plan that names a chunk of a kept manifest deletes nothing, a plan whose expired parent carries a kept child touches nothing of the parent, and a failure after the lock opened still closes it. Accept: `cd packages/cli && npx vitest run src/commands/__tests__/backup-store-clean.test.ts` (5 days)

### Phase C: portal

Wire: none -- the entry opens the commands of phase B

- [ ] CU7 [writer] private/account/web/src/pages/BackupStorage.tsx, private/account/web/src/lib/page-docs.ts, the page's locale files: per store "Clean up" with what goes and the space freed, the reminder, "close the lock", and delete entries for hosted backups, each through the command link. Control: the entry is disabled while the config is locked. Accept: `npm run check:ci-account-page-docs` (3 days)

### Phase D: own server

Wire: none -- the installer is its own way

- [x] CU8 [writer] packages/cli/src/services/server/box-scripts.ts, private/elite/docker-compose.yml, private/elite/docker-compose.standalone.yml, private/elite/BACKUP.md: the store key generated on the machine, passed to the server and named in the recovery bundle. Control: a rerun keeps an existing key. Accept: `cd packages/cli && npx vitest run src/services/server/__tests__/box-scripts-store-key.test.ts` (1 day)
    (ticked) 2026-12-31T11:47:55Z by d778be9d: landed commit:1969ed605c; vitest src/services/server 381 passed, box-scripts-store-key among them, each rc=0 on 2026-12-31 at b888fd233f; the store key is made only when absent, handed on by the compose file and named in the bundle

### Phase E: texts

Wire: none -- pages and plan words, live with the website

- [ ] CU9 [partners] packages/www/src/content/docs/en/backup-own-store.md (new), a short paragraph with a link in packages/www/src/content/docs/en/backup-destinations.md, packages/www/src/content/docs/en/security-model-console.md, then the other locales: the two keys, the rights of each, growth until the first clean-up, the lock steps on R2, versions on S3, and the receipt for deletes by hand. Accept: `npm run check:ci-i18n-www-translation-freshness` (2 days)
- [ ] CU10 [partners] packages/www/src/pages/[lang]/pricing.astro, packages/www/src/components/pricing/pricing-faq.ts, packages/www/src/pages/[lang]/solutions/immutable-backups.astro, packages/www/src/pages/[lang]/solutions/data-sovereignty.astro: the sentences below, and no wider claim. Control: the pages do not say "immutable" of the hosted store and do not say that nobody can delete. Accept: `npm run check:ci-i18n-completeness` (1.5 days)
  - With storage of the customer, Rediacc holds a key that can add backups and cannot delete or replace them.
  - Old backups in that storage are removed only by the customer, after the passkey, with a key that stays in the encrypted configuration of the customer.
  - Deleting a backup stored at Rediacc by hand needs the passkey. The automatic clean-up follows the retention that the customer has set.
  - Backups are encrypted before they leave the machine. Rediacc cannot read them.
  - Storage of the customer grows until a clean-up runs; the portal reminds of it.
- [ ] CU11 [lead] agent/plans/PLAN-chat-app-installs.md: the words of BP16, BP17 and BP28 per Design 9, each as a correction line with the ASKED minute of R1 and R5. Accept: `npm run check:ci-plan-record` (0.5 days)

### Phase F: live proofs

Wire: none -- runs that show the phases above on real targets

- [ ] LP-vm [live] The VM checks over the engine and rdc with CU13 and phase B.
  Accept: live-proof vm renet-live
- [ ] LP-bench [live] The eu bench runs the account server and the command service with phases A to C.
  Accept: live-proof bench account-smoke
- [ ] CV1 [live] A real S3 bucket with versioning: a key with the rights of Design 4 registers; a key that can delete is refused; a key that can delete under another prefix only is caught by the canary; an overwrite leaves two versions.
- [ ] CV2 [live] A real R2 bucket: an Object Read & Write token without a lock is refused; with an indefinite lock it registers; the delete key removes the rule while it stands, deletes, and sets it again. What Cloudflare answers at each step is recorded under this box.
- [ ] CV3 [live] A test machine: back up to an own S3 store, let snapshots expire, clean up from the portal after the passkey, stop the run halfway, resume. The catalogue and the bucket agree, old versions are gone, and the space shown before matches the space freed.
- [ ] CV4 [live] The hosted command service reaches the S3 host and the Cloudflare API of CV2.
- [ ] CV5 [live] An own server: a fresh install registers a second own store, and an upgraded install does so after `rdc server upgrade`.
- [ ] CV6 [live] The hosted store: a snapshot delete from a script with a token alone is refused, and passes with a receipt approved on the approve page.

## Order and size

CU1, CU5, CU8 and CU9 start together. CU3 follows CU1, CU2 follows CU3, CU6 follows CU3 and CU5, CU7 follows CU6. CU4 and CU10 run beside them, and CU14 beside CU4. The boxes sum to about 31 days of one writer, and about 12 working days with three writers side by side, plus 3 days for the live boxes.

Three places to stop, each whole:
1. CU1, CU2, CU8, CU9, CU10, CU11, CV1, CV2, CV5: the hosted service holds no key that can delete or replace, own stores grow, and the reminder says so. About 11 days.
2. Plus CU3, CU5, CU6, CV3: clean-up from a terminal after the passkey. About 22 days.
3. Plus CU7, CU4, CV4, CV6: the portal menu and the receipt on every delete by hand. All of it.

## Open points

1. The R2 way holds in the first trial (Context 17). CV2 still shows it with the key levels a customer has and over the S3 interface.
2. Rewrites on an own store (Context 14). Proposal: collapse and every rewrite at an existing key are skipped there, and CV3 shows that a store without them still restores and verifies. A collapse done by the clean-up command is a later plan.
3. A corrupt chunk on an own store blocks more than itself: its key is taken, so each new backup with the same content counts it as stored. Proposal: the proof of a corrupt chunk sends its message at once, not with the next reminder, and the backups that name it are shown as damaged. `backup repair` deletes one chunk that a rehash proves corrupt. Proposal: on a hosted store it keeps running without a receipt, as the exemption of the delayed-deletion window already treats it; on an own store the corrupt chunk joins the next clean-up plan.
4. The numbers of the reminder (10 percent, 5 GiB, 30 days, 7 days) are a proposal.
5. Context 10: when CV4 fails, the portal entry opens the terminal lines for the same command, and the hosted run follows in a later release.
6. A lifecycle rule of the customer on old versions is not read by the probe. Proposal: the help page names it, and the probe reads it only where the store key may.
7. An own store on a private address of an own server is refused by the endpoint check (Context 12). Proposal: a setting of the own server admits private addresses; it is not part of 5.0.0.
8. The delete key of R2 is strong: Cloudflare limits the level that may edit a lock to an account, not to one bucket, and everybody who can open the config has it. The help page says both and advises a Cloudflare account of its own for backups; CV2 looks for a narrower token.
9. The migration of CU3 takes the next free number, and the lead renumbers at landing.
