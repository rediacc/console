# PLAN: Cluster rollout rehearsal (F40); never the basis for a standing approval

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes; no edge names a Docker live box, so this plan cannot slip behind the Docker rehearsal (F40)
Priority: P2 -- F40 puts the cluster rollout rehearsal in the same wave as the Docker rehearsal; it carries no live security gap, so it ranks below the security and foundation plans
Concurrency: parallel -- KR1, then KR2, then KRV1; no edge names a Docker live box so it never slips behind Docker (F40). One lease at a time per file: private/renet/pkg/rehearse/** PLAN-fu-rehearsal RH3, RH4, RH5, RH9, then KR1 (kube/ only).
Owns: agent/plans/PLAN-fu-cluster-rehearsal.md, private/renet/cmd/renet/repository_rehearse_kube.go (new), private/renet/cmd/renet/repository_rehearse_kube_test.go (new), private/renet/pkg/rehearse/kube/** (new), packages/cli/src/services/repo/rehearse-kube.ts (new), packages/cli/src/services/repo/__tests__/rehearse-kube.test.ts (new)
Live-Proof: hostinger -- renet served code (renet-live on hostinger); the cluster proof on the KVM fleet is KRL1

## Rulings

Every ruling lives in agent/programs/fork-upgrades/package/DECISIONS.md (later rows supersede earlier ones); this plan references them and does not restate them.

- F40: the cluster rollout rehearsal is its own plan in the same wave as the Docker rehearsal and must never slip behind it; approved cluster applies come one wave later and unattended applies on clusters are out of scope. A cluster rehearsal result is therefore never the basis for a standing approval (F9' and F19' apply to Docker repos only).
- F1': a rehearsal is one renet verb run as a detached machine job; KR1 is its kube form (agent/programs/fork-upgrades/package/02-review-r4.md:159).
- I6: no box here carries a new signature, so nothing waits on PLAN-post-quantum PQ2 directly.
- I8: the header carries no-dep; every edge sits on a box.

This file is public: defect ids and file:line only, never trigger-level detail.

## Context

Every line below was re-read in /home/developer/console on 2026-12-07. The Kubernetes waves are agent/programs/fork-upgrades/package/02-review-r4.md section 3 (d).

- `rehearseCluster` (packages/cli/src/services/cluster/cluster-fork.ts:379) boots a throwaway fork of the whole cluster, health-gates it and discards it; the gate is `clusterHealthGate` (:326), which waits only for the distro control plane's /readyz healthcheck (:322). Nothing compares a workload's rollout, readiness or restarts with a control, so a failed image rollout inside a namespace reads as a pass.
- That path rehearses a whole cluster; no verb rehearses one kube repo's image change in its namespace, which is what KR1 adds beside the Docker verb of PLAN-fu-rehearsal RH3.
- No `private/renet/cmd/renet/repository_rehearse_kube.go`, `private/renet/pkg/rehearse/kube` or `packages/cli/src/services/repo/rehearse-kube.ts` exists today.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

For every writer box the failing test and its fix land in one commit, with the red run quoted in the commit body; no red-only commit is pushed.

- [x] KR1 [writer] Fork the namespace, apply the image change, wait for the rollout, compare readiness and restarts with a control fork, discard both; today only /readyz is checked (packages/cli/src/services/cluster/cluster-fork.ts:322-326).
  Depends on: PLAN-fu-rehearsal.md#RH1, PLAN-fu-foundation-cluster.md#FC2, PLAN-fu-foundation-cluster.md#FC3, PLAN-fu-foundation-cluster.md#FC4.
  Owns: private/renet/cmd/renet/repository_rehearse_kube.go (new), private/renet/cmd/renet/repository_rehearse_kube_test.go (new), private/renet/pkg/rehearse/kube/** (new). Tests first: a failed rollout is reported as passed. Accept: `cd private/renet && go test ./pkg/rehearse/... && go test ./cmd/renet/ -run 'RehearseKube'` rc 0
    (ticked) 2026-12-10T01:45:04Z by d778be9d: landed as renet 14c9b87b in gitlink 5c7e825ba4; go test ./pkg/rehearse/... rc=0 and go test ./cmd/renet/ -run RehearseKube rc=0 commit:5c7e825ba4
- [ ] KR2 [writer] CLI dispatch of `rdc repo rehearse` for kube repos.
  Depends on: KR1, PLAN-fu-rehearsal.md#RH10.
  Owns: packages/cli/src/services/repo/rehearse-kube.ts (new), packages/cli/src/services/repo/__tests__/rehearse-kube.test.ts (new). Tests first: a kube repo is refused. Accept: `cd packages/cli && npx vitest run src/services/repo` rc 0
- [ ] KRV1 [live] renet vm:check.
  Depends on: KR1, KR2.
  Owns: none. Accept: `npm run vm:check -- --changed` rc 0 with a VERIFIED receipt
- [ ] KRL1 [live] KVM fleet: a rollout rehearsal of a stateless and of a single-volume kube repo, each with a planted failing image that is reported as failed. No check id exists.
  Depends on: KRV1, PLAN-fu-foundation-cluster.md#FCL1.
  Accept: evidence recorded on this box: each repo, the rehearsal job id, the rollout verdict against the control and the planted-failure verdict
- [x] LP-hostinger [live] The built renet runs on hostinger.
  Depends on: KRV1.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-14T20:45:50Z by d778be9d: live-proof lp-c17ff4f55a00 VERIFIED hostinger renet-live rc=0 at proof snapshot 11a6d53ec83f

## Risks

- **KR1 waits on the cluster foundation.** PLAN-fu-foundation-cluster FC2, FC3 and FC4 give the namespace-scoped credential, the egress-deny seal and the new runtime file; KRL1 also waits on FCL1.
- **KR2 shares the verb with the Docker plan.** It needs PLAN-fu-rehearsal RH10's `rdc repo rehearse`, a writer box, never a Docker live box.
- **KRL1 has no live check id.** Its evidence is recorded on the box until a check id exists in .ci/config/proof-tiers.json.
