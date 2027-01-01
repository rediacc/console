# PLAN: opt-in exact browse listing (sealed TOC) for password-mounted, non-autostart repositories

Status: proposed -- filed for later; the operator accepted the live-mount listing (renet fb9cf01) as near-exact on 2026-10-21, asked for a plan to make it exact, and ruled the same day that the mechanism must be OPTIONAL, OFF by default, and switched on per repository from rdc
Depends-On: no-dep -- PLAN-chunk-store-browse-toc-and-remote.md is finished (11 of 11 boxes ticked, merged with PR #601 on 2026-10-23)
First-Seen: 2026-10-21
Owner: d778be9d
Priority: P3 -- low: restore never reads the index, so restored bytes are already right; only browse-at fidelity improves, and only for repositories whose operator opts in
Concurrency: parallel -- renet and cli files, disjoint from open chunk-store boxes apart from luks.go; take a lease on luks.go before X3
Owns: private/renet/pkg/luks/**, private/renet/pkg/credentials/tockeyring.go, private/renet/pkg/repository/mount.go, private/renet/pkg/repodiff/mountset.go, private/renet/cmd/renet/repository_toc_keyring.go, private/renet/cmd/renet/backup_snapshot_toc.go, private/renet/cmd/renet/backup_snapshot_toc_test.go, private/renet/cmd/renet/repository_autostart.go, private/renet/pkg/functions/commands/repository.go, private/renet/pkg/i18n/locales/*.go, packages/cli/src/commands/repo-extended.ts, packages/cli/src/services/executor/renet-function-access.ts, packages/cli/src/i18n/locales/**, packages/shared/src/cli-contract/data/**, packages/shared/src/renet-contract/data/**, packages/www/src/content/docs/en/cli-application.md, packages/www/src/content/docs/en/rdc-cheat-sheet.md, packages/e2e-tests/tests/25-backup-chunk-store.test.ts
Live-Proof: bench, hostinger -- the LUKS, TOC keyring and autostart code under private/renet is the renet surface (hostinger only), the regenerated contracts under packages/shared/src/cli-contract/data and packages/shared/src/renet-contract/data are the account surface (bench only), and the repo verbs under packages/cli/src are the cli surface, which both admit.

It builds on the chunk-store plan's Stage-2 TOC writer (sealSnapshotTOC, ListingSource) and keeps that plan's rule that the raw volume key is never extracted.

## Finding (checked against the tree, renet at fb9cf01)

1. `snapshotTOCListing` (cmd/renet/backup_snapshot_toc.go) opens the staged reflink only through `repodiff.OpenImageReadOnly` (pkg/repodiff/mountset.go), which needs the slot-1 autostart keyfile. A password-mounted repository falls back to `ListLiveMount`, stamped `ListingSourceLiveMount`, walked just before `PlanSnapshot` on a hot run and after the restart on a cold one. That default stays.
2. The password open is `cryptsetup open --allow-discards` with the password on stdin (pkg/luks/luks.go). On LUKS2, cryptsetup hands the volume key to dm-crypt through the kernel keyring and unlinks it straight after, so nothing user-space can reuse it.
3. Found on the way, and it affects autostart repositories today: the staged copy is mounted `ro,noload`, which skips the ext4 journal. A hot reflink taken after `syncfs` can hold metadata committed to the journal but not checkpointed, so a "staged" listing can differ from a restore whose mount replays the journal. X6 fixes this; the X8 e2e compares against a replayed restore.
4. Re-creating the mapping from `dmsetup table` does not work: it points at a dangling keyring description. The only way round it, `--disable-keyring` plus `--showkeys`, prints the hex key, which is the extraction the parent plan rejects. A plaintext dm-snapshot of the live device needs a suspend and reload of the live table. Rejected.
5. Pattern to copy: `rdc repo autostart enable|disable [ref]` (packages/cli/src/commands/repo-extended.ts) calls `repository_autostart_*` FunctionDefs (private/renet/pkg/functions/commands/repository.go), tier `provision` (`_list` is `read-only`), which shell to `sudo renet repository autostart ...`; the state lives on the machine under `{datastore}/.credentials/keys/`.

## Options

- (A) Kernel-keyring volume key: `cryptsetup open --link-vk-to-keyring @u::rediacc:vk:<guid>` at password mount, then `cryptsetup open --readonly --volume-key-keyring %logon:rediacc:vk:<guid>` on the staged reflink (same LUKS header, same volume key). Exact by construction; reuses the staged-copy path autostart repositories already take.
- (B) Walk the files during the cold outage. Cold runs only, and the outage grows by the walk, breaking "the outage is the reflink". Rejected.
- (C) fanotify change detection on top of the live walk. Not exact (mmap writes, queue overflow, no freeze on hot runs). Rejected.
- Recommended: (A), as an operator opt-in per repository. With it off, renet behaves exactly as fb9cf01 does today.

## What an operator accepts by opting in

- Key residency: today the volume key lives only inside the dm-crypt target while the repository is mounted. Opting in adds a second kernel copy, a `logon` key in root's user keyring, for the same lifetime: linked at mount, unlinked at unmount and on disable, gone at reboot. Nothing on disk, nothing in user space.
- Who can read it: nobody; `keyctl read` refuses `logon` keys, root included. Who can use it: uid-0 processes in the host user namespace that possess @u, which can open a mapping of any local copy of this image (staged reflinks, older copies, chunks restored from storage). Repository containers keep Docker's default seccomp, which blocks keyctl, add_key and request_key.
- What a compromised root gains: on an ordinary kernel, convenience; it could already read the mounted plaintext and pull the key from kernel memory. Under kernel lockdown=confidentiality it is a real new capability (decrypting older image copies), so the docs tell operators of lockdown hosts to leave it off.
- Leftover-key risk: Close unlinks; disable unlinks and fails loudly if the key survives; the reconciler sweep (X5) removes any key with no mapper or no opt-in marker.

## Version requirements (verify in X1)

- cryptsetup >= 2.7.0 for `--link-vk-to-keyring` and `--volume-key-keyring`; kernel >= 4.10. Enabling on an older cryptsetup is refused with the version in the error, and nothing is persisted.
- To confirm on the E2E worker images: Ubuntu 24.04, Debian 12 (expected no), Fedora 41-43, openSUSE Leap 15.6/16.0, Oracle/Rocky 9 (expected from 9.5), CentOS/RHEL 10.
- Gating questions: (a) does `--volume-key-keyring` accept a `logon` key? If only `user`, root could read the key and the plan stops for an operator ruling. (b) Can a mounted repository link its key without a remount (`luksSuspend` plus `luksResume --link-vk-to-keyring`, which pauses I/O)? If not, enabling takes effect at the next mount.

## Design

- rdc surface, a per-repository SETTING rather than a mount flag (a mount flag would be dropped by `repo up` and the reconciler):
  - `rdc repo exact-browse enable <ref> [-m <machine>]`: prints the trade-off, needs `--yes` off a TTY, carries the vault password like autostart enable so renet can check it opens the repository; takes effect at the next mount, or at once if X1(b) allows.
  - `rdc repo exact-browse disable <ref>`; with `-m` and no ref, every repository on the machine (the kill switch).
  - `rdc repo exact-browse status [<ref>]`: enabled, keyActive, cryptsetupOk, and the last snapshot's listing source.
  - Docker repositories only; a cluster ref is refused with the reason, as autostart does.
- How the choice reaches renet: FunctionDefs `repository_exact_browse_enable|_disable|_disable_all|_status` (tier `provision`, status `read-only`), building `sudo renet repository exact-browse ... --json [--password-stdin]`; the renet and cli contracts regenerate.
- What persists, and where: only a root-0600 marker on the machine, `{datastore}/.credentials/exact-browse/<guid>.json` ({enabledAt, cryptsetupVersion}). Nothing in rdc config or the account server, and it is not carried by push, fork, takeover or restore: a copy on another host starts with the setting off.
- Renet when ON: `repository.Mount` sets `Device.LinkVolumeKey` only when the marker exists; `openArgs` adds the link flag; `Close` unlinks; `OpenImageReadOnly` tries the keyfile, then the keyring when marker and key are both present; the TOC predicate becomes "staged copy openable", skipping the live capture.
- Renet when OFF (the default): no marker, no link flag, a stray key is ignored and swept, and the listing is the fb9cf01 live walk.
- Disable: remove the marker, then `keyctl unlink` the key at once (the live mapping keeps its own copy); exit non-zero if the key survives.
- Journal replay for every staged listing (X6): a non-persistent dm-snapshot over the read-only crypt mapping, mounted `ro` without `noload`; the staged image is never written.

## Boxes

- [x] X1: spike on each E2E worker OS: cryptsetup version; link at open; reopen a reflink from a `logon` key; `keyctl read` refused; link without remount -- acceptance: a table appended here and a go/no-go; a `logon` no-go stops the plan for an operator ruling
    (spike run, partial; see the correction below) 2026-12-18T13:46:40Z by d778be9d: agent/plans/PLAN-backup-toc-exact-opt-in.md:79 holds the per-OS table for ubuntu-24.04, debian-13, fedora-43, oracle-10 and opensuse-16.0, go on reopen, refusal, keyring and versions; the dmsetup crypt-table reopen rc=0 and listing equal on each, wrong key refused (mount rc=32); the cryptsetup logon reopen no-go was settled by operator ruling ASKED:2026-12-18T13:28Z; log .ci/cache/drills/vm/1a4a6747-dmsetup.log
    (corrected 2026-12-18, lead d778be9d) Reopened after review f90848a8: reopen, wrong-key refusal, keyring reach and versions are proven on all five fleet images, but linking without a remount was proven on ubuntu-24.04 only; that clause is owed on debian-13, fedora-43, oracle-10 and opensuse-16.0 before this box ticks.
    (ticked) 2026-12-18T17:42:22Z by d778be9d: agent/plans/PLAN-backup-toc-exact-opt-in.md:93 records link without a remount on all five fleet images (60 of 60 checks per OS, 0 failed writes), completing the clause the earlier correction left owed; the per-OS reopen table sits under the X1 spike result section; logs .ci/cache/drills/vm/1a4a6747-dmsetup.log
- [ ] X2: rdc `repo exact-browse enable|disable|status` with the trade-off prompt, `--yes`, the cluster refusal, access tiers, CLI i18n and regenerated contracts -- acceptance: cli vitest checks dispatch and params per verb, the cluster refusal and the non-TTY refusal; contract and i18n parity gates pass
- [x] X3: renet keyring helpers, `LinkVolumeKey`, unlink on Close, the marker store, `renet repository exact-browse`, the FunctionDefs, the refusal below 2.7 -- acceptance: go tests check the flag only with a marker at >= 2.7, enable on an old cryptsetup leaves no marker, disable removes the marker, unlinks, and exits non-zero when the key survives; `GOOS=darwin go build ./cmd/renet/` rc 0
    (corrected 2026-12-18, operator ruling ASKED:2026-12-18T13:28Z, X1 spike) Link the key with `--link-vk-to-keyring @u::%logon:rediacc:vk:<guid>` and unlink it explicitly on Close (cryptsetup close leaves it). The kernel finds the key only through the caller's session keyring, so the reopen runs on a locked OS thread that joins a fresh anonymous session keyring (KEYCTL_JOIN_SESSION_KEYRING) and links `@u` into it; never link `@u` into an inherited session, and do not depend on the keyctl binary, which three fleet images lack.
    (ticked) 2026-12-20T06:34:34Z by d778be9d: landed commit:d135703d3d (the renet keyring commits, through its private/renet gitlink) and commit:57f2726719, accept rerun 2026-12-20 on 1121-1 in private/renet: go test ./pkg/luks/ -run Keyring|Version|Link|Unlink rc=0 (11 tests), go test -race ./pkg/luks/... ./pkg/credentials/... ./pkg/repository/... ./pkg/repodiff/... rc=0, go test ./cmd/renet -run ExactBrowse|Keyring rc=0, go test ./pkg/functions/... ./pkg/license/... ./pkg/i18n/... rc=0, GOOS=darwin go build ./cmd/renet/ rc=0
- [x] X4: TOC predicate and the keyring branch in `OpenImageReadOnly` -- acceptance: ON (marker and key) gives ListingSourceStaged with no live capture; OFF (no marker, even with a stray key) gives ListingSourceLiveMount as in fb9cf01; existing TOC and ColdBarrier tests pass with `-race`
    (corrected 2026-12-18, operator ruling ASKED:2026-12-18T13:28Z, X1 spike) The reopen is `losetup --read-only` on the reflink plus `dmsetup create --readonly` with a crypt table built from `cryptsetup luksDump --dump-json-metadata` (cipher, offset, iv_tweak, sector size, key size; key field `:<key_size>:logon:rediacc:vk:<guid>`; opts `0` for 512-byte or `1 sector_size:4096`; no allow_discards), torn down by `dmsetup remove` and `losetup -d`. `cryptsetup open --volume-key-keyring` refuses logon keys by design and is not used. A mount failure on this branch falls back to the live-mount listing, and X8 adds a wrong-key case.
    (ticked) 2026-12-20T06:34:05Z by d778be9d: landed commit:d135703d3d and commit:57f2726719, accept rerun 2026-12-20 on 1121-1 in private/renet: go test -race -count=1 ./cmd/renet -run TestSnapshotTOC|TestColdBarrier|TestStagedToc|TestCaptureSnapshotTOC|TestTocKey rc=0 (42 passed, 3 root-only skipped, ON test TestSnapshotTOCExactBrowseOnSealsTheStagedListing and OFF test TestSnapshotTOCExactBrowseOffIgnoresAStrayKey pass), go test -race ./pkg/repodiff/... rc=0
- [x] X5: reconciler sweep removes `rediacc:vk:*` keys with no mapper or no marker -- acceptance: unit test: an orphan and a marker-less key are unlinked, a live opted-in key is kept
    (ticked) 2026-12-19T18:14:39Z by d778be9d: box judge tick: landed commit:d135703d3d70; 3/3 clause(s) met; accept: none
- [x] X6: replayed staged listing (fixes Finding 3, autostart included; can land first) -- acceptance: root test tier: a journal-only change is missing from the `noload` listing and present in the replayed one; the staged file's sha256 is unchanged
    (ticked) 2026-11-27T07:17:50Z by d778be9d: renet 79161a72 via 6acf921fc0; sudo go test ./pkg/repodiff/... ./cmd/renet -run Toc rc 0 (root test PASS), replay disabled rc 1; golangci-lint rc 0
- [ ] X7: docs in cli-application.md and rdc-cheat-sheet.md: the verbs, off by default, the opt-in threat model with the lockdown warning, how to turn it off and confirm the key is gone, cryptsetup >= 2.7 -- acceptance: www docs, tutorial-parity and CLI-reference gates pass
- [ ] X8: fleet e2e in 25-backup-chunk-store.test.ts with a password-mounted repository, autostart off, a writer loop running -- acceptance: ON, after enable and a remount, hot then cold snapshots give a `browse --at --json` equal to a restored, replayed mount of the same snapshot in names, sizes and mtimes, listingSource "staged"; OFF (default and after disable), listingSource "live-mount", status keyActive=false, `keyctl search @u logon rediacc:vk:<guid>` fails; the OFF run with the writer loop shows the listings differ (proves the test can fail)
- [x] LP-bench [live] Fresh bench receipt (PLAN-tested-on-bench ruling 3): deploy this branch to bench with deploy_bench, then record and tick through worklist.py --live-proof.
  - Accept: `live-proof bench account-smoke`
    (ticked) 2026-10-30T06:16:08Z by d778be9d: live-proof lp-076c620439de bench account-smoke rc=0 v=b0ffdd76-1edb-40a0-9517-ed940f8b3981
- [x] LP-hostinger [live] Fresh hostinger receipt through --config eu-bench (PLAN-tested-on-bench ruling 3), after a VERIFIED npm run vm:check -- --changed on the same tree; ASK the operator first, because provisioning a branch renet restarts the router and daemons.
  - Accept: `live-proof hostinger renet-live`
    (ticked) 2026-11-11T06:35:07Z by d778be9d: live-proof lp-004c72a1edfc hostinger renet-live rc=0 v=renet@sha256:4d1c0da322ddbdc4fce38739cc289d54468efcc333fbb4bc13e85cfc9377be13


## X1 spike result (2026-12-18)

Operator ruling ASKED:2026-12-18T13:28Z chose the kernel route after a Fable consult; option (A)'s `cryptsetup open --volume-key-keyring` reopen is a no-go by design (cryptsetup needs a user-space-readable key to verify the digest), so the reopen moves to a device-mapper crypt table that names the `logon` key directly. Logs: `.ci/cache/drills/vm/1a4a6747.log`, `.ci/cache/drills/vm/1a4a6747-dmsetup.log`.

| OS | kernel | cryptsetup | reopen via dmsetup, listing equal | wrong or absent key refused | key found from a fresh sudo shell and a systemd unit |
|---|---|---|---|---|---|
| ubuntu-24.04 | 6.8.0-139 | 2.7.0 | go | go | go with a joined session keyring linking @u |
| debian-13 | 6.12.122 | 2.7.5 | go | go | go with a joined session keyring linking @u |
| fedora-43 | 6.17.1 | 2.8.7 | go | go | go with a joined session keyring linking @u |
| oracle-10 | 6.12.0 UEK | 2.8.6 | go | go | go with a joined session keyring linking @u |
| opensuse-16.0 | 6.12.0 | 2.8.4 | go | go | go with a joined session keyring linking @u |

Go: every point passes on the five fleet images; `keyctl read` and `keyctl pipe` stay refused on all of them. Linking without a remount was proven on Ubuntu only.

Link without a remount, 2026-12-18 round 2 (log `.ci/cache/drills/vm/1a4a6747-dmsetup.log`, ROUND 2 section): on ubuntu-24.04, debian-13, fedora-43, oracle-10 and opensuse-16.0, a mounted LUKS2 volume took `luksSuspend` then `luksResume --link-vk-to-keyring @u::%logon:rediacc:vk:<guid>` with a writer loop running: 60 of 60 checks per OS, zero failed writes, the mount and data intact, the linked key found and unreadable, a reflink reopen through it matching the live listing, and the unlink refusing a later reopen. The pause is 0.04 to 1.1 s with pbkdf2 and 1.8 to 6.9 s with argon2id on loaded 2-vCPU VMs. A wrong password after `luksSuspend` leaves the device suspended until a correct resume, which X3 must guard.

## Rollback

- Per repository or machine: `rdc repo exact-browse disable <ref>` or `-m <machine>` removes the marker and evicts the key at once; snapshots go back to the live listing, which browse-at already reports.
- Full: revert the renet and cli commits and bump the console pointer; leftover markers are then ignored and keys go at the next unmount, sweep or reboot (by hand: `keyctl unlink %logon:rediacc:vk:<guid> @u`). The TOC wire format and account routes do not change, so old and new snapshots stay browsable and restore is unaffected.
