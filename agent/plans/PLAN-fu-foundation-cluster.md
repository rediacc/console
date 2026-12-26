# PLAN: Fork-upgrades foundation, clusters: image inventory, fork role from state, CronJob suspension, egress-deny policy, cluster result producer

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes
Priority: P1 -- F40 keeps the cluster foundation in the same wave as the Docker one and never behind it; the cluster rollout rehearsal (PLAN-fu-cluster-rehearsal KR1) waits on FC2, FC3 and FC4
Concurrency: parallel -- FC2 and FC3 start when PLAN-fu-security-now FS6 is ticked; FC1 starts when PLAN-fu-detection DT5 is ticked; FC4 when PLAN-fu-foundation FD15 is ticked. One lease at a time per file: private/renet/pkg/inventory/** DT5, DT8, then FC1 (kube.go only); private/renet/pkg/changeresult/** FD15, then FC4 (kube.go only); private/renet/pkg/reporuntime/kube.go is FS6 only, and FC3 edits kube_templates.go alone.
Owns: agent/plans/PLAN-fu-foundation-cluster.md, private/renet/cmd/renet/repository_fork_kube.go, private/renet/cmd/renet/repository_fork_kube_test.go, private/renet/pkg/kube/distro/prepfork.go, private/renet/pkg/kube/distro/prepfork_test.go, private/renet/pkg/reporuntime/kube_templates.go, private/renet/pkg/reporuntime/kube_templates_test.go, private/renet/pkg/inventory/kube.go, private/renet/pkg/inventory/kube_test.go, private/renet/pkg/changeresult/kube.go, private/renet/pkg/changeresult/kube_test.go
Live-Proof: hostinger -- renet served code changes (renet-live); the cluster proof is FCL1 on the KVM fleet

## Rulings

Every ruling lives in agent/programs/fork-upgrades/package/DECISIONS.md (later rows supersede earlier ones); this plan references them and does not restate them.

- F40: detection and this cluster foundation sit in the foundation wave as their own plan, so the Docker plan cannot hold it, and the cluster rollout rehearsal must never slip behind the Docker rehearsal; unattended applies on clusters are out of scope.
- F15: the ground is prepared before any rehearsal or apply box ships.
- F8': seal by effects; for a fork namespace that means egress none after pull (FC3) and schedulers and workers parked from renet state (FC2).
- F22: an unknown host is refused, which on a cluster is the egress-deny policy of FC3.
- F38 and F29 rule 7, I3, I5, I6, F36 and F37 are carried by PLAN-fu-foundation.md; nothing in this plan needs them beyond the FD15 result format FC4 produces for.
- D3: per-step commits kept with the result for the retention period; FC4 writes their references in the FD15 format.

This file is public: defect ids and file:line only, never trigger-level detail.

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- The per-namespace NetworkPolicy set is ingress only: `renderNetworkPolicies` (private/renet/pkg/reporuntime/kube_templates.go:53-57) states that egress stays open by design, and each policy carries `policyTypes: [Ingress]` (:68, :80, :94).
- The fork role of a kube fork is a flag in the fork's own `.rediacc.json`: `markKubeForkConfig` (private/renet/cmd/renet/repository_fork_kube.go:151-161) sets `is_fork`, read by the runtime dispatch (`applyForkRole`, :81-82); nothing in repository_fork_kube.go or private/renet/pkg/kube/distro/prepfork.go suspends a CronJob or scales a worker down.
- The k3s distro writes the admin kubeconfig (private/renet/pkg/kube/distro/k3s.go:158-160), which a kube repo's lifecycle receives today; PLAN-fu-security-now FS6 scopes that credential before FC2 and FC3 start.
- No `private/renet/pkg/inventory` (PLAN-fu-detection DT5 creates it) or `private/renet/pkg/changeresult` (PLAN-fu-foundation FD15 creates it) exists today.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

For every writer box the failing test and its fix land in one commit, with the red run quoted in the commit body; no red-only commit is pushed.

- [x] FC1 [writer] Image inventory from pod image ids.
  Depends on: PLAN-fu-detection.md#DT5.
  Owns: private/renet/pkg/inventory/kube.go (new). Tests first: a fixture pod list yields no inventory today.
  Accept: `cd private/renet && go test ./pkg/inventory/...` rc 0
    (ticked) 2026-12-07T17:57:24Z by d778be9d: box judge tick: landed commit:964b1acb4678 commit:549f3c657d07 commit:20e9c33610a6; 4/4 clause(s) met; accept: 1 command(s) rc 0
- [x] FC2 [writer] Fork role from renet state rather than the fork's own file (private/renet/cmd/renet/repository_fork_kube.go:151-161); CronJob suspension and worker scale-down in fork namespaces.
  Depends on: PLAN-fu-security-now.md#FS6.
  Owns: private/renet/cmd/renet/repository_fork_kube.go, private/renet/pkg/kube/distro/prepfork.go. Tests first: a fork CronJob stays unsuspended today.
  Accept: `cd private/renet && go test ./cmd/renet/ -run 'ForkKube' && go test ./pkg/kube/...` rc 0
    (ticked) 2026-12-09T22:09:34Z by d778be9d: landed in renet e7233404 inside console gitlink a7b50c7b6e; accept go test ./cmd/renet/ -run ForkKube and ./pkg/kube/... rc=0 commit:a7b50c7b6e
- [x] FC3 [writer] Egress-deny NetworkPolicy for fork namespaces (private/renet/pkg/reporuntime/kube_templates.go:53-57).
  Depends on: PLAN-fu-security-now.md#FS6.
  Owns: private/renet/pkg/reporuntime/kube_templates.go. Tests first: the rendered templates lack the policy today.
  Accept: `cd private/renet && go test ./pkg/reporuntime/...` rc 0
    (ticked) 2026-12-07T22:49:02Z by d778be9d: box judge tick: landed commit:abfe9700ba9d commit:bdd3884deed4 commit:8c992bb936e1; 3/3 clause(s) met; accept: 1 command(s) rc 0
- [x] FC4 [writer] Cluster producer for the result format.
  Depends on: PLAN-fu-foundation.md#FD15.
  Owns: private/renet/pkg/changeresult/kube.go (new). Tests first: a golden for a cluster result fails until the producer exists.
  Accept: `cd private/renet && go test ./pkg/changeresult/...` rc 0
    (ticked) 2026-12-07T17:57:18Z by d778be9d: box judge tick: landed commit:964b1acb4678 commit:549f3c657d07 commit:20e9c33610a6; 4/4 clause(s) met; accept: 1 command(s) rc 0
- [x] FCV1 [live] renet vm:check.
  Depends on: FC1, FC2, FC3, FC4.
  Accept: `npm run vm:check -- --changed` rc 0 with a VERIFIED receipt
    (ticked) 2026-12-21T03:41:14Z by d778be9d: npm run vm:check -- --changed VERIFIED rc=0 at commit 3b01d0c00c, renet gitlink at that commit, 282 assertions 0 failed; the changed-surface vm:check ran the account and renet phases and was VERIFIED
- [ ] FCL1 [live] KVM fleet: egress-deny including same-node host traffic, test 6 of agent/programs/fork-upgrades/package/02-review-r4.md section 4. No check id exists.
  Depends on: FCV1.
  Accept: suite 15 rc 0 on the KVM fleet (e2e-local recipe), its egress-deny case included
- [x] LP-hostinger [live] The built renet runs on hostinger.
  Depends on: FCV1.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-14T20:45:54Z by d778be9d: live-proof lp-c4e68f861939 VERIFIED hostinger renet-live rc=0 at proof snapshot 11a6d53ec83f

## Risks

- **Two plans share two package directories.** private/renet/pkg/inventory and private/renet/pkg/changeresult belong to PLAN-fu-detection and PLAN-fu-foundation; this plan adds one kube.go file in each, after the box that creates the package.
- **FCL1 has no live check id.** Its evidence is the suite 15 run, recorded on the box until a check id exists in .ci/config/proof-tiers.json.
