# Plan queue

The ordered queue of plans the development tree works from (box L2 of agent/plans/PLAN-plan-per-pr-loop.md). Many plans are worked at once (operator ruling #48709b8c, 2026-12-05): every `## Promoted` plan with an open box is live work, <!-- scope: pr.queued-plan-start -->a plan outside `## Promoted` starts once it is promoted there<!-- /scope -->, and the PR carries whatever has landed. The first entry is the plan `.claude/hooks/post-bash/refresh_pr_body.py` writes as the PR body's `Plan:` line once; further plans are named on that line by hand, and `rediacc_hooks.plan_gate.plan_merge_refusal` refuses the merge while any named plan has an open box.

Two lists, read in this order. `## Promoted` is hand-ordered by the operator and wins; no tool adds, reorders or edits its entries; an entry leaves when its plan moves (`check_plan_folders.py --move` retires it, and check:ci-plan-record RQ-MOVED refuses an entry that points at a moved stub). `## Generated` is rendered between the markers by `.claude/hooks/stop/wl_planqueue.py` from live tracked plans with at least one open box: prerequisites first (`Depends-On:`, task refs and sub-plans like `PLAN-x.A0.md`, each prerequisite pulled ahead to the rank of what needs it), then held plans after unheld ones, prerequisites excepted, then in-progress plans before not-started ones, then operator Priority, AI Priority and path. Plans with no open box are listed under `### Not queued` with the reason, never as entries. Regenerate with `npm run check:ci-plan-record -- --update`; the same gate fails while the section is stale.

`## In flight`, between `## Settings` and `## Promoted`, says what the loop is working on now: the effective switches, every session's wind-down phase, the live branch and its PR, each plan in the live set <!-- scope: pr.plan-set -->(the PR's `Plan:` plans, every `## Promoted` plan with an open box, and their unfinished prerequisites)<!-- /scope --> with its box progress and how it joined (the `Plan:` line, the queue head, a Promoted entry, a prerequisite), the branch's epics outside that set, live writers, leased items, and the next plan with its reason. The Stop hook and the `--queue-set` and `--phase` verbs render it between its markers from runtime state; no gate compares it, and no number in it is a list entry.

The progress block directly under `## Promoted` is generated, between the `queue:progress` markers: an overall line (plans done, boxes done, percentage) and one row per entry, keyed by the entry's own number, with its done/total box ratio. The counts come from the plan files by the merge gate's rule (`rediacc_hooks.plan_gate.open_boxes`, a `Moved-To:` stub followed), which check:ci-plan-boxes holds equal to `.ci/config/plan-boxes.json`. The Stop hook re-renders it on every run, as do `--queue-set`, `--phase` and the plan verbs (`--plan-tick`, `--plan-investigate`, `--plan-compact`, `--plan-revive`); `npm run check:ci-plan-record` fails while it disagrees with the plans, and `npm run check:ci-plan-record -- --update` rewrites it. Edit the entries below the block, never the block.

Entry format: `1. agent/plans/PLAN-<slug>.md`, optionally followed by ` -- <note>`. Only numbered entries inside the two sections are read; the progress block holds table rows, never entries.

## Settings

The switchboard for the Stop hook, read by `.claude/hooks/stop/wl_planqueue.py` (`settings`). One fenced block holding one line, `effort: <level>`, with an optional ` -- <note>` carrying the operator's reason. `effort` is the only setting (agent/plans/PLAN-simple-two-tree-loop.md ruling 11): its bundle in `.claude/config/effort.json` decides the judge, the cadence, the specialist-agent hint and the agent pushback, and any other line is refused by name with the line to delete. A missing or bad `effort:` line is `on`, every check; `npm run check:ci-plan-record` names the problem. Change it with `worklist.py --queue-set <me> effort=<level> [--note "<text>"]`, then commit this file.

The levels:

- `on`: every check of the table blocks, and the judge runs in full.
- `off`: set only by `/pause` through `worklist.py --queue-set <me> effort=off -- pause: <why>`, which writes a marker; the Stop hook then exits at once and runs no check. A hand-typed `off` line has no marker and does not count.

`.claude/config/effort.json` gives every check its mark (`{"block": "on"}`, `none` or `floor`); moving a check is an edit there, which the effort-table rule of `npm run check:ci-plan-record` keeps complete. Any other word in the `effort:` line is refused with a message naming `off|on`.

