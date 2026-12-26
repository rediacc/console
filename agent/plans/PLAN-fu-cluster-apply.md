# PLAN: Cluster tapped apply; unattended cluster applies stay out of scope

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes (I8); KA1 waits on the cluster rehearsal, KA2 on the Docker apply and the renet verifier
Priority: P2 -- F40 puts the approved cluster apply one wave after the Docker apply, and it must not slip behind it
Concurrency: parallel -- KA1, then KA2, then KAV1. private/renet/pkg/apply/**: PLAN-fu-apply FA1 first; this plan writes only the kube/ folder.
Owns: agent/plans/PLAN-fu-cluster-apply.md, private/renet/pkg/apply/kube/**, private/renet/cmd/renet/repository_apply_kube.go, private/renet/cmd/renet/repository_apply_kube_test.go
Live-Proof: hostinger -- renet served code on hostinger (renet-live); the cluster proof itself is KAL1 on the KVM fleet

## Rulings

F40 (detection in the foundation wave, cluster rehearsal beside the Docker rehearsal, the approved cluster apply one wave later; unattended applies on clusters are out of scope). Only tapped applies are built here: no standing rule of PLAN-fu-apply FA3 reaches a cluster repo.

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- private/renet/pkg/apply/ does not exist yet; PLAN-fu-apply.md FA1 creates it, and this plan adds the kube/ folder only.
- The cluster runtime lives in private/renet/pkg/reporuntime/kube.go; PLAN-fu-security-now FS6 is that file's only writer, so the apply code sits in a new folder.
- The external lab proofs named by KAL1 exist as open boxes: PLAN-csi-staging-redesign.md V1 and PLAN-canary-on-clusters.md C4. Both files read `Status: proposed` while agent/plans/QUEUE.md lists them as promoted (entries 129 and 143).

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] KA1 [writer] Scale-to-zero stop and a restore of the whole snapshot set, in new private/renet/pkg/apply/kube/snapshot.go.
  Depends on: PLAN-fu-cluster-rehearsal.md#KR1.
  Owns: snapshot.go and its test. Tests first: a partial restore is reported as success. Accept: `cd private/renet && go test ./pkg/apply/...` rc 0
    (ticked) 2026-12-10T04:17:20Z by d778be9d: box judge tick: landed commit:d135e06ff195 commit:d2b896c1ee6d; 6/6 clause(s) met; accept: 1 command(s) rc 0
- [ ] KA2 [writer] Tapped apply: snapshot each volume, patch the image, wait for the rollout, restore the set on failure; the verb in new private/renet/cmd/renet/repository_apply_kube.go refuses an apply without a verified tap.
  Depends on: KA1, PLAN-fu-apply.md#FA1, PLAN-fu-approvals.md#AK3.
  Owns: new private/renet/pkg/apply/kube/run.go, repository_apply_kube.go and their tests. Tests first: an untapped apply is accepted. Accept: `cd private/renet && go test ./cmd/renet/ -run 'ApplyKube'` rc 0
- [ ] KAV1 [live] renet vm:check on the landed tree.
  Depends on: KA2.
  Owns: none. Accept: `npm run vm:check -- --changed` rc 0 with a VERIFIED receipt
- [ ] KAL1 [live] KVM fleet proof: a tapped cluster apply, then a planted rollout failure restores every volume of the set. No check id exists.
  Depends on: KAV1, PLAN-csi-staging-redesign.md#V1, PLAN-canary-on-clusters.md#C4.
  Owns: none. Accept: the fleet evidence recorded in the tick: the apply journal entry and the restored snapshot set
- [x] LP-hostinger [live] The built renet runs on hostinger; hostinger runs Docker repos only, so the receipt proves the kube apply code left Docker paths intact.
  Depends on: KAV1.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-14T22:49:19Z by d778be9d: tick-proven: live-proof lp-59aae234a243 hostinger renet-live rc=0 v=renet@sha256:25d963cac0ef76c7c7879a85520b30cf5516b2fcc46c4edd3d098ff78843b7b0

## Risks

- **Two external plans read proposed.** KAL1's edges name PLAN-csi-staging-redesign V1 and PLAN-canary-on-clusters C4, whose files still read `Status: proposed`; the lead confirms their status before KAL1 is staffed.
