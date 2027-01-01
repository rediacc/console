# Wave-2 ledger — findings, rulings, and carried items (2026-07-16)

The durable record of the wave that drove the 0707-1 stack toward green after the P4 gate. Same contract as `12-carried-debt.md`: debt that lives only in a session's context is amnesia with a countdown. Where an item is DONE it is recorded so it is not re-litigated; where it is OPEN it carries an owner-phase. Bug numbering continues the program ledger.

## Closed this wave (recorded so the fixes are not re-derived)

### #29 — CLOSED at root. The invisible holder was a private mount namespace
The program-long "open dm device with no userspace owner" was a workload pod's process (`tail -f /dev/null`) orphaned to init when `kube uninstall` killed its containerd-shim but not the container. Its private mount namespace kept the pod's overlay rootfs and `/etc/hosts`-class binds mounted off the fork's dm device: open count 1, no host mount, no fd, no sysfs holder — every probe
the program ever ran looked only in the host namespace. Root-caused live in suite 17 test 5 the moment the fork discard was un-muffled (`2>/dev/null; true` had hidden the failure on every prior run; the failure then surfaced three tests away at the group-snapshot delete). Fix (renet `cd414b3`): `ScanNamespaceHolders` (path AND device matched anywhere in the mountinfo line; the
ns/mnt-differs discriminator is what keeps scope sane — during teardown every HOST process legitimately shows the target), k3s-killall semantics in `kube uninstall`, namespace-aware holder probes everywhere (the class-d verdict is structurally unutterable without the scan having run), destructive arms kill scoped holders and retry once, non-destructive arms name-and-refuse.
Live-verified against the actual orphan. Suites 16 (12/12) and 17 (7/7) green — **B3 discharged**.

### #30 — guard fixed: it keyed on a condition type no API server emits
The finalize guard required `NamespaceContentRemoved=True`; real controllers emit `NamespaceContentRemaining` (inverted polarity). The guard failed SAFE forever, exactly as its own comment predicted, and the raw-conditions log built for that moment caught it. Predicate now reads the real types (+ `NamespaceDeletionContentFailure!=True`, absent-condition refuses); the firing unit
fixture is the VERBATIM live dump (renet `8073d0b`). A mock cannot prove its own fidelity — the cluster's actual words are the fixture now.