No writer limit (operator ruling #3ca908ee, PLAN-unlimited-writers.md): no guard, Stop-hook check or lease-tool count caps live writers at any effort level; the harness concurrent-subagent ceiling is the only bound, and file ownership (`block_plan_concurrency`) still decides who edits what.

```stop-hook
effort: off -- pause: operator asked at 2026-12-18T07:35Z to switch the queue effort off
```

## In flight

What the loop is working on now, rendered between the markers by `.claude/hooks/stop/wl_planqueue.py` (`refresh_inflight`) on every stop and on every `worklist.py --queue-set` or `--phase`. It is runtime state: rewritten only when it changes, never compared by `npm run check:ci-plan-record`, and a committed copy is a snapshot from its commit.

<!-- queue:inflight:begin -->
- Mode: effort off; vm_legs github; judge off; cadence on; agent_hint off; agent_pushback off.
- Branch: 1121-1, PR #607 open.
- Landing tree: branch 1104-1, PR #605 merged.
- Development tree: branch 1121-1, draft PR #607 open.
- Live plans (179):
  - agent/plans/PLAN-ciquick-cpu.md -- 32 of 38 boxes ticked, the PR body's `Plan:` line
  - agent/plans/PLAN-backup-program.md -- 190 of 192 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sandbox-tenant-separation.md -- 7 of 8 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-gpu-device-grants.md -- 13 of 14 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-proxy-cd-six-targets.md -- 30 of 31 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-tested-on-bench.md -- 18 of 20 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-production-key-only.md -- 15 of 17 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-detached-jobs.md -- 33 of 41 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-backup-local-image.md -- 12 of 14 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-jobs-backup-real-machine-tests.md -- 10 of 11 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-free-license.md -- 12 of 13 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-backup-integrity.md -- 53 of 56 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-backup-critical-tier.md -- 49 of 51 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rediaccfile-unprivileged.md -- 21 of 23 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-worktree-lease.md -- 15 of 16 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-tick-tracking.md -- 13 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-renet-down-before-kill.md -- 13 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-repo-resource-limits.md -- 10 of 13 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-health-checks-local.md -- 68 of 81 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-backup-multi-target.md -- 19 of 21 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-scope-bws-signing-key-to-consuming-step.md -- 9 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-renet-docker-running-semantics.md -- 14 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-product-domain-rename.md -- 26 of 28 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-website-routing-and-mail.md -- 15 of 20 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-enterprise-isolation.md -- 28 of 34 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-vmcheck-incremental.md -- 2 of 3 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-ci-vm-image-followups.md -- 0 of 2 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-d1-scaling.md -- 24 of 31 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-experience-feedback.md -- 12 of 16 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-local-first-delivery.md -- 14 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-enterprise-tenants.md -- 33 of 47 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-onprem-relicence-inbox.md -- 12 of 13 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-d1-eu-jurisdiction.md -- 7 of 22 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-hostinger-to-bench.md -- 18 of 22 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-multi-region-bench.md -- 21 of 23 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-root-api-token.md -- 13 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-site-entry-points.md -- 10 of 11 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-root-grants.md -- 16 of 19 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-push-decoupling.md -- 21 of 23 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-stop-hook-store-status.md -- 6 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rdc-feedback.md -- 19 of 21 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-account-sidebar-redesign.md -- 13 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-email-sender-separation.md -- 16 of 18 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-pr-loop-single-source.md -- 7 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-two-track-merge-dev.md -- 41 of 44 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-simple-two-tree-loop.md -- 10 of 12 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-preview-signer.md -- 29 of 37 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-weekly-lessons.md -- 7 of 8 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-tooling-speed.md -- 7 of 8 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-tooling-code-reduction.md -- 14 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-silent-failure-sweep.md -- 9 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-console-contract-semantics.md -- 13 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-console-run-index.md -- 14 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-console-command-line.md -- 15 of 16 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-console-animations.md -- 8 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rmcp-policy-record.md -- 20 of 26 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rmcp-decide.md -- 8 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rmcp-writeback.md -- 14 of 17 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rmcp-executor-hardening.md -- 19 of 21 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rmcp-agent-grants.md -- 16 of 19 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-console-ai-providers.md -- 14 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-console-ai-credits.md -- 12 of 22 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rmcp-config-edit-removal.md -- 8 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rmcp-local-mcp.md -- 11 of 13 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rmcp-orphan-recovery.md -- 5 of 8 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-rmcp-remote-worker.md -- 19 of 27 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-forensics-capture.md -- 12 of 13 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-forensics-shipping.md -- 15 of 16 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-forensics-detection.md -- 13 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-forensics-investigation.md -- 16 of 17 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-forensics-alerts-notices.md -- 14 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-unlimited-writers.md -- 4 of 5 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-drain-throughput.md -- 9 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-native-host-rdc-feedback.md -- 8 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-host-temp-disposal.md -- 16 of 19 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-cf-token-hardening.md -- 3 of 8 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-nightly-green.md -- 12 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-backup-schedule-origin-guard.md -- 3 of 4 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-release-credits-compliance.md -- 8 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-reggate-debt-collection.md -- 9 of 11 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-retire-nightlies-and-mentions.md -- 10 of 16 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-datastore-migrate-correctness.md -- 11 of 13 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-backup-toc-exact-opt-in.md -- 3 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-vscode-browser-exposure.md -- 7 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-release-notes.md -- 10 of 13 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-pr-path-ephemeral-credentials.md -- 9 of 13 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-windows-lane.md -- 18 of 32 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-config-sealed-local.md -- 9 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-proxied-licence-tunnel-auth-fix.md -- 5 of 6 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-executor-account-routes.md -- 6 of 8 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-pricing-partner-directory.md -- 4 of 5 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-pricing-seat-repo-caps.md -- 4 of 5 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-pricing-cpu-ceiling.md -- 6 of 7 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-pricing-free-professional.md -- 4 of 5 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-pricing-billing-upgrade.md -- 7 of 8 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-pricing-coupons.md -- 4 of 5 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-pricing-public-calculator.md -- 6 of 7 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-account-api-health.md -- 9 of 12 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-cloud-inventory.md -- 19 of 30 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-preprod-simulation.md -- 8 of 11 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-ciquick-gate-contract.md -- 17 of 18 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-netaudit-cost.md -- 8 of 11 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-ui-defect-classes.md -- 16 of 17 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-cli-vocabulary.md -- 16 of 17 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-page-docs.md -- 18 of 19 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-canary-on-clusters.md -- 6 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-ai-security-fixes-mobile.md -- 56 of 61 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-config-unlock-security.md -- 62 of 70 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-agent-tree-lifecycle.md -- 6 of 7 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-legal-wording-consistency.md -- 9 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-config-editor.md -- 8 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-tutorial-recorder-licence.md -- 13 of 17 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fix-upgrade-drills-flat-daemon-bringup.md -- 1 of 2 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-ghcr-registry-cleanup.md -- 5 of 7 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-stop-hook-retro-20261117.md -- 8 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-stop-hook-retro-20261122.md -- 2 of 3 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-stop-hook-retro-20261125.md -- 5 of 6 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-stop-hook-retro-20261202.md -- 8 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-cluster-crosssite-transport.md -- 6 of 7 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-csi-staging-redesign.md -- 9 of 12 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-kubelet-cgroup-rediacc-slice.md -- 5 of 8 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-cluster-live-proofs.md -- 7 of 18 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-multicluster-local-suite.md -- 5 of 6 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-terms-region-notice.md -- 9 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-www-funnel-truthfulness.md -- 11 of 12 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-cncf-conformance.md -- 2 of 5 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-family-loop-migrate.md -- 6 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-zot-manifest-list-commit.md -- 5 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-first-release-checks.md -- 2 of 30 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-funnel-metrics.md -- 7 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-config-modes.md -- 26 of 34 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-org-security-levels.md -- 34 of 51 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-config-change-awareness.md -- 16 of 20 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-identity-sso.md -- 34 of 50 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-ui-findings-docs-proof.md -- 37 of 44 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-landing-all.md -- 14 of 15 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-proof-tree.md -- 11 of 12 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-run-animations.md -- 33 of 35 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-email-templates.md -- 8 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-box-lease-binding.md -- 8 of 11 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-settings-ui-migration.md -- 4 of 11 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-settings-ui-gates.md -- 4 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-app-chrome.md -- 7 of 9 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-chat-surface.md -- 9 of 14 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-foundation.md -- 9 of 12 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-security-first.md -- 8 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-guardrails.md -- 9 of 26 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-secrets.md -- 5 of 11 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-command-knowledge.md -- 11 of 22 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-chat-loop.md -- 6 of 20 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-gpu-check.md -- 1 of 13 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-executor-cost.md -- 8 of 24 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-onprem-ai.md -- 4 of 19 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-byo-relay.md -- 2 of 23 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-sma-content-translation.md -- 7 of 20 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-security-now.md -- 8 of 16 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-signed-updates.md -- 1 of 7 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-legal.md -- 1 of 6 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-secrets.md -- 5 of 12 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-foundation.md -- 11 of 24 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-foundation-cluster.md -- 5 of 7 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-detection.md -- 5 of 17 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-rehearsal.md -- 4 of 16 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-cluster-rehearsal.md -- 2 of 5 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-approvals.md -- 4 of 11 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-apply.md -- 2 of 14 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-surfaces.md -- 2 of 14 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-cluster-apply.md -- 2 of 5 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-fu-docs-translation.md -- 1 of 5 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-openbao-migration.md -- 2 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-local-load-github-feed.md -- 7 of 12 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-machine-access-approvals.md -- 6 of 29 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-writer-chains-and-floor.md -- 6 of 10 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-route-selftests-through-controls-lib.md -- 1 of 5 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-dora-incident-reporting.md -- 8 of 32 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-post-quantum.md -- 2 of 28 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-cli-approval-tap.md -- 11 of 19 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-free-tier-org-binding.md -- 0 of 7 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
  - agent/plans/PLAN-account-deadline-jobs.md -- 0 of 3 boxes ticked, a Promoted plan with an open box, worked beside the PR's plans
- Work outside the live plans (5 epic(s)):
  - epic 9f92c43e, plan agent/plans/PLAN-stop-hook-rulings-campaign.md, outside the set, 232 commit(s) on the branch, 0 open item(s): agent tooling: ci-trace follows any workflow, /wisdom questions the session own conduct
  - epic 79b7e92e, no plan, 4439 commit(s) on the branch, 0 open item(s): D1 scaling review fixes: sweep limits, nightly token sweeps, telemetry retention
  - epic 422370f4, no plan, 1 commit(s) on the branch, 0 open item(s): Java4Shell CVE-2026-114938 triage (hostinger + templates)
  - epic a43284ad, no plan, 2652 commit(s) on the branch, 0 open item(s): small-model-ai program: plans and program folder for small-model AI tuning, guardrails, secrets, search, GPU check, on-prem AI, BYO relay, executor cost
  - epic 7d163780, no plan, 6 commit(s) on the branch, 0 open item(s): fork-upgrades program: plans and program folder for fork-based upgrades and fixes (detection, rehearsal, apply, approvals, secrets, security now)
- Writers: 0 live (session d778be9d).
- Leased items: 133: #020d96b8 (worker:land:d778be9d-1555, d778be9d), #08f1745a (worker:land:agent-af8f9030767a95bbd, d778be9d), #09cd0f64 (worker:land:agent-a05b64294de9e67a2, d778be9d), #09f862cb (worker:land:agent-af534107275be8348, d778be9d), #0cfbb4d7 (worker:land:agent-af534107275be8348, d778be9d), #0f3f1afc (worker:land:d778be9d-1713, d778be9d), #158eb0f2 (worker:land:d778be9d-1713, d778be9d), #170f743c (worker:land:agent-a37dc1b02ff0d01bc, d778be9d), #18524e49 (worker:land:d778be9d-1555, d778be9d), #19f2a466 (worker:land:d778be9d-1712, d778be9d), #1b064512 (worker:land:d778be9d-1555, d778be9d), #20fc3068 (worker:land:agent-a090c60acb617b070, d778be9d), and 121 more.
- Next plan: agent/plans/PLAN-console-private.md, Generated entry 1 (every Promoted plan is live work already); starts once it is promoted into ## Promoted, beside the live plans.
- Promoted readings (runtime, from the judgment and progress ledgers and the box ledger history):
  - Open boxes wait on: code 429, live run 298, done but not ticked 0, time 18, operator 36, GitHub 44, unsure 5.
  - Partly done: 7 open boxes with landed parts (7 parts landed), 0 of them waiting only on a live run (0 parts owed).
  - Pace, last 24 hours to the newest tick (2026-12-18T07:07Z): 20 ticked, 10 added.
  - Pace, last 7 days to the newest tick (2026-12-18T07:07Z): 114 ticked, 47 added.
  - 10-day pace of the Promoted plans, to the newest tick (2026-12-18T07:07Z): 29 ticked/day, 12 added/day, net 17/day.
  - Estimated completion: 2027-02-06 (830 open boxes at a net 17 boxes/day).
  - Leases open: 128 (0 with a live writer; gc reading as of 2026-12-18T07:23Z, 12m old).
  - Leases finished and waiting to land (not queued, deferred or held): 8.
  - Leases in the landing queue: 71 (67 pending, 4 running).
  - Leases deferred by a landing batch: 27 (other 12, needs hand resolution 4, held 4, waits on another lease 3, batch refused before picking 2, open area 1, uncommitted work 1).
  - Leases held, do not land: 30.
  - Leases collectable by gc: 0.
  - Oldest finished lease waiting to land: d778be9d-661, 12d 1h since its writer finished.
  - PLAN-ciquick-cpu.md: code 1, live run 5; est. done 2027-02-16 at 0.1 ticked/day.
  - PLAN-backup-program.md: code 1, GitHub 1; no recent ticks.
  - PLAN-sandbox-tenant-separation.md: operator 1; no recent ticks.
  - PLAN-gpu-device-grants.md: live run 1; no recent ticks.
  - PLAN-proxy-cd-six-targets.md: GitHub 1; no recent ticks.
  - PLAN-tested-on-bench.md: code 2; est. done 2026-12-28 at 0.2 ticked/day.
  - PLAN-production-key-only.md: code 1, live run 1; no recent ticks.
  - PLAN-detached-jobs.md: live run 8; no recent ticks.
  - PLAN-backup-local-image.md: live run 2; no recent ticks.
  - PLAN-jobs-backup-real-machine-tests.md: unsure 1; no recent ticks.
  - PLAN-free-license.md: live run 1; no recent ticks.
  - PLAN-backup-integrity.md: code 1, live run 2; no recent ticks.
  - PLAN-backup-critical-tier.md: live run 2; no recent ticks.
  - PLAN-rediaccfile-unprivileged.md: code 1, live run 1; est. done 2026-12-25 at 0.3 ticked/day.
  - PLAN-worktree-lease.md: code 1; no recent ticks.
  - PLAN-tick-tracking.md: code 2; no recent ticks.
  - PLAN-renet-down-before-kill.md: live run 2; no recent ticks.
  - PLAN-repo-resource-limits.md: live run 3; no recent ticks.
  - PLAN-health-checks-local.md: code 2, live run 9, GitHub 2; partly done 1 (0 waiting only on a live run); est. done 2027-04-27 at 0.1 ticked/day.
  - PLAN-backup-multi-target.md: live run 2; est. done 2027-01-07 at 0.1 ticked/day.
  - PLAN-scope-bws-signing-key-to-consuming-step.md: GitHub 1; no recent ticks.
  - PLAN-renet-docker-running-semantics.md: live run 1; no recent ticks.
  - PLAN-product-domain-rename.md: code 1, GitHub 1; no recent ticks.
  - PLAN-website-routing-and-mail.md: code 1, live run 1, operator 2, GitHub 1; no recent ticks.
  - PLAN-enterprise-isolation.md: live run 3, GitHub 2, unsure 1; no recent ticks.
  - PLAN-vmcheck-incremental.md: live run 1; no recent ticks.
  - PLAN-ci-vm-image-followups.md: GitHub 2; no recent ticks.
  - PLAN-d1-scaling.md: code 4, live run 2, time 1; est. done 2027-01-05 at 0.4 ticked/day.
  - PLAN-experience-feedback.md: code 4; no recent ticks.
  - PLAN-local-first-delivery.md: unsure 1; no recent ticks.
  - PLAN-enterprise-tenants.md: code 1, live run 12, GitHub 1; est. done 2027-05-07 at 0.1 ticked/day.
  - PLAN-onprem-relicence-inbox.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-d1-eu-jurisdiction.md: code 1, live run 14; est. done 2027-03-03 at 0.2 ticked/day.
  - PLAN-hostinger-to-bench.md: live run 4; est. done 2027-01-27 at 0.1 ticked/day.
  - PLAN-multi-region-bench.md: live run 2; est. done 2027-01-07 at 0.1 ticked/day.
  - PLAN-root-api-token.md: code 1, time 1; no recent ticks.
  - PLAN-site-entry-points.md: time 1; est. done 2026-12-23 at 0.2 ticked/day.
  - PLAN-root-grants.md: code 1, operator 2; est. done 2026-12-24 at 0.5 ticked/day.
  - PLAN-push-decoupling.md: live run 2; est. done 2027-01-07 at 0.1 ticked/day.
  - PLAN-stop-hook-store-status.md: code 2, time 1; no recent ticks.
  - PLAN-rdc-feedback.md: live run 2; est. done 2027-01-07 at 0.1 ticked/day.
  - PLAN-account-sidebar-redesign.md: live run 2; est. done 2027-01-07 at 0.1 ticked/day.
  - PLAN-email-sender-separation.md: live run 2; est. done 2026-12-23 at 0.4 ticked/day.
  - PLAN-pr-loop-single-source.md: code 2; no recent ticks.
  - PLAN-two-track-merge-dev.md: code 3; no recent ticks.
  - PLAN-simple-two-tree-loop.md: code 2; no recent ticks.
  - PLAN-preview-signer.md: code 1, live run 2, GitHub 5; est. done 2027-03-08 at 0.1 ticked/day.
  - PLAN-weekly-lessons.md: code 1; no recent ticks.
  - PLAN-tooling-speed.md: unsure 1; no recent ticks.
  - PLAN-tooling-code-reduction.md: live run 1; est. done 2026-12-20 at 0.5 ticked/day.
  - PLAN-silent-failure-sweep.md: code 1; no recent ticks.
  - PLAN-console-contract-semantics.md: code 2; est. done 2027-01-07 at 0.1 ticked/day.
  - PLAN-console-run-index.md: live run 1; no recent ticks.
  - PLAN-console-command-line.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-console-animations.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-rmcp-policy-record.md: live run 3, operator 3; est. done 2027-01-07 at 0.3 ticked/day.
  - PLAN-rmcp-decide.md: live run 1; no recent ticks.
  - PLAN-rmcp-writeback.md: live run 3; no recent ticks.
  - PLAN-rmcp-executor-hardening.md: live run 2; no recent ticks.
  - PLAN-rmcp-agent-grants.md: live run 3; est. done 2027-01-17 at 0.1 ticked/day.
  - PLAN-console-ai-providers.md: live run 1; no recent ticks.
  - PLAN-console-ai-credits.md: code 8, live run 2; est. done 2027-03-28 at 0.1 ticked/day.
  - PLAN-rmcp-config-edit-removal.md: live run 1; no recent ticks.
  - PLAN-rmcp-local-mcp.md: live run 2; no recent ticks.
  - PLAN-rmcp-orphan-recovery.md: live run 3; no recent ticks.
  - PLAN-rmcp-remote-worker.md: live run 8; est. done 2027-03-08 at 0.1 ticked/day.
  - PLAN-forensics-capture.md: code 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-forensics-shipping.md: code 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-forensics-detection.md: code 2; est. done 2027-01-07 at 0.1 ticked/day.
  - PLAN-forensics-investigation.md: code 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-forensics-alerts-notices.md: code 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-unlimited-writers.md: code 1; no recent ticks.
  - PLAN-drain-throughput.md: code 1, time 2, operator 3; est. done 2027-02-16 at 0.1 ticked/day.
  - PLAN-native-host-rdc-feedback.md: code 1; no recent ticks.
  - PLAN-host-temp-disposal.md: code 1, live run 1, time 1; no recent ticks.
  - PLAN-cf-token-hardening.md: live run 2, operator 2, unsure 1; no recent ticks.
  - PLAN-nightly-green.md: live run 2, GitHub 1; no recent ticks.
  - PLAN-backup-schedule-origin-guard.md: live run 1; no recent ticks.
  - PLAN-release-credits-compliance.md: live run 2; no recent ticks.
  - PLAN-reggate-debt-collection.md: code 2; no recent ticks.
  - PLAN-retire-nightlies-and-mentions.md: code 2, live run 2, GitHub 2; no recent ticks.
  - PLAN-datastore-migrate-correctness.md: live run 2; no recent ticks.
  - PLAN-backup-toc-exact-opt-in.md: code 6, live run 1; no recent ticks.
  - PLAN-vscode-browser-exposure.md: code 2, live run 1; est. done 2027-01-17 at 0.1 ticked/day.
  - PLAN-release-notes.md: code 2, GitHub 1; est. done 2027-01-17 at 0.1 ticked/day.
  - PLAN-pr-path-ephemeral-credentials.md: operator 3, GitHub 1; est. done 2027-01-07 at 0.2 ticked/day.
  - PLAN-windows-lane.md: code 4, live run 8, GitHub 2; est. done 2027-02-26 at 0.2 ticked/day.
  - PLAN-config-sealed-local.md: live run 1; no recent ticks.
  - PLAN-proxied-licence-tunnel-auth-fix.md: live run 1; no recent ticks.
  - PLAN-executor-account-routes.md: live run 2; est. done 2027-01-07 at 0.1 ticked/day.
  - PLAN-pricing-partner-directory.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-pricing-seat-repo-caps.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-pricing-cpu-ceiling.md: live run 1; est. done 2026-12-23 at 0.2 ticked/day.
  - PLAN-pricing-free-professional.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-pricing-billing-upgrade.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-pricing-coupons.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-pricing-public-calculator.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-account-api-health.md: code 1, live run 2; est. done 2027-01-17 at 0.1 ticked/day.
  - PLAN-cloud-inventory.md: code 9, live run 2; est. done 2027-04-07 at 0.1 ticked/day.
  - PLAN-preprod-simulation.md: live run 2, GitHub 1; no recent ticks.
  - PLAN-ciquick-gate-contract.md: code 1; no recent ticks.
  - PLAN-netaudit-cost.md: code 1, live run 1, GitHub 1; est. done 2027-01-17 at 0.1 ticked/day.
  - PLAN-ui-defect-classes.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-cli-vocabulary.md: live run 1; no recent ticks.
  - PLAN-page-docs.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-canary-on-clusters.md: live run 3, operator 1; no recent ticks.
  - PLAN-ai-security-fixes-mobile.md: code 1, live run 2, GitHub 2; est. done 2027-01-04 at 0.3 ticked/day.
  - PLAN-config-unlock-security.md: live run 8; est. done 2027-01-27 at 0.2 ticked/day.
  - PLAN-agent-tree-lifecycle.md: code 1; no recent ticks.
  - PLAN-legal-wording-consistency.md: code 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-config-editor.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-tutorial-recorder-licence.md: live run 3, operator 1; no recent ticks.
  - PLAN-fix-upgrade-drills-flat-daemon-bringup.md: code 1; no recent ticks.
  - PLAN-ghcr-registry-cleanup.md: operator 1, GitHub 1; est. done 2026-12-25 at 0.3 ticked/day.
  - PLAN-stop-hook-retro-20261117.md: time 1; no recent ticks.
  - PLAN-stop-hook-retro-20261122.md: time 1; no recent ticks.
  - PLAN-stop-hook-retro-20261125.md: time 1; no recent ticks.
  - PLAN-stop-hook-retro-20261202.md: time 2; no recent ticks.
  - PLAN-cluster-crosssite-transport.md: live run 1; no recent ticks.
  - PLAN-csi-staging-redesign.md: live run 3; est. done 2027-01-17 at 0.1 ticked/day.
  - PLAN-kubelet-cgroup-rediacc-slice.md: live run 3; no recent ticks.
  - PLAN-cluster-live-proofs.md: live run 10, operator 1; no recent ticks.
  - PLAN-multicluster-local-suite.md: live run 1; no recent ticks.
  - PLAN-terms-region-notice.md: live run 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-www-funnel-truthfulness.md: operator 1; est. done 2026-12-28 at 0.1 ticked/day.
  - PLAN-cncf-conformance.md: code 1, live run 2; no recent ticks.
  - PLAN-family-loop-migrate.md: code 1, live run 3; no recent ticks.
  - PLAN-zot-manifest-list-commit.md: code 1, live run 3; no recent ticks.
  - PLAN-first-release-checks.md: code 1, live run 9, time 6, GitHub 12; est. done 2027-09-24 at 0.1 ticked/day.
  - PLAN-funnel-metrics.md: code 1, live run 1; est. done 2027-01-07 at 0.1 ticked/day.
  - PLAN-config-modes.md: code 4, live run 4; est. done 2027-03-08 at 0.1 ticked/day.
  - PLAN-org-security-levels.md: code 7, live run 10; est. done 2027-03-13 at 0.2 ticked/day.
  - PLAN-config-change-awareness.md: code 1, live run 3; est. done 2027-01-27 at 0.1 ticked/day.
  - PLAN-identity-sso.md: code 11, live run 5; est. done 2027-02-10 at 0.3 ticked/day.
  - PLAN-ui-findings-docs-proof.md: code 6, live run 1; partly done 1 (0 waiting only on a live run); est. done 2027-02-26 at 0.1 ticked/day.
  - PLAN-landing-all.md: code 1; no recent ticks.
  - PLAN-proof-tree.md: code 1; no recent ticks.
  - PLAN-run-animations.md: code 2; est. done 2026-12-20 at 1.3 ticked/day.
  - PLAN-email-templates.md: code 1, live run 1; no recent ticks.
  - PLAN-box-lease-binding.md: code 3; est. done 2027-01-17 at 0.1 ticked/day.
  - PLAN-settings-ui-migration.md: code 3, live run 4; est. done 2027-01-11 at 0.3 ticked/day.
  - PLAN-settings-ui-gates.md: code 1, live run 4; est. done 2026-12-31 at 0.4 ticked/day.
  - PLAN-app-chrome.md: code 2; est. done 2026-12-23 at 0.4 ticked/day.
  - PLAN-chat-surface.md: code 4, live run 1; est. done 2026-12-24 at 0.9 ticked/day.
  - PLAN-sma-foundation.md: code 3; est. done 2026-12-22 at 0.9 ticked/day.
  - PLAN-sma-security-first.md: code 2; partly done 1 (0 waiting only on a live run); est. done 2026-12-23 at 0.4 ticked/day.
  - PLAN-sma-guardrails.md: code 15, live run 1, operator 1; est. done 2027-02-13 at 0.3 ticked/day.
  - PLAN-sma-secrets.md: code 6; est. done 2027-01-02 at 0.4 ticked/day.
  - PLAN-sma-command-knowledge.md: code 11; partly done 1 (0 waiting only on a live run); est. done 2027-01-01 at 0.8 ticked/day.
  - PLAN-sma-chat-loop.md: code 14; est. done 2027-02-03 at 0.3 ticked/day.
  - PLAN-sma-gpu-check.md: code 11, operator 1; est. done 2027-04-17 at 0.1 ticked/day.
  - PLAN-sma-executor-cost.md: code 15, live run 1; est. done 2027-03-08 at 0.2 ticked/day.
  - PLAN-sma-onprem-ai.md: code 11, live run 2, operator 2; est. done 2027-05-17 at 0.1 ticked/day.
  - PLAN-sma-byo-relay.md: code 18, live run 3; no recent ticks.
  - PLAN-sma-content-translation.md: code 10, live run 3; partly done 1 (0 waiting only on a live run); est. done 2027-01-31 at 0.3 ticked/day.
  - PLAN-fu-security-now.md: code 5, live run 3; partly done 1 (0 waiting only on a live run); est. done 2027-01-07 at 0.4 ticked/day.
  - PLAN-fu-signed-updates.md: code 3, live run 2, operator 1; no recent ticks.
  - PLAN-fu-legal.md: code 3, operator 2; est. done 2027-02-06 at 0.1 ticked/day.
  - PLAN-fu-secrets.md: code 5, live run 2; est. done 2027-01-22 at 0.2 ticked/day.
  - PLAN-fu-foundation.md: code 11, live run 2; est. done 2027-01-06 at 0.7 ticked/day.
  - PLAN-fu-foundation-cluster.md: live run 2; est. done 2026-12-28 at 0.2 ticked/day.
  - PLAN-fu-detection.md: code 9, live run 2, operator 1; est. done 2027-02-16 at 0.2 ticked/day.
  - PLAN-fu-rehearsal.md: code 9, live run 3; est. done 2027-01-27 at 0.3 ticked/day.
  - PLAN-fu-cluster-rehearsal.md: code 1, live run 2; est. done 2027-01-02 at 0.2 ticked/day.
  - PLAN-fu-approvals.md: code 5, live run 1, operator 1; est. done 2027-01-11 at 0.3 ticked/day.
  - PLAN-fu-apply.md: code 10, live run 2; est. done 2027-02-16 at 0.2 ticked/day.
  - PLAN-fu-surfaces.md: code 10, live run 2; est. done 2027-02-16 at 0.2 ticked/day.
  - PLAN-fu-cluster-apply.md: code 1, live run 2; est. done 2027-01-02 at 0.2 ticked/day.
  - PLAN-fu-docs-translation.md: code 4; est. done 2027-01-27 at 0.1 ticked/day.
  - PLAN-openbao-migration.md: code 6, live run 1, operator 1; partly done 1 (0 waiting only on a live run); est. done 2027-01-27 at 0.2 ticked/day.
  - PLAN-local-load-github-feed.md: code 3, live run 1, GitHub 1; est. done 2026-12-26 at 0.7 ticked/day.
  - PLAN-machine-access-approvals.md: code 17, live run 6; est. done 2027-01-26 at 0.6 ticked/day.
  - PLAN-writer-chains-and-floor.md: code 4; est. done 2026-12-25 at 0.6 ticked/day.
  - PLAN-route-selftests-through-controls-lib.md: code 4; est. done 2027-01-27 at 0.1 ticked/day.
  - PLAN-dora-incident-reporting.md: code 24; est. done 2027-01-17 at 0.8 ticked/day.
  - PLAN-post-quantum.md: code 19, operator 5, GitHub 2; est. done 2027-04-27 at 0.2 ticked/day.
  - PLAN-cli-approval-tap.md: code 8; est. done 2026-12-30 at 0.7 ticked/day.
  - PLAN-free-tier-org-binding.md: code 5, live run 2; no recent ticks.
  - PLAN-account-deadline-jobs.md: code 3; no recent ticks.
<!-- queue:inflight:end -->

## Promoted

<!-- queue:progress:begin -->
Promoted, from the plan files:
- Plans done: 35 of 211.
- Boxes done: 2756 of 3509 (78%).
- Boxes open: 753.

| # | Plan | Boxes done | State |
|---|---|---|---|
| 1 | PLAN-ciquick-cpu.md | 32/38 | 6 open |
| 2 | PLAN-backup-program.md | 191/192 | 1 open |
| 3 | PLAN-sandbox-tenant-separation.md | 7/8 | 1 open |
| 4 | PLAN-gpu-device-grants.md | 13/14 | 1 open |
| 5 | PLAN-proxy-cd-six-targets.md | 30/31 | 1 open |
| 6 | PLAN-tested-on-bench.md | 18/20 | 2 open |
| 7 | PLAN-backup-restore-path.md | 10/10 | done |
| 8 | PLAN-production-key-only.md | 15/17 | 2 open |
| 9 | PLAN-detached-jobs.md | 33/41 | 8 open |
| 10 | PLAN-backup-local-image.md | 12/14 | 2 open |
| 11 | PLAN-jobs-backup-real-machine-tests.md | 10/11 | 1 open |
| 12 | PLAN-free-license.md | 12/13 | 1 open |
| 13 | PLAN-backup-integrity.md | 53/56 | 3 open |
| 14 | PLAN-backup-critical-tier.md | 49/51 | 2 open |
| 15 | PLAN-rediaccfile-unprivileged.md | 21/23 | 2 open |
| 16 | PLAN-worktree-lease.md | 15/16 | 1 open |
| 17 | PLAN-tick-tracking.md | 13/15 | 2 open |
| 18 | PLAN-renet-down-before-kill.md | 13/15 | 2 open |
| 19 | PLAN-repo-resource-limits.md | 10/13 | 3 open |
| 20 | PLAN-health-checks-local.md | 70/81 | 11 open |
| 21 | PLAN-backup-multi-target.md | 19/21 | 2 open |
| 22 | PLAN-scope-bws-signing-key-to-consuming-step.md | 9/10 | 1 open |
| 23 | PLAN-renet-docker-running-semantics.md | 14/15 | 1 open |
| 24 | PLAN-product-domain-rename.md | 26/28 | 2 open |
| 25 | PLAN-website-routing-and-mail.md | 16/20 | 4 open |
| 26 | PLAN-enterprise-isolation.md | 28/34 | 6 open |
| 27 | PLAN-ciquick-green-then-batch.md | 7/7 | done |
| 28 | PLAN-vmcheck-incremental.md | 2/3 | 1 open |
| 29 | PLAN-ci-vm-image-followups.md | 0/2 | 2 open |
| 30 | PLAN-d1-scaling.md | 24/31 | 7 open |
| 31 | PLAN-experience-feedback.md | 12/16 | 4 open |
| 32 | PLAN-local-first-delivery.md | 14/15 | 1 open |
| 33 | PLAN-account-notices.md | 17/17 | done |
| 34 | PLAN-enterprise-tenants.md | 39/47 | 8 open |
| 35 | PLAN-onprem-relicence-inbox.md | 12/13 | 1 open |
| 36 | PLAN-d1-eu-jurisdiction.md | 7/22 | 15 open |
| 37 | PLAN-hostinger-to-bench.md | 18/22 | 4 open |
| 38 | PLAN-multi-region-bench.md | 21/23 | 2 open |
| 39 | PLAN-root-api-token.md | 13/15 | 2 open |
| 40 | PLAN-site-entry-points.md | 10/11 | 1 open |
| 41 | PLAN-root-grants.md | 16/19 | 3 open |
| 42 | PLAN-push-decoupling.md | 21/23 | 2 open |
| 43 | PLAN-stop-hook-store-status.md | 7/9 | 2 open |
| 44 | PLAN-rdc-feedback.md | 19/21 | 2 open |
| 45 | PLAN-account-sidebar-redesign.md | 13/15 | 2 open |
| 46 | PLAN-email-sender-separation.md | 16/18 | 2 open |
| 47 | PLAN-pr-loop-single-source.md | 8/9 | 1 open |
| 48 | PLAN-two-track-merge-dev.md | 41/44 | 3 open |
| 49 | PLAN-simple-two-tree-loop.md | 10/12 | 2 open |
| 50 | PLAN-preview-signer.md | 31/37 | 6 open |
| 51 | PLAN-weekly-lessons.md | 7/8 | 1 open |
| 52 | PLAN-tooling-speed.md | 7/8 | 1 open |
| 53 | PLAN-tooling-code-reduction.md | 14/15 | 1 open |
| 54 | PLAN-silent-failure-sweep.md | 10/10 | done |
| 55 | PLAN-console-contract-semantics.md | 14/15 | 1 open |
| 56 | PLAN-console-confirm-stepup.md | 11/11 | done |
| 57 | PLAN-console-audit-r2.md | 13/13 | done |
| 58 | PLAN-console-run-index.md | 14/15 | 1 open |
| 59 | PLAN-console-command-line.md | 15/16 | 1 open |
| 60 | PLAN-console-ia.md | 10/10 | done |
| 61 | PLAN-console-animations.md | 8/9 | 1 open |
| 62 | PLAN-rmcp-policy-record.md | 23/26 | 3 open |
| 63 | PLAN-rmcp-decide.md | 8/9 | 1 open |
| 64 | PLAN-rmcp-writeback.md | 14/17 | 3 open |
| 65 | PLAN-rmcp-executor-hardening.md | 19/21 | 2 open |
| 66 | PLAN-rmcp-agent-grants.md | 16/19 | 3 open |
| 67 | PLAN-console-ai-providers.md | 14/15 | 1 open |
| 68 | PLAN-console-ai-assistant.md | 17/17 | done |
| 69 | PLAN-console-ai-credits.md | 12/22 | 10 open |
| 70 | PLAN-console-ai-feedback.md | 9/9 | done |
| 71 | PLAN-console-ai-in-pages.md | 10/10 | done |
| 72 | PLAN-rmcp-config-edit-removal.md | 8/9 | 1 open |
| 73 | PLAN-rmcp-local-mcp.md | 11/13 | 2 open |
| 74 | PLAN-rmcp-orphan-recovery.md | 6/8 | 2 open |
| 75 | PLAN-rmcp-remote-worker.md | 19/27 | 8 open |
| 76 | PLAN-rmcp-docs.md | 20/20 | done |
| 77 | PLAN-stripe-disable.md | 8/8 | done |
| 78 | PLAN-forensics-capture.md | 12/13 | 1 open |
| 79 | PLAN-forensics-shipping.md | 15/16 | 1 open |
| 80 | PLAN-forensics-detection.md | 13/15 | 2 open |
| 81 | PLAN-forensics-investigation.md | 16/17 | 1 open |
| 82 | PLAN-forensics-alerts-notices.md | 14/15 | 1 open |
| 83 | PLAN-forensics-reports.md | 14/14 | done |
| 84 | PLAN-forensics-docs-legal.md | 13/13 | done |
| 85 | PLAN-unlimited-writers.md | 4/5 | 1 open |
| 86 | PLAN-drain-throughput.md | 9/15 | 6 open |
| 87 | PLAN-native-host-rdc-feedback.md | 8/9 | 1 open |
| 88 | PLAN-host-temp-disposal.md | 16/19 | 3 open |
| 89 | PLAN-cf-token-hardening.md | 4/8 | 4 open |
| 90 | PLAN-nightly-green.md | 13/15 | 2 open |
| 91 | PLAN-backup-schedule-origin-guard.md | 3/4 | 1 open |
| 92 | PLAN-release-credits-compliance.md | 8/10 | 2 open |
| 93 | PLAN-reggate-debt-collection.md | 9/11 | 2 open |
| 94 | PLAN-retire-nightlies-and-mentions.md | 10/16 | 6 open |
| 95 | PLAN-renet-i18n-baseline-drain.md | 16/16 | done |
| 96 | PLAN-datastore-migrate-correctness.md | 12/13 | 1 open |
| 97 | PLAN-backup-toc-exact-opt-in.md | 5/10 | 5 open |
| 98 | PLAN-vscode-browser-exposure.md | 8/10 | 2 open |
| 99 | PLAN-release-notes.md | 10/13 | 3 open |
| 100 | PLAN-pr-path-ephemeral-credentials.md | 11/13 | 2 open |
| 101 | PLAN-plan-verbs.md | 3/3 | done |
| 102 | PLAN-windows-lane.md | 18/32 | 14 open |
| 103 | PLAN-config-sealed-local.md | 9/10 | 1 open |
| 104 | PLAN-proxied-licence-tunnel-auth-fix.md | 5/6 | 1 open |
| 105 | PLAN-executor-account-routes.md | 6/8 | 2 open |
| 106 | PLAN-pricing-plan-model.md | 4/4 | done |
| 107 | PLAN-pricing-partner-directory.md | 4/5 | 1 open |
| 108 | PLAN-pricing-seat-repo-caps.md | 5/5 | done |
| 109 | PLAN-pricing-cpu-ceiling.md | 6/7 | 1 open |
| 110 | PLAN-pricing-free-professional.md | 5/5 | done |
| 111 | PLAN-pricing-billing-upgrade.md | 8/8 | done |
| 112 | PLAN-pricing-coupons.md | 5/5 | done |
| 113 | PLAN-pricing-public-calculator.md | 6/7 | 1 open |
| 114 | PLAN-account-api-health.md | 10/12 | 2 open |
| 115 | PLAN-cloud-inventory.md | 20/30 | 10 open |
| 116 | PLAN-preprod-simulation.md | 8/11 | 3 open |
| 117 | PLAN-ciquick-gate-contract.md | 17/18 | 1 open |
| 118 | PLAN-netaudit-cost.md | 8/11 | 3 open |
| 119 | PLAN-ui-defect-classes.md | 16/17 | 1 open |
| 120 | PLAN-cli-vocabulary.md | 16/17 | 1 open |
| 121 | PLAN-ai-composer.md | 7/7 | done |
| 122 | PLAN-page-docs.md | 18/19 | 1 open |
| 123 | PLAN-ai-context-feedback.md | 13/13 | done |
| 124 | PLAN-console-dock-prompt.md | 12/12 | done |
| 125 | PLAN-console-form-layout.md | 6/6 | done |
| 126 | PLAN-console-run-timings.md | 6/6 | done |
| 127 | PLAN-portal-shell.md | 8/8 | done |
| 128 | PLAN-chat-sync-share.md | 7/7 | done |
| 129 | PLAN-canary-on-clusters.md | 6/10 | 4 open |
| 130 | PLAN-ai-security-fixes-mobile.md | 57/61 | 4 open |
| 131 | PLAN-config-unlock-security.md | 62/70 | 8 open |
| 132 | PLAN-agent-tree-lifecycle.md | 7/7 | done |
| 133 | PLAN-legal-wording-consistency.md | 10/10 | done |
| 134 | PLAN-config-editor.md | 8/9 | 1 open |
| 135 | PLAN-tutorial-recorder-licence.md | 13/17 | 4 open |
| 136 | PLAN-fix-upgrade-drills-flat-daemon-bringup.md | 1/2 | 1 open |
| 137 | PLAN-ghcr-registry-cleanup.md | 6/7 | 1 open |
| 138 | PLAN-stop-hook-retro-20261117.md | 8/9 | 1 open |
| 139 | PLAN-stop-hook-retro-20261122.md | 2/3 | 1 open |
| 140 | PLAN-stop-hook-retro-20261125.md | 5/6 | 1 open |
| 141 | PLAN-stop-hook-retro-20261202.md | 8/10 | 2 open |
| 142 | PLAN-cluster-crosssite-transport.md | 6/7 | 1 open |
| 143 | PLAN-csi-staging-redesign.md | 10/12 | 2 open |
| 144 | PLAN-kubelet-cgroup-rediacc-slice.md | 6/8 | 2 open |
| 145 | PLAN-cluster-live-proofs.md | 7/18 | 11 open |
| 146 | PLAN-multicluster-local-suite.md | 5/6 | 1 open |
| 147 | PLAN-terms-region-notice.md | 9/10 | 1 open |
| 148 | PLAN-www-funnel-truthfulness.md | 12/12 | done |
| 149 | PLAN-partner-sales-track.md | 13/13 | done |
| 150 | PLAN-cncf-conformance.md | 2/5 | 3 open |
| 151 | PLAN-family-loop-migrate.md | 9/10 | 1 open |
| 152 | PLAN-zot-manifest-list-commit.md | 5/9 | 4 open |
| 153 | PLAN-first-release-checks.md | 5/30 | 25 open |
| 154 | PLAN-funnel-metrics.md | 8/9 | 1 open |
| 155 | PLAN-ai-ask-form.md | 9/9 | done |
| 156 | PLAN-config-modes.md | 26/34 | 8 open |
| 157 | PLAN-org-security-levels.md | 34/51 | 17 open |
| 158 | PLAN-config-change-awareness.md | 16/20 | 4 open |
| 159 | PLAN-identity-sso.md | 34/50 | 16 open |
| 160 | PLAN-ui-findings-docs-proof.md | 38/44 | 6 open |
| 161 | PLAN-landing-all.md | 14/15 | 1 open |
| 162 | PLAN-proof-tree.md | 11/12 | 1 open |
| 163 | PLAN-run-animations.md | 34/35 | 1 open |
| 164 | PLAN-email-templates.md | 8/11 | 3 open |
| 165 | PLAN-box-lease-binding.md | 8/11 | 3 open |
| 166 | PLAN-settings-ui-components.md | 6/7 | 1 open |
| 167 | PLAN-settings-ui-migration.md | 4/11 | 7 open |
| 168 | PLAN-settings-ui-gates.md | 8/9 | 1 open |
| 169 | PLAN-app-chrome.md | 9/10 | 1 open |
| 170 | PLAN-ui-themes.md | 6/7 | 1 open |
| 171 | PLAN-run-result-store.md | 7/8 | 1 open |
| 172 | PLAN-chat-surface.md | 9/15 | 6 open |
| 173 | PLAN-sma-foundation.md | 9/12 | 3 open |
| 174 | PLAN-sma-security-first.md | 10/10 | done |
| 175 | PLAN-sma-guardrails.md | 12/26 | 14 open |
| 176 | PLAN-sma-secrets.md | 6/11 | 5 open |
| 177 | PLAN-sma-command-knowledge.md | 13/22 | 9 open |
| 178 | PLAN-sma-chat-loop.md | 9/20 | 11 open |
| 179 | PLAN-sma-gpu-check.md | 3/13 | 10 open |
| 180 | PLAN-sma-executor-cost.md | 8/24 | 16 open |
| 181 | PLAN-sma-onprem-ai.md | 6/19 | 13 open |
| 182 | PLAN-sma-byo-relay.md | 2/23 | 21 open |
| 183 | PLAN-sma-content-translation.md | 10/20 | 10 open |
| 184 | PLAN-fu-security-now.md | 10/16 | 6 open |
| 185 | PLAN-fu-signed-updates.md | 2/7 | 5 open |
| 186 | PLAN-fu-legal.md | 4/6 | 2 open |
| 187 | PLAN-fu-secrets.md | 6/12 | 6 open |
| 188 | PLAN-fu-foundation.md | 14/24 | 10 open |
| 189 | PLAN-fu-foundation-cluster.md | 5/7 | 2 open |
| 190 | PLAN-fu-detection.md | 7/17 | 10 open |
| 191 | PLAN-fu-rehearsal.md | 4/16 | 12 open |
| 192 | PLAN-fu-cluster-rehearsal.md | 2/5 | 3 open |
| 193 | PLAN-fu-approvals.md | 4/11 | 7 open |
| 194 | PLAN-fu-apply.md | 3/14 | 11 open |
| 195 | PLAN-fu-surfaces.md | 2/14 | 12 open |
| 196 | PLAN-fu-cluster-apply.md | 2/5 | 3 open |
| 197 | PLAN-fu-docs-translation.md | 1/5 | 4 open |
| 198 | PLAN-openbao-migration.md | 2/12 | 10 open |
| 199 | PLAN-local-load-github-feed.md | 8/12 | 4 open |
| 200 | PLAN-machine-access-approvals.md | 8/31 | 23 open |
| 201 | PLAN-writer-chains-and-floor.md | 8/10 | 2 open |
| 202 | PLAN-route-selftests-through-controls-lib.md | 3/5 | 2 open |
| 203 | PLAN-dora-incident-reporting.md | 10/32 | 22 open |
| 204 | PLAN-post-quantum.md | 4/28 | 24 open |
| 205 | PLAN-cli-approval-tap.md | 12/19 | 7 open |
| 206 | PLAN-free-tier-org-binding.md | 1/9 | 8 open |
| 207 | PLAN-account-deadline-jobs.md | 0/5 | 5 open |
| 208 | PLAN-d1-recovery-readiness.md | 1/7 | 6 open |
| 209 | PLAN-land-queue-speed.md | 8/9 | 1 open |
| 210 | PLAN-worklist-retirement.md | 6/6 | done |
| 211 | PLAN-land-queue-speed-2.md | 7/9 | 2 open |
<!-- queue:progress:end -->

1. agent/plans/PLAN-ciquick-cpu.md -- operator ruling ASKED:2026-11-16T11:35Z (fixes A+B+C) and operator 2026-11-17 ("we should prioritze the plan we haven't started to make the ci quick faster"): sound gate reuse, pytest by impact locally, faster slow tests; first in the queue
2. agent/plans/PLAN-backup-program.md -- operator 2026-10-20 ("move agent/plans/PLAN-backup-program.md to the promoted"): one backup program across renet, account, CLI and shared, ending in a live hostinger to eu R2 backup; P1; Depends-On PLAN-shell-sandbox-readonly-view.md and PLAN-account-vm-check.md (done 2026-10-20); released to writers by operator /ask ASKED:2026-10-20T15:14Z ("edit writers to go NOW")
3. agent/plans/PLAN-sandbox-tenant-separation.md -- live QA on .11 2026-10-24: cross-repo docker socket access, unisolated first sandbox compose, foreign mounts, delete leaks; P1 security, fix this session
4. agent/plans/PLAN-gpu-device-grants.md -- operator 2026-10-24 (ASKED:2026-10-24T18:05Z): CDI inventory and per-repo device grants for NVIDIA and AMD GPUs, tested on the local WSL RTX 3060 and a fake-device drill; P2; Depends-On PLAN-converge-preflight-and-repo-recovery.md
5. agent/plans/PLAN-proxy-cd-six-targets.md -- operator order 2026-10-25T18:10Z (retire the console mock, CD deploys a proxy and executor per target) with the rulings of 18:18Z and 19:08Z
6. agent/plans/PLAN-tested-on-bench.md -- operator request 2026-10-27, four questions answered same day
7. agent/plans/PLAN-backup-restore-path.md -- box N4b of PLAN-backup-program.md; operator ASKED 2026-10-28 "Plan it, ride this PR"; the sealed table of contents gains per-file extents, chunkstore a partial fetch, renet a restore-path verb
8. agent/plans/PLAN-production-key-only.md -- operator 2026-10-29 "make the production key primary and get rid of the development key ... promote the new plan at QUEUE.md and start in parallel"; one account keypair for every build, gateway and bench, the six ACCOUNT_*_DEV bws entries parked as __<NAME>, renet builds fail closed without a key
9. agent/plans/PLAN-detached-jobs.md -- operator 2026-10-29 ASKED (all four Recommended) + "Remember we must promote all the new plans!": long verbs always run as machine jobs, proxy returns the ticket and the client polls, a ticket store per config, MCP returns the ticket
10. agent/plans/PLAN-backup-local-image.md -- operator 2026-10-29 ASKED (all four Recommended) + the operator asking whether the new plans were being promoted: rdc backup download/upload of the encrypted repo image to a local path or external drive, in-place weekly update, fresh snapshot per run, prune fixes
11. agent/plans/PLAN-jobs-backup-real-machine-tests.md -- operator 2026-10-29 "make a new plan for the missing tests": real-machine e2e for jobs and backup, the two gates that cannot fail on them, the expired-session account pin, drill legs p and q
12. agent/plans/PLAN-free-license.md -- operator /ask 2026-10-30 (rulings R1-R13): licensing always enforced incl. CI (production key in CI, one shared renet artifact), FREE plan (48 h, 3 GB, 8 per IP per 72 h per server, 3 per machine, unlimited renewal, no backups), COMMUNITY licenses again
13. agent/plans/PLAN-backup-integrity.md -- operator /ask 2026-11-01: all integrity fixes land in #602
14. agent/plans/PLAN-backup-critical-tier.md -- operator /ask 2026-11-01: critical-system backups land in #602
15. agent/plans/PLAN-rediaccfile-unprivileged.md -- operator /ask 2026-11-03: up() and down() run as the universal user with explicit grants, fixed in #602, tested on hostinger
16. agent/plans/PLAN-worktree-lease.md -- operator order 2026-11-04: promote the new plan and continue until the full worktree solution
17. agent/plans/PLAN-tick-tracking.md -- operator order 2026-11-05 ("let's plan for tick. make it promoted after planning."): a Plan-Box trailer on writer commits, worktree land prints the investigate and tick lines with the landed sha, code and live halves tracked per clause in a sibling ledger without touching a box line, worklist.py --box-audit, report capture keeps only lead-bound sends, a blocking plan-box-owed check, and a live-owed state on release; P1; Depends-On none; epic 1d805023
18. agent/plans/PLAN-renet-down-before-kill.md -- operator task 2026-11-05 ("make renet run Rediaccfile down() before Docker repo containers are killed"; plan first, then implement; hostinger modification and testing allowed): an ExecStop stop hook running down() on every docker unit stop, a rediacc-repo-shutdown unit ordered after the docker units, no restart on a stop-side-only unit change, down() before every planned restart path, bounded up()/down() with a raise-only Rediaccfile directive, and a dev-VM marker drill across restart, unit rewrite, converge and reboot; P1; Depends-On none (shares files with PLAN-rediaccfile-unprivileged); epic f65726d5
19. agent/plans/PLAN-repo-resource-limits.md -- operator follow-up 2026-11-05 ("per-repo resource limits, and a renet-managed RAM volume"; "the new plan should be promoted and implemented on a new sub-agent via worktree"; hostinger testing without asking): memory.max, memory.high, cpu.max and io.max on each repo's cgroup as an operator grant, applied live and inherited by forks, OOM kills confined to one container of the capped repo, up()/down() moved into the repo cgroup, and a tmpfs RAM volume at <mount>/.ram unmounted only after down() and dockerd stop; P1; Depends-On PLAN-renet-down-before-kill.md (RAM-volume half only); epic 53c31db2
20. agent/plans/PLAN-health-checks-local.md -- operator order 2026-11-06 ("promote the new plan when it finishes"): scheduled health pings move to the Stop hook, CI gates and one off-box Cloudflare alerter mailing OPS_ALERT_EMAILS via SES; hostinger health fails on warnings; nightly split into a daily drift job and a weekly fleet; backup-perf harness fixed with a 2 GiB variant; demo-stackoverflow archives move to data.rediacc.com
21. agent/plans/PLAN-backup-multi-target.md -- operator ruling ASKED:2026-11-07T12:26Z ("Approve and queue"): several backup destinations in one account (one config, one licence, one bill), R1 renet account-server check first, then the store registry, per-destination snapshots, restore --from and a bench proof.
22. agent/plans/PLAN-scope-bws-signing-key-to-consuming-step.md -- operator 2026-11-08 ("close to finish: code done, proof missing. promote them and finish in the background"): only live, pipeline and post-merge proof boxes remain
23. agent/plans/PLAN-renet-docker-running-semantics.md -- operator 2026-11-08 ("close to finish: code done, proof missing. promote them and finish in the background"): only live, pipeline and post-merge proof boxes remain
24. agent/plans/PLAN-product-domain-rename.md -- operator 2026-11-08 ("let us also promote the three tiers plans" then /writers-now): approves the 2026-11-05 tiers design for execution
25. agent/plans/PLAN-website-routing-and-mail.md -- operator 2026-11-08 ("let us also promote the three tiers plans" then /writers-now): approves the 2026-11-05 tiers design for execution
26. agent/plans/PLAN-enterprise-isolation.md -- operator 2026-11-08 ("let us also promote the three tiers plans" then /writers-now): approves the 2026-11-05 tiers design for execution
27. agent/plans/PLAN-ciquick-green-then-batch.md -- operator /ask ASKED:2026-11-08T19:20Z ("Green first, then batch (Recommended)")
28. agent/plans/PLAN-vmcheck-incremental.md -- operator /ask ASKED:2026-11-08T19:20Z ("Green first, then batch (Recommended)"), the vm:check half
29. agent/plans/PLAN-ci-vm-image-followups.md -- lead packaging 2026-11-09 (CB5 of PLAN-plan-compaction-bindings): the B5 live check and B7 measurement ruling #c3a46b36 moved out of PLAN-ci-prebaked-vm-images
30. agent/plans/PLAN-d1-scaling.md -- operator rulings 2026-11-09T12:12Z and 12:39Z on the D1 scaling review (Q1-Q8)
31. agent/plans/PLAN-experience-feedback.md -- operator rulings ASKED:2026-11-10T06:24Z ("One plan, run now in parallel"; retire a lesson once a guard, gate, test, CI check or tool fix enforces it): the ledger audit found experience recorded but never fed back (0 of 125 hint proposals promoted, a retro gate silencing long sessions, 6,465 review findings recurring by class); epic #562ef6c3; P1
32. agent/plans/PLAN-local-first-delivery.md -- operator 2026-11-11T09:0xZ: "Queue the new plan now to prompted and start implementing"
33. agent/plans/PLAN-account-notices.md -- operator 2026-11-12: "Please promote the new plans after planning finishes. Then start to implement them"; rulings ASKED 2026-11-12T05:57Z and 06:01Z
34. agent/plans/PLAN-enterprise-tenants.md -- operator 2026-11-12: "employ a parallel agent to complete the gaps in agent/plans/PLAN-enterprise-isolation.md ASAP"; rulings ASKED 2026-11-12T11:3xZ
35. agent/plans/PLAN-onprem-relicence-inbox.md -- operator rulings ASKED:2026-11-12T16:30Z, 16:56Z, 19:34Z ("C + banner for all box members"): SSH inbox relicence, strict freshness, boot quarantine; R1-R11 and D1 landed, L1 and LP-hostinger open; P1
36. agent/plans/PLAN-d1-eu-jurisdiction.md -- operator rulings 2026-11-13 ("Migrate now (Recommended)" ASKED:2026-11-13T07:11Z; "we should also have eu jurisdiction for all bench objects"; window "NOW"): the production eu account D1 reports jurisdiction None, so EU residency rests on a best-effort hint; bench rehearses first; epic #5eb69cff; P0
37. agent/plans/PLAN-hostinger-to-bench.md -- operator ruling 2026-11-13 (move hostinger to bench on a path that needs no operator present): eu-remote stops agents at the operator authenticator on every IP change; hostinger re-homes to eu-bench with a reset guard, pinned allowlist entries and a credential escrow; rediacc-backups-eu deletion waits on C7; P0
38. agent/plans/PLAN-multi-region-bench.md -- operator ruling ASKED:2026-11-13T13:55Z (always-on us and asia benches, us/asia objects copy production placement, all three hosts named bench-<region>.rediacc.cloud with the eu bench migrated off bench.rediacc.cloud): one bench per production region for region proofs and Cloudflare regional-incident rehearsal; cost $0.00 idle, $0.18 typical, $2.44 heavy per month
39. agent/plans/PLAN-root-api-token.md -- operator ruling ASKED:2026-11-15T17:07Z ("Root API token (Recommended)": agents act as root on stable/edge through a root-scoped, IP-bound, expiring token with a TOTP session; no captcha bypass; one portal mint by the operator)
40. agent/plans/PLAN-site-entry-points.md -- operator /ask ASKED:2026-11-17T09:06Z ("Site fixes now, private later"): portal onboarding docs links on www (they 404 on the portal host), a Downloads link under the home video ("Link under the video", ASKED:2026-11-17T08:46Z), and Linux/macOS + Windows install tabs in the portal ("Tabs, no detection")
41. agent/plans/PLAN-root-grants.md -- operator /ask 2026-11-17 ("Need a better and consistent solution. Maybe we should use the same code with names to IDs, mapping."; "Rediacc, registered"; "Yes: ops tool + ops-health check"): the root email gets user panels, console, admin and partner/sales in every region through one names-to-ids reconcile
42. agent/plans/PLAN-push-decoupling.md -- operator /ask 2026-11-18 ("1 Pinned receipts + locks, 3 Needs: tag, 4 W2.5/W2.6 + W4 + vm per-leg"; not 2, not 5): land work while a receipt builds, lock the shared fleet and bench, route boxes by Needs:.
43. agent/plans/PLAN-stop-hook-store-status.md -- operator plan request 2026-11-18: the Stop hook judges the worklist store, not message prose; `worklist.py --status`, a store freshness check replaces the roster/MISSING IDS rule.
44. agent/plans/PLAN-rdc-feedback.md -- operator /ask 2026-11-18 rulings 1-12: `rdc feedback report|list`, D1 intake with daily limits and fingerprint dedup, AI triage with Haiku screening, critical asks with a 6 h window, PLAN-feedback-<slug> generation, Feedback: plan linkage.
45. agent/plans/PLAN-account-sidebar-redesign.md -- operator 2026-11-19 handoff and /ask answers: one mode's links behind a workspace switcher, one Ctrl+K palette for everyone, confirmed sign-out (P2 first), the seven offer labels in 13 locales plus a raw-key CI gate, both Machines pages kept, a root-grants bench test partner and an automated bench walk-through.
46. agent/plans/PLAN-email-sender-separation.md -- operator 2026-11-19 /ask answers: customer and contact mail from contact@ with Reply-To and [Contact], system mail from alerts@ with [System], urgent alerts instant and the rest in a daily digest, shared mailboxes contact@rediacc.com and alerts@rediacc.io on the hostinger docker-mailserver with Sieve copy lists and loopback-only ManageSieve.
47. agent/plans/PLAN-pr-loop-single-source.md -- operator 2026-11-20 request (#a70fd30e): one file per PR-loop rule, /pr-babysit a launcher over the agent file, scope-mirrors per-clause canonical with ref pointers, and the check:ci-prose-duplication drift gate; starts after PR #605 merges
48. agent/plans/PLAN-two-track-merge-dev.md -- operator 2026-11-20 /ask approval (#688f35df, #527aa5b2): PR freeze guard, plan-implementation fact cache and core priority, prose-style cache, account-server traced inputs, signed CI receipts from one devcontainer image; dev track deferred; inline after PR #605 merges
49. agent/plans/PLAN-simple-two-tree-loop.md -- operator 2026-11-21 ("APPROVED!", rulings on #90129fe7): one always-on two-tree loop (the landing tree babysits, merges, watches the release and hotfixes the one PR; the development tree always builds), turbo, phases and five queue knobs deleted, effort the only setting
50. agent/plans/PLAN-preview-signer.md -- operator 2026-11-22 rulings ASKED:2026-11-22T04:23Z, 05:06Z, 05:23Z (#51fb685e, #5ba0a1ce): preview channel; customers test a PR on their own machines via a random-word preview address; rdc preview use/leave switches account service, rdc and touched servers renet to the PR builds and back; per-preview delegated signer, 7-day licences; operator-created preview accounts.
51. agent/plans/PLAN-weekly-lessons.md -- operator 2026-11-22 ("yes let's make a plan about it", after "maybe we should have a weekly plan to address the issues? The plan should be enforced by stop hook and should be added to queue.md?"): 217 hint proposals, 0 resolved; a weekly curator-made PLAN-lessons-<date>.md, one code-fix box per recurring family, enforced by a lessons-weekly Stop hook check at smart, proposals resolved as boxes land.
52. agent/plans/PLAN-tooling-speed.md -- operator /ask 2026-11-22 (#bc8eb843): two tooling plans, speed first; Stop hook reads once, run_stop registry, profiler fixes, in-process lifecycle members, watchdog repeat-failure rule, wrangler-dev-e2e CI lane
53. agent/plans/PLAN-tooling-code-reduction.md -- operator /ask 2026-11-22 (#bc8eb843): migration scaffolding removal, one declaration per gate (first), one env registry, gate tables, hook write analyser and rule tables, guard fire ledger and retirement report; replaces PLAN-deletion-budget.md
54. agent/plans/PLAN-silent-failure-sweep.md -- operator /ask 2026-11-23 ("One plan this branch but start in parallel immediately"): quality scripts refuse unknown flags through one parser, and Stop hook reads name their failure; SF1-SF3 writers started at once
55. agent/plans/PLAN-console-contract-semantics.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: summaries, severity, preview polarity, error origin, content-hash version, lazy contract, MCP reveal drop
56. agent/plans/PLAN-console-confirm-stepup.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: severity dialogs, typed name, server step-up at /console/exec, passkey elevation, org minimum, console reveal
57. agent/plans/PLAN-console-audit-r2.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: R2 audit with nightly compaction and hash chain, paid visibility, admin show-from date, per-plan retention
58. agent/plans/PLAN-console-run-index.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: server run index, keep-awake, block-stream panel, status-bar pills, server history
59. agent/plans/PLAN-console-command-line.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: own core in packages/shared, plain command box, recipes, rdc completion, keyboard and IME tests
60. agent/plans/PLAN-console-ia.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: Variant A labels, runs-where badges and grouping, landing
61. agent/plans/PLAN-console-animations.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: step-driven animations, reduced motion, dead animate-in classes
62. agent/plans/PLAN-rmcp-policy-record.md -- pulled in as an unfinished prerequisite of PLAN-rmcp-decide.md (Depends-On), 2026-11-23
63. agent/plans/PLAN-rmcp-decide.md -- pulled in as an unfinished prerequisite of PLAN-console-ai-providers.md (Depends-On), 2026-11-23
64. agent/plans/PLAN-rmcp-writeback.md -- pulled in as an unfinished prerequisite of PLAN-rmcp-agent-grants.md (Depends-On), 2026-11-23
65. agent/plans/PLAN-rmcp-executor-hardening.md -- pulled in as an unfinished prerequisite of PLAN-rmcp-agent-grants.md (Depends-On), 2026-11-23
66. agent/plans/PLAN-rmcp-agent-grants.md -- pulled in as an unfinished prerequisite of PLAN-console-ai-providers.md (Depends-On), 2026-11-23
67. agent/plans/PLAN-console-ai-providers.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: BYO provider profiles in the encrypted config, loop host in the executor; waits on PLAN-rmcp-decide.md and PLAN-rmcp-agent-grants.md
68. agent/plans/PLAN-console-ai-assistant.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: action timeline, simple view, Ask/Auto/Skip with judge, chips, branching, microphone
69. agent/plans/PLAN-console-ai-credits.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: enterprise credits on Workers AI and Unified Billing, per-org ledger, every guard
70. agent/plans/PLAN-console-ai-feedback.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: feedback offers on Rediacc-origin failures, per-user and owner settings
71. agent/plans/PLAN-console-ai-in-pages.md -- operator /ask 2026-11-23 (#b785e9ff), program agent/programs/console-rework: Ask-about-this bars, inline suggestions, background tasks
72. agent/plans/PLAN-rmcp-config-edit-removal.md -- operator /ask 2026-11-23: promote the whole rmcp program (supersedes D51)
73. agent/plans/PLAN-rmcp-local-mcp.md -- operator /ask 2026-11-23: promote the whole rmcp program (supersedes D51)
74. agent/plans/PLAN-rmcp-orphan-recovery.md -- operator /ask 2026-11-23: promote the whole rmcp program (supersedes D51)
75. agent/plans/PLAN-rmcp-remote-worker.md -- operator /ask 2026-11-23: promote the whole rmcp program (supersedes D51)
76. agent/plans/PLAN-rmcp-docs.md -- operator /ask 2026-11-23: promote the whole rmcp program (supersedes D51)
77. agent/plans/PLAN-stripe-disable.md -- operator /ask 2026-11-23 (#0831560e): one server-enforced BILLING_STRIPE flag, default off, disables checkout, portal, plan switching, webhook and admin Stripe pages on deploy
78. agent/plans/PLAN-forensics-capture.md -- operator /ask 2026-11-23 (#772cfd55), program agent/programs/breach-forensics: renet eBPF flow and file-open capture, three levels and spike trigger, collector and signed sectioned spool
79. agent/plans/PLAN-forensics-shipping.md -- operator /ask 2026-11-23 (#772cfd55), program agent/programs/breach-forensics: licence-minted create-only log shipping, locked evidence bucket, compaction, quotas, FIFO past the 7-day lock, paid-only claim
80. agent/plans/PLAN-forensics-detection.md -- operator /ask 2026-11-23 (#772cfd55), program agent/programs/breach-forensics: Go-native offline detectors on machine and server (WASM), SIMD dispatch, signed model bundles on data.rediacc.com
81. agent/plans/PLAN-forensics-investigation.md -- operator /ask 2026-11-23 (#772cfd55), program agent/programs/breach-forensics: incident timeline, Verify evidence, Declare incident with deadline clocks, step-up access, Ask AI, rdc incident/forensics verbs
82. agent/plans/PLAN-forensics-alerts-notices.md -- operator /ask 2026-11-23 (#772cfd55), program agent/programs/breach-forensics: anomaly notices with offline delivery, Rediacc security-incident notices, security contact, security.txt, CRA intake
83. agent/plans/PLAN-forensics-reports.md -- operator /ask 2026-11-23 (#772cfd55), program agent/programs/breach-forensics: staged signed incident reports as PDF, JSON and STIX with QR verify and the regulatory field map
84. agent/plans/PLAN-forensics-docs-legal.md -- operator /ask 2026-11-23 (#772cfd55), program agent/programs/breach-forensics: forensics docs and the corrected legal and marketing wording, last step of the program
85. agent/plans/PLAN-unlimited-writers.md -- operator ruling #3ca908ee 2026-11-23: remove the writer cap, the lease tree cap and every refusal and doc line built on them, at every effort level
86. agent/plans/PLAN-drain-throughput.md -- operator 2026-11-25 (#ff417210): speedup plan from the drain consult; P1 load-reducing; measure the 3-minute writer stalls, cheaper lease verification, reviews and landing inside the loop, live runners every round; re-measure after the WSL2 to Linux move
87. agent/plans/PLAN-native-host-rdc-feedback.md -- operator 2026-11-25: restore rdc feedback and native-host fixes; libsecret with keyring fallback, VS Code, disk temp, credsStore removal
88. agent/plans/PLAN-host-temp-disposal.md -- operator rulings ASKED:2026-11-26T09:17Z and 09:19Z (request relayed by session developer-09, #0dd9a99d): grace 30 minutes, temp on disk with every leak fixed at its source, hooks-only sweep that deletes after grace and reports what it removed; P1 for SSD wear (755 GB written in 18 h) and /tmp inode exhaustion.
89. agent/plans/PLAN-cf-token-hardening.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
90. agent/plans/PLAN-nightly-green.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
91. agent/plans/PLAN-backup-schedule-origin-guard.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
92. agent/plans/PLAN-release-credits-compliance.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
93. agent/plans/PLAN-reggate-debt-collection.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
94. agent/plans/PLAN-retire-nightlies-and-mentions.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
95. agent/plans/PLAN-renet-i18n-baseline-drain.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
96. agent/plans/PLAN-datastore-migrate-correctness.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
97. agent/plans/PLAN-backup-toc-exact-opt-in.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
98. agent/plans/PLAN-vscode-browser-exposure.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
99. agent/plans/PLAN-release-notes.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
100. agent/plans/PLAN-pr-path-ephemeral-credentials.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
101. agent/plans/PLAN-plan-verbs.md -- operator /ask ASKED:2026-11-27T05:35Z: promoted from Generated to feed writers-now
102. agent/plans/PLAN-windows-lane.md -- operator instruction relayed by console-6c 2026-11-27: promote and implement
103. agent/plans/PLAN-config-sealed-local.md -- operator /ask ASKED:2026-11-27 (four decisions in the plan header): seal remote-enabled local configs by default
104. agent/plans/PLAN-proxied-licence-tunnel-auth-fix.md -- finding fix from bench runner pass r89 (#4222addb): proxied repo create, fork and licence retire refused by the executor egress
105. agent/plans/PLAN-executor-account-routes.md -- operator /ask ASKED:2026-11-27T09:21Z ("promote as approved"): one shared executor account-route table; folds PL1-PL3 licence routes in
106. agent/plans/PLAN-pricing-plan-model.md -- operator /ask 2026-11-27 in session e08d0be9 (plans written first, then promoted in QUEUE.md; "plans will be promoted and approved"): pricing redesign, first plan: per-licence prices from the catalog, CPU ceilings, user and repository caps, COMMUNITY floor without hosted R2, one effective-limit resolver
107. agent/plans/PLAN-pricing-partner-directory.md -- operator /ask 2026-11-27 in session e08d0be9 (plans written first, then promoted in QUEUE.md; "plans will be promoted and approved"): pricing redesign: opt-in public Find-a-partner directory at launch and the /partners value page
108. agent/plans/PLAN-pricing-seat-repo-caps.md -- operator /ask 2026-11-27 in session e08d0be9 (plans written first, then promoted in QUEUE.md; "plans will be promoted and approved"): pricing redesign: member and original-repository caps enforced; Depends-On PLAN-pricing-plan-model.md
109. agent/plans/PLAN-pricing-cpu-ceiling.md -- operator /ask 2026-11-27 in session e08d0be9 (plans written first, then promoted in QUEUE.md; "plans will be promoted and approved"): pricing redesign: logical-CPU ceiling per machine with 30-day grace and large-machine passes; Depends-On PLAN-pricing-plan-model.md
110. agent/plans/PLAN-pricing-free-professional.md -- operator /ask 2026-11-27 in session e08d0be9 (plans written first, then promoted in QUEUE.md; "plans will be promoted and approved"): pricing redesign: self-attested free Professional, startup programme, upgrade popups; Depends-On plan-model and seat-repo-caps
111. agent/plans/PLAN-pricing-billing-upgrade.md -- operator /ask 2026-11-27 in session e08d0be9 (plans written first, then promoted in QUEUE.md; "plans will be promoted and approved"): pricing redesign: billing profile with VIES, instant upgrade, manual invoice 14+7 days, root-token controls, 30-day R2 restore-only; Depends-On plan-model and PLAN-stripe-disable.md
112. agent/plans/PLAN-pricing-coupons.md -- operator /ask 2026-11-27 in session e08d0be9 (plans written first, then promoted in QUEUE.md; "plans will be promoted and approved"): pricing redesign: coupon campaigns with stacking boosts, managed from admin UI and root API tokens; Depends-On plan-model and billing-upgrade
113. agent/plans/PLAN-pricing-public-calculator.md -- operator /ask 2026-11-27 in session e08d0be9 (plans written first, then promoted in QUEUE.md; "plans will be promoted and approved"): pricing redesign: server-only estimate and non-binding quote API, partner lead routing, pricing page with Custom tier and VAT toggle; Depends-On plan-model and partner-directory
114. agent/plans/PLAN-account-api-health.md -- operator 2026-11-28 (ASKED:2026-11-28T10:44Z and 10:49Z; order ~10:55Z: promote all four and implement in parallel) after the account API outage of the 07:13Z edge release
115. agent/plans/PLAN-cloud-inventory.md -- pulled in as an unfinished prerequisite of PLAN-preprod-simulation.md (Depends-On), 2026-11-28
116. agent/plans/PLAN-preprod-simulation.md -- operator 2026-11-28 (ASKED:2026-11-28T10:44Z and 10:49Z; order ~10:55Z: promote all four and implement in parallel) after the account API outage of the 07:13Z edge release
117. agent/plans/PLAN-ciquick-gate-contract.md -- operator 2026-11-28 (ASKED:2026-11-28T10:44Z and 10:49Z; order ~10:55Z: promote all four and implement in parallel) after the account API outage of the 07:13Z edge release
118. agent/plans/PLAN-netaudit-cost.md -- operator /ask ASKED:2026-11-29T09:59Z "Make the feature cheaper": the renet netaudit capture is over its D14 budget (3% network, 5% file open/close) on every machine measured with the honest method (renet fd309215); make it cheaper, limits unchanged, no skip
119. agent/plans/PLAN-ui-defect-classes.md -- operator order ASKED:2026-11-30T11:10Z: promote the new plans of 2026-11-30 and implement them all in parallel
120. agent/plans/PLAN-cli-vocabulary.md -- operator order ASKED:2026-11-30T11:10Z: promote the new plans of 2026-11-30 and implement them all in parallel
121. agent/plans/PLAN-ai-composer.md -- operator order ASKED:2026-11-30T11:10Z: promote the new plans of 2026-11-30 and implement them all in parallel
122. agent/plans/PLAN-page-docs.md -- operator order ASKED:2026-11-30T11:10Z: promote the new plans of 2026-11-30 and implement them all in parallel
123. agent/plans/PLAN-ai-context-feedback.md -- operator order ASKED:2026-11-30T11:10Z: promote the new plans of 2026-11-30 and implement them all in parallel
124. agent/plans/PLAN-console-dock-prompt.md -- operator rulings ASKED:2026-12-01T05:30Z (worklist #93f13cf6): fixed rdc prefix, list above with a side card, dock runs as context cards in an open AI conversation; plus the 2026-12-01 chat page height and header chip reports
125. agent/plans/PLAN-console-form-layout.md -- operator rulings ASKED:2026-12-01 (worklist #1333ac9c): side labels, the description behind an info icon, machine, repository and storage first
126. agent/plans/PLAN-console-run-timings.md -- operator rulings ASKED:2026-12-01 (worklist #073783b0): per-step timings as a stacked bar with a card in the AI chat panel, the centre run result and the Jobs page, stored on console_runs
127. agent/plans/PLAN-portal-shell.md -- operator rulings 2026-12-01 (worklist #cda6f1ee, #b44ab8fc): claude.ai-style left menu with Permissions and AI providers in Settings, an Inventory home of per-machine cards with a usage strip, server-side limit requests an admin approves, a tabbed Ctrl+K search, and the AI chat panel appearing with the first run
128. agent/plans/PLAN-chat-sync-share.md -- operator ruling 2026-12-01 (worklist #984b8384): chat sync across tabs and devices, team sharing
129. agent/plans/PLAN-canary-on-clusters.md -- pulled in as an unfinished prerequisite of PLAN-ai-security-fixes-mobile.md (Depends-On), 2026-12-01
130. agent/plans/PLAN-ai-security-fixes-mobile.md -- operator rulings 2026-12-01 (worklist #1bb3ca36, #8de41bed): agentic operations: findings, babysitter, unattended window, advisories, approvals, feedback, alerts, mobile
131. agent/plans/PLAN-config-unlock-security.md -- operator rulings 2026-12-01 (worklist #cd7d8ce5, #2829493f, #acea06dd): unlock and approval keys, safe mode and Dangerously allow, member key pairs, browser hardening, sealed command service with slices, company executor keys, SSH passes
132. agent/plans/PLAN-agent-tree-lifecycle.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
133. agent/plans/PLAN-legal-wording-consistency.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
134. agent/plans/PLAN-config-editor.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
135. agent/plans/PLAN-tutorial-recorder-licence.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
136. agent/plans/PLAN-fix-upgrade-drills-flat-daemon-bringup.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
137. agent/plans/PLAN-ghcr-registry-cleanup.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
138. agent/plans/PLAN-stop-hook-retro-20261117.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
139. agent/plans/PLAN-stop-hook-retro-20261122.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
140. agent/plans/PLAN-stop-hook-retro-20261125.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
141. agent/plans/PLAN-stop-hook-retro-20261202.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
142. agent/plans/PLAN-cluster-crosssite-transport.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
143. agent/plans/PLAN-csi-staging-redesign.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
144. agent/plans/PLAN-kubelet-cgroup-rediacc-slice.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
145. agent/plans/PLAN-cluster-live-proofs.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
146. agent/plans/PLAN-multicluster-local-suite.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
147. agent/plans/PLAN-terms-region-notice.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
148. agent/plans/PLAN-www-funnel-truthfulness.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
149. agent/plans/PLAN-partner-sales-track.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
150. agent/plans/PLAN-cncf-conformance.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
151. agent/plans/PLAN-family-loop-migrate.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
152. agent/plans/PLAN-zot-manifest-list-commit.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
153. agent/plans/PLAN-first-release-checks.md -- operator promotion ASKED:2026-12-02T11:05Z (group review of the generated queue, 2026-12-02)
154. agent/plans/PLAN-funnel-metrics.md -- operator rulings ASKED:2026-12-02T11:15Z: server-side funnel metrics replace portal analytics, P2
155. agent/plans/PLAN-ai-ask-form.md -- operator idea 2026-12-01T16:56Z and rulings ASKED:2026-12-01T17:17Z, 17:29Z, 2026-12-02 hide passwords from the agent: AI dynamic info-gathering form, P1
156. agent/plans/PLAN-config-modes.md -- operator rulings ASKED:2026-12-03T07:30Z and 07:36Z: org settings configs-per-team and team isolation, encrypted names, v2 whole-CEK grant removed first
157. agent/plans/PLAN-org-security-levels.md -- operator rulings ASKED:2026-12-03T08:04Z and 08:09Z: full governance package, identity settings first, three presets plus Custom, checklist, drift alert, loosening approval, compliance export
158. agent/plans/PLAN-config-change-awareness.md -- operator rulings ASKED:2026-12-03: bell piggyback delivery, auto-apply except a dirty Config editor, smart merge, who-changed for all readers, Teams-style bell popups
159. agent/plans/PLAN-identity-sso.md -- operator rulings ASKED:2026-12-03T08:48Z: free options only, safety rules first, social sign-in on all plans, OIDC/domains/JIT from Professional, enforcement/SCIM/group mapping from Business, IdP MFA opt-in for sign-in only, SAML and LDAP on dedicated instances only
160. agent/plans/PLAN-ui-findings-docs-proof.md -- operator rulings ASKED:2026-12-03T09:04Z to 10:15Z: one plan-limit table, docs proof system with agent-confirmed triage, local seeded screenshots (English, light, WebP), Dock + Runs history with run details, command line, chat feedback, settings fixes, English docs then 12 locales
161. agent/plans/PLAN-landing-all.md -- operator ruling ASKED:2026-12-03T10:22Z (Everything in one plan): resolver table and merge drivers, land --all, generated outputs owned by landing, migration renumbering, worktree refresh, safe worklist ids and leases, --plan-boxes, zdiff3
162. agent/plans/PLAN-proof-tree.md -- operator ruling ASKED:2026-12-03T13:38Z (All of it, incl. a proof tree) and the batch addition: A1 out of vm:check, pinned --commit --changed, lease writers at CPUWeight=20, per-phase admission digests, deploy records by ancestor plus digest, a detached proof tree, the LP5 snapshot rule with a handover re-proof, one batch cycle over vm, bench and hostinger
163. agent/plans/PLAN-run-animations.md -- operator ruling ASKED:2026-12-03T14:29Z (Adopt the package's design): per-command animation specs as contract-generated data plus overlays, a sequenced run-event contract from renet through the CLI, a reducer with 12 family renderers and a StepList, a ratcheted coverage gate; supersedes C29 and PLAN-console-animations D1
164. agent/plans/PLAN-email-templates.md -- operator ruling ASKED:2026-12-03T17:54Z, #47336b1f
165. agent/plans/PLAN-box-lease-binding.md -- operator ruling ASKED:2026-12-03T18:50Z, #a754bf73
166. agent/plans/PLAN-settings-ui-components.md -- operator rulings ASKED:2026-12-04T05:30Z and 05:38Z, program agent/programs/settings-ui
167. agent/plans/PLAN-settings-ui-migration.md -- operator rulings ASKED:2026-12-04T05:30Z and 05:38Z, program agent/programs/settings-ui
168. agent/plans/PLAN-settings-ui-gates.md -- operator rulings ASKED:2026-12-04T05:30Z and 05:38Z, program agent/programs/settings-ui
169. agent/plans/PLAN-app-chrome.md -- operator ruling ASKED:2026-12-06T09:44Z, the ui-refresh brief regrouped into four surface plans with single-file ownership (agent/programs/ui-refresh/02-decisions.md)
170. agent/plans/PLAN-ui-themes.md -- operator ruling ASKED:2026-12-06T09:44Z, the ui-refresh brief regrouped into four surface plans with single-file ownership (agent/programs/ui-refresh/02-decisions.md)
171. agent/plans/PLAN-run-result-store.md -- operator ruling ASKED:2026-12-06T09:44Z, the ui-refresh brief regrouped into four surface plans with single-file ownership (agent/programs/ui-refresh/02-decisions.md)
172. agent/plans/PLAN-chat-surface.md -- operator ruling ASKED:2026-12-06T09:44Z, the ui-refresh brief regrouped into four surface plans with single-file ownership (agent/programs/ui-refresh/02-decisions.md)
173. agent/plans/PLAN-sma-foundation.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
174. agent/plans/PLAN-sma-security-first.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
175. agent/plans/PLAN-sma-guardrails.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
176. agent/plans/PLAN-sma-secrets.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
177. agent/plans/PLAN-sma-command-knowledge.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
178. agent/plans/PLAN-sma-chat-loop.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
179. agent/plans/PLAN-sma-gpu-check.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
180. agent/plans/PLAN-sma-executor-cost.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
181. agent/plans/PLAN-sma-onprem-ai.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
182. agent/plans/PLAN-sma-byo-relay.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
183. agent/plans/PLAN-sma-content-translation.md -- operator ruling ASKED:2026-12-06T21:11Z, small-model-ai program (agent/programs/small-model-ai/)
184. agent/plans/PLAN-fu-security-now.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
185. agent/plans/PLAN-fu-signed-updates.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
186. agent/plans/PLAN-fu-legal.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
187. agent/plans/PLAN-fu-secrets.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
188. agent/plans/PLAN-fu-foundation.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
189. agent/plans/PLAN-fu-foundation-cluster.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
190. agent/plans/PLAN-fu-detection.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
191. agent/plans/PLAN-fu-rehearsal.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
192. agent/plans/PLAN-fu-cluster-rehearsal.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
193. agent/plans/PLAN-fu-approvals.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
194. agent/plans/PLAN-fu-apply.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
195. agent/plans/PLAN-fu-surfaces.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
196. agent/plans/PLAN-fu-cluster-apply.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
197. agent/plans/PLAN-fu-docs-translation.md -- operator ruling ASKED:2026-12-07T13:24Z, fork-upgrades program (agent/programs/fork-upgrades/), rulings F1-F42, D1-D6, I1-I8; wave order
198. agent/plans/PLAN-openbao-migration.md -- operator ruling ASKED:2026-12-08T17:56Z, self-hosted OpenBao at bao.rediacc.io; plan written on the operator request at ~19:3xZ
199. agent/plans/PLAN-local-load-github-feed.md -- operator rulings ASKED:2026-12-09T09:41Z and 10:04Z, local load and GitHub feed
200. agent/plans/PLAN-machine-access-approvals.md -- operator ruling ASKED:2026-12-10T20:03Z, approved and promoted
201. agent/plans/PLAN-writer-chains-and-floor.md -- operator ruling ASKED:2026-12-11T04:03Z, writer chains plus verification floor as one plan
202. agent/plans/PLAN-route-selftests-through-controls-lib.md -- triage verdict PLAN+SUBAGENT on #eeca0e01: 45 hand-rolled gate self-tests move onto scripts/lib/controls.ts
203. agent/plans/PLAN-dora-incident-reporting.md -- operator ruling ASKED:2026-12-14T15:40Z, promote it now: regime layer, DORA clocks and reports, the priced add-on
204. agent/plans/PLAN-post-quantum.md -- operator ruling ASKED:2026-12-17T05:50Z: promote both, they hold the most blocked boxes (post-quantum PQ2 35, approval-tap AP7/AP6 26)
205. agent/plans/PLAN-cli-approval-tap.md -- operator ruling ASKED:2026-12-17T05:50Z: promote both, they hold the most blocked boxes (post-quantum PQ2 35, approval-tap AP7/AP6 26)
206. agent/plans/PLAN-free-tier-org-binding.md -- operator decisions 2026-12-17 on free-tier abuse, relayed by the cyber side session; phase 3 (renet and CLI)
207. agent/plans/PLAN-account-deadline-jobs.md -- operator decision ASKED:2026-12-17T15:06Z (9): retention preview and store verify as background jobs
208. agent/plans/PLAN-d1-recovery-readiness.md -- operator ruling ASKED:2026-12-18T10:25Z, D1 recovery readiness
209. agent/plans/PLAN-land-queue-speed.md -- operator ruling ASKED:2026-12-19T06:07Z, all six land-queue fixes in one plan, implemented inline
210. agent/plans/PLAN-worklist-retirement.md -- operator ruling ASKED:2026-12-19T10:54Z, retire the worklist backlog and stop the inflow, inline
211. agent/plans/PLAN-land-queue-speed-2.md -- operator ruling ASKED:2026-12-19T17:56Z, all four speed-ups by the lead, batches of 8 mixed, quiet push run, clear the 64 failing gates

## Generated

<!-- queue:generated:begin -->
1. agent/plans/PLAN-console-private.md -- P1, proposed, in progress (2 of 32 boxes ticked)
2. agent/plans/PLAN-haiku-model-routing.md -- P1, executing, in progress (11 of 20 boxes ticked)
3. agent/plans/PLAN-release-channel-consistency.md -- P1, approved, in progress (2 of 23 boxes ticked)
4. agent/plans/PLAN-elite-to-onprem-rename.md -- P3, proposed, in progress (2 of 19 boxes ticked), dep-blocked
5. agent/plans/PLAN-stripe-removal.md -- P3, active, in progress (2 of 3 boxes ticked)
6. agent/plans/PLAN-tutorial-rerecord.md -- P3, proposed, in progress (1 of 7 boxes ticked), dep-blocked
7. agent/plans/PLAN-stop-hook-retro-20261209.md -- P2, ready, not started
8. agent/plans/PLAN-release-path-protection-2027.md -- P3, approved, not started
<!-- queue:generated:end -->