### Quiesce scoped to fork paths (supersedes the blanket 6ac94e9 flush)
`SnapshotCreate`/`groupSnapCreate` take an explicit `quiesce` opt-in (renet `bce165d`); the bare snapshot verbs returned to their documented crash-consistent contract (the spec/12 REFUTED ruling stands); cluster fork passes `quiesce: true` (#440 one-rule: a fork carries what you just wrote), with inner repo filesystems flushed FIRST (the wave-1 round-20 gap). The test-mode
dispatcher lost `--quiesce` (its FOURTH lost flag — carry-in 10's derive-from-registry fix remains open) and was patched (`5a8bdb3`).

### Detach fail-loud + rbd rm deadline
`datastore detach` no longer warn-succeeds a failed `rbd unmap` (bounded retry, then a holder-naming probe and a HARD failure). `RBD.Remove` grants itself `LongTimeout` when the caller has no deadline — the 30s default killed a discard at 81% (the #28 "deadline that fits" class, renet `661a743`).

### Suite-17 test debts paid
Group-snapshot delete added to teardown ordering (`3c6febfd6`); the muffled fork discards asserted (`94ed1d131`). Rule reconfirmed twice in one file: **a `; true` on a step that can fail converts a product bug into an archaeology project.**

### CLI raw-key i18n gate (new, two halves, red-first)
`rdc machine status --help` printed the literal key `help.machine.containers`; no gate looked at CLI t() resolution (the www key-usage gate scans www only — spec/12 gates 10/11). New: static t()-resolution gate (prints its own coverage limit; found a second real leak, the `commands.repo.mount.*` spinner keys) + rendered-help scan over all 198 live Commander nodes (`f2f7d7fad`).
Wired into the local `ci` chain AND `check:i18n` (the Quality/i18n job's vehicle).

### Account e2e 12 reds (`account 640f1c9`)
Two root causes the briefing had as one: the injection helper needed BOTH the `audit:write` scope and the hardened envelope's required `idempotencyKey`. Console tests moved to the ref binding; the sidebar separator overflow was a real product bug (`w-auto!` specificity). The team-test overflow assert was RIGHT all along.

## Rulings recorded (implementation in flight this wave)

Derived-routing family — full design + rulings in the wave's design doc and the round log; summary: R1 migrate rewrites placement at END of phase 2 (authority transfer); R2 `:tag` migrate exits 2, multi-tag families refuse (family-loop DEFERRED on the reflink-preservation VM question; `agent/plans/PLAN-family-loop-migrate.md` carries it, and its M1 measures that question); R3 source images deleted post-phase-3 with `--keep-source` opt-out (VM-verify `repository_delete`
on an unmounted image first); R4 `classifyFamilyPlacement` gains the observed-on-declared-PLUS-others duplicate conflict; R5 `--accept-observed` scoped to unambiguous machine-arm drift; R6 verifyMount = GUID-presence probe injected once in `resolveRepoRef`, fail-open on probe infrastructure failure. Note for the record: BOTH new flags stale `check:ci-command-tree` AND
`check:ci-cli-contract` — the "flags need no gate" assumption is wrong; the tree carries per-leaf options.

## OPEN — carried forward with owners

1. **Replicate set-name slug aliasing (new, found by config-shape review).**
`replicaSetNameFor` slugs `:` to `-`, so fork `shop:test` and a repo literally named `shop-test` produce the SAME set name (`shop-test-replicas`) and the same datastore fork tags. Repo names allow `-`, so it is reachable. Candidates: create-time refusal (names that collide with a sibling's slug) or a collision-proof separator. Fold into the **B1 live window** (replicate has never
run live; its name handling is code-reading, not evidence). Owner: B1 campaign.
2. **B1 (exit blocker, unchanged):** `repo replicate`, `cluster rehearse`, release
ladder — zero live executions. The slug edge above and the `state.replicaSets` lifecycle (refresh discard+re-fork under the same tag; remove cleans forks, labels, snapshot, state) are the specific things the live window must prove.
3. **Test-mode dispatcher flag drift (carry-in 10, now 4 instances):** derive the
dispatcher's flags from the bridge ParamDef registry so the class dies. Owner: P5.
4. **Suite 16 optional cleanup:** replace its test-side `sync` workaround with
`quiesce: true` on the group-snap call, proving the product mechanism in both suites. Owner: P5/P6 (low risk, do with the next suite-16 edit).
5. **Renet i18n baseline growth this wave:** +14 entries (7 detach/probe, 7 namespace
holders), all internal-error/probe class, attributable per commit. Fold into the standing 41-string P5 item's resolution (catalogue-vs-baseline teaching gate).
6. **`machine remove` dangling placement:** removing a machine leaves
`placement: {machine: <gone>}` families dangling; later verbs fail with a bare "machine not found" instead of a teaching error, and reconcile cannot auto-repair (declared placements are never auto-edited). Wants a refusal-or-teach at remove time. Owner: P5 (small).
7. **Orphan i18n key `commands.repo.migrate.optionFrom`** (the deleted `--from`) — and
siblings of its class are invisible to every gate (the CLI orphan-key direction is spec/12 gate #10's known blind spot; the new static gate checks call-site→key, not key→call-site). Either extend the static gate with an orphan direction (respecting dynamic-key humility) or sweep with the routing-impl key work. Owner: P5.
8. **WSL2 fleet fatigue (operational note):** back-to-back `ops up --force` cycles
drive ceph into `HEALTH_WARN: slow BlueStore ops`; the harness health gate then times out (~345s) on an otherwise healthy cluster, and the warning can persist while a write-path probe succeeds. Practice: after a force-reset, let the host settle or gate on the write-path probe rather than HEALTH_OK. Not a product bug.
9. **Vite audit time bomb:** GHSA-fx2h-pf6j-xcff's fix published 2026-07-16;
freshness-deferred until 2026-07-17 UTC, then DEMANDED. Bump rides the push.
10. **www Italian accent fix: LANDED ON THIS STACK** (20d9ae250) by operator ruling
    2026-07-16, superseding spec/12's separate-PR note. The verify-don't-churn method
    survived intact (the `unita` false-positive control held).
11. **Deferred by standing rulings, unchanged from spec/12:** the family-loop migrate
    (reflink question; entry point `agent/plans/PLAN-family-loop-migrate.md`, whose M1 measurement answers it), #84 PSA/seccomp decision, the 188-command tutorial re-record debt,
    P7's docs rewrite baselines. The #87 CSI staging redesign has since landed as #98, and
    the #86 worker-node mint is carried by `agent/plans/PLAN-csi-staging-redesign.md`.

12. **Migrate's phase-1 delta base outlives its own prune (found during the routing
    live-verification).** After a clean `repo migrate`, the temporary phase-1 base
    image (a distinct GUID, unmounted) survived on BOTH machines despite
    `retainBasePrune` — pre-existing lifecycle, not the wave's R3 change (which
    deletes the MIGRATED repo's images and verified live). `machine prune` sweeps it;
    the prune-at-cutover should be made to actually fire. Owner: P5.

13. **Local-vs-CI coverage map (2026-07-16 sweep; full report in the wave round log).**
    Dark suites: 12a/12b/12d and 13b exist but NO CI project glob selects them — and the
    `12-*` project is satisfied by an EMPTY stub (`12-full-integration.test.ts`,
    `export {}`) that always passes: a vacuous project standing in front of three real
    suites. Suite 20 (image-build) is in no workflow. `packages/e2e-tests`' own vitest
    units and renet's `root`-tagged tests execute nowhere. `check-e2e-coverage` counts a
    bridge verb covered if its name appears ANYWHERE in e2e sources, dead suites
    included. The two-VM CLI migrate routing scenario is unit-mocked only. CORRECTION to
    spec/12: "CSI has zero e2e" is STALE — kube suites 15/16/17 smoke-cover CSI
    provisioning/units; the structural half (no gate can DEMAND it) still stands.
    Owner: this wave for the glob/stub/vitest wiring (after the dark suites prove out
    locally); P5 for the coverage-gate hardening and the migrate e2e suite.

## B1 live-window finds (2026-07-16, feature-breaking never-run defects)

The exit-blocker campaign turned three arms' first-ever executions into fixes:

- **#92** — the R6 presence probe (repo-mount-check) rides docker-only repository_list, so
it structurally can't see a kube repo and false-refused EVERY mutating verb on a cluster-placed repo (exit 12). Answered the routing-design doc's open question #2 in the negative. Fixed (91c4859db): datastore arm passes verification to dispatch; machine arm keeps the probe; a datastore-aware presence verb is the follow-up.
- **#93** — replicate was name-based while kube storage is GUID-based (#83); volumes_open
stat'd a nonexistent repos/<name>, aborting every replicate on a real repo. Fixed (a6b4831f6): storage speaks GUID (volumes_open + PV paths), k8s objects speak name.
- **#94** — CSI object names composed the fork ref's `:` raw; kubectl rejects it. Fixed
(renet 7ea35cc): DSSlug at each composition site; parameters.datastore stays raw.
- **#95 (OPEN, dispatched)** — `replicate remove` is a false success: EXIT 0 + state
forgotten while StatefulSet/services/pods/forks/dm-devices/label all survive (swallowed EBUSY on a still-running pod + an unverified overlay delete). Ruled verify-then-report (the #43 principle); renet-rulings implementing after #93/#94.
- **#41 DISCHARGED live** — replicate refresh completes (evict-and-hold) and advances data
point-in-time; previously deferred as feature-breaking. **#85 confirmed live** (2-OSD HEALTH_OK). Leg-2 create/status/refresh PASS; remove blocked on #95.

TWO adjacent same-class sites flagged by the #93/#94 fix, awaiting their own rulings:
- `kube_templates.go` composes storageClassName+label from `h.Datastore` — `repo up` on a
FORK datastore (rehearse world) hits #94's illegal-name class.
- `reporuntime_dispatch.go:83` sets the k8s namespace from the GUID-name (#83) — a possible
`repo up` #93-class tension ("k8s objects speak name" vs a GUID namespace). Needs a live check on the repo-up path (B1's primary namespace was rig-applied, not repo-up-created).

## B1 window CLOSED (2026-07-16 late) — verdicts and residuals

Full transcript: reports/b1-live-window.md. Teardown zero-residue, base fleet intact.

| Feature | Verdict |
|---|---|
| repo replicate create/status/refresh | **PASS on the clean product path** (post-#93/#94). **#41 DISCHARGED live**: refresh completes via evict-and-hold, advances replicas to the new point-in-time, zero busy-detach |
| replicate remove | #95 reproduced live (false success with full residue); fix landed in-tree same evening (ce57b26fe, unit-proven with mutation controls). LIVE re-validation of the fixed remove rides the next window / suite-24 work |
| cluster rehearse | **BLOCKED (environment, not product)**: fork-dest-prep needs ceph-common+sqlite3; the WSL2 host's apt is offline. Sub-results PASS: refusal-before-mutation, bared-dest guard, **#44 catch fix CONFIRMED** (failure cleanup dispatched to the real dest machine). The fork/PKI/health/discard/#43 legs remain unexercised — re-run on a box with network or pre-staged packages |
| canary + rung 0 | CLI/data-plane PASS (undo group snaps retained, overlay, annotations, ROLE=canary, weight flip, remove). **#42 remains OPEN, now precisely scoped**: no rediacc-router process runs on cluster nodes, AND the router's discovery glob (/mnt/rediacc/mounts/*) predates the named-datastore layout (/mnt/rediacc-ds/*) — so nothing consumes the annotations and no split exists to measure. Fix = both halves; needs a ruling on WHO starts the router on cluster nodes (kube install fold?) |
| slug aliasing | Latent, NOT reachable: `repo fork` is docker-only (the F1/CT-11 carry-in), so a kube fork ref can't exist yet. RULING RECOMMENDED: land the create-time slug-collision refusal BEFORE any kube-aware repo fork |

Bonus confirmations: #85 (2-OSD HEALTH_OK @6s), #44. Minor items filed: repo-fork kube error text, a swallowed replica kube_apply error, undo group-snaps invisible to the per-image snapshot list, replicate-right-after-create wants a sync.

B1 exit-criterion accounting (09 §2 item 1): replicate transcript DONE; canary/rung-0 transcript DONE except the split measurement (#42); rehearse transcript NOT DONE (env-blocked). B1 is materially discharged for the features that could run, with two named residuals carrying owners: #42 (product, ruling needed) and the rehearse re-run (environment).

14. **#96 — zot's on-demand sync SERVES manifest-list images but fails to COMMIT them
    ("invalid manifest content", zot v2, observed live for k3s's own images e.g.
    rancher/mirrored-coredns-coredns and for busybox).** The pull-through cache
    therefore doesn't CACHE a broad image class — every such pull re-fetches upstream,
    defeating the cache's fork/migrate purpose (04 §7b). Also observed: the config
    dist-spec 1.1.0-vs-1.1.1 warning; a zot version bump or config fix is the likely
    shape. Found by suite 15's through-pull assert refusing to go green (six honest
    reds, four distinct causes: fleet-cached image, PSA enforcement, a
    service-name-as-path typo, and the half-connected wire — kube install's
    --registries-yaml defaulted empty, fixed as renet 79d07b5). Two evidence channels
    were tried and are INVALID — recorded so nobody resurrects them: the blob store
    (#96 means committed state never appears for manifest lists) and the zot journal
    (renet configures zot at log level "warn", pkg/kube/registry/zot.go — a successful
    serve logs NOTHING; only failing syncs appear, so journal silence proved nothing
    for two runs). The suite's assert now proves the two halves deterministically:
    containerd's generated config names the mirror endpoint, and zot serves the probe
    manifest over that endpoint (HTTP 200); the catalog commit is logged
    informationally as #96's tripwire. Live escalation of #96's severity: the serve
    path can HANG — an on-demand manifest GET for library/busybox blocked
    indefinitely (360s, curl killed by the test timeout) while k3s certs.d wiring was
    proven correct and containerd's pulls succeeded via upstream fallback, and the
    journal simultaneously showed "unauthorized access. check credentials" on zot's
    upstream digest checks. So the cache today is a NO-OP with a working fallback,
    not a partial cache. The suite asserts wiring hard, and runs serve+catalog as
    bounded LOUD tripwires to flip into asserts when #96 lands. Storage-commit and
    the hang are #96's own item. Owner: P5.
    Related footgun, same owner: the e2e setup's renet redeploy skips on VERSION
    equality (0.0.0-dev == 0.0.0-dev) so dev binaries never refresh — checksum compare.

15. **#97 — CSI CreateSnapshot (and the PVC-clone arm) reflink a LIVE mounted volume
    with no flush**: a write completed seconds before the snapshot exists only in page
    cache, so the restored PVC comes back without it — found live by suite 15's
    point-in-time assert (the restored marker read EMPTY), the first execution of the
    restore path since B2's timing-lucky battery. spec 09's "restore proven
    point-in-time" claim held by luck, not construction. Ruling: the #440 one-rule
    doctrine — a capture that feeds restore/clone carries fork semantics; syncfs the
    volume's mountpoint before the reflink, fail-soft (crash-consistent on flush
    failure, loudly). Fix in flight (fix-97). Owner: this wave.

16. **#98 — the CSI canonical device mount made NodeUnstage permanently unreachable;
    §5 REVERSED to stage-directly + canonical symlink (fixed this wave).** The
    original §5 ruling (canonical mount as source of truth, kubelet staging as a
    bind view) collided with kubelet's GetDeviceMountRefs safety check: it refuses
    to issue NodeUnstageVolume while the staged device is mounted anywhere besides
    globalmount, so the canonical mount blocked unstage FOREVER (2m2s backoff;
    driver's journal never even received the call). Downstream, DeleteVolume kept
    correctly refusing ("still staged/open"), the dm-crypt+loop stack stranded, and
    the datastore could never detach. Suite 15's teardown had been a retry-lottery:
    `repository down`'s CT-07 sweep stripped the canonical mount out-of-band and
    teardown went green only when a kubelet retry landed in the ~25s window before
    csi-node-down (runs 9/10/13 won; 14/15 lost — three orphaned pvc stacks
    autopsied live). Fix: NodeStage mounts the LUKS filesystem DIRECTLY at
    kubelet's staging path (one mount per staged device) and leaves the canonical
    path as a symlink; NodeUnstage tears down the staging mount and removes the
    symlink. For k8s-owned volumes the node's mount tree belongs to kubelet.
    Spec 09 §5 + §10 rewritten. The suite's detach polls stay: unstage is
    asynchronous by design (pod deletion returns before volume teardown).

17. **#99 — `repo delete` violated the converge-to-absent doctrine on the machine
    arm (mechanism fixed this wave; command wiring pending a tree settle).**
    Delete RETAINS the config family by design ("may exist on other machines"),
    so delete-again / delete-after-manual-cleanup is a legitimate sequence — but
    the step-5 presence probe answered a definite absence with exit 12 and
    reconcile busywork. Found live by suite 23's first-ever executions (the
    archaeology also disproved two scarier theories: the listing DOES show
    unmounted repos, and no sibling-wipe exists). Ruling: #45/#95 extends to the
    machine arm for destructive verbs — `resolveMachine` gains `absentOk` and
    returns `imageAbsent` for the caller to converge on. The datastore arm's
    attach refusal is deliberately NOT softened. Suite 23's helpers still need
    the GUID-based bridge cross-check (storage speaks GUID, #93) and config-file
    placement reads (`repo list` requires -m); its `deleteAppQuietly` benefits
    from #99 directly.
