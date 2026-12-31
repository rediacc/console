// Watchdog - monitors workflow jobs, uses AI to classify failures, and manages retries. Polls every 30 seconds, exits when the workflow completes or a failure requires action.
//
// Runs as a CHAIN of short generations on ubuntu-slim (ops-watchdog-monitor.yml): the 1-vCPU runner's 15-minute job cap is a hard platform limit, so instead of one long monitor job, each generation polls until WATCHDOG_DEADLINE_SECONDS
// and then reports `continue=true` for the workflow to dispatch the next
// generation. Every terminal path (force-cancel done, rerun dispatched, run completed, mass-cancel observed) returns WITHOUT that output, ending the chain. All decision state is re-derived from the API each poll, so a fresh generation picks up exactly where the last one left off.
//
// On first failure: AI classifies logs as transient or code-change. - Transient: the chain holds a PENDING RERUN. Classification of further failures stops, the chain waits for the run to complete, then reruns every failed job itself (POST .../rerun-failed-jobs) and keeps monitoring attempt 2 with a reset generation. There is no separate rerun workflow: that split only existed
// because the old in-run watchdog died with the run it monitored, and the chain does not. - Code-change: force-cancels immediately (no point waiting for other jobs). - AI unavailable: retries ONLY when a failing job matches WATCHDOG_RETRY_ALLOWLIST_PATTERNS.
//
// READ THAT PRECISELY: the allowlist decides whether a rerun FIRES, not which jobs come back. GitHub's rerun re-runs EVERY non-successful job in the run, so once the trigger is met the blast radius is the whole run. Observed live on run 30402596980: `Build (Docker) / Devcontainer (amd64)` is on neither the retry allowlist nor the no-retry list, hit its own 30-minute timeout, and
// came back on attempt 2 anyway -- succeeding in 5m35s against a 5m29s norm. That was the outcome we wanted, but it is not the outcome the allowlist promised, and the two layers should not be confused when tuning either.
//     (the ones that boot VMs or pull images); everything else fails fast.
// See evaluateRetryEligibility -- this used to be "retry everything", which meant every failure in the repo was retried on a judgment nobody made. On attempt 2+: force-cancels without retry.
//
// TIME BUDGETS (PLAN-ci-time-budget T4.2/T4.3): a live job over its budget force-cancels the pipeline, and a job killed at its timeout is never retried -- EXCEPT a stall in an INFRA step (a package install, KVM/VM setup, an image build or pull; INFRA_STEP_PATTERNS). Ruling #f8b7f499 (2026-10-22) routes that one to the transient retry path, capped by MAX_ATTEMPTS, after run 39766647743 lost three attempts to runner slowness with
// nothing failing. A slow TEST step is still a no-retry cancel. See evaluateInfraStallRetry.
//
// TWO THINGS THE WATCHDOG MUST NOT DO, both learned the hard way: - It must never cancel a `schedule` run. Cancelling rewrites the run's conclusion from `failure` to `cancelled`, which reads as "superseded, ignore" -- and that is exactly how twelve consecutive red nightlies went unnoticed. See evaluateCancelExemption. - It must never rerun a job without first persisting that job's
// log. The rerun makes attempt 1's logs unreachable, so retrying blind destroys the evidence needed to tell a real break from a flake. See persistJobLog.
//
// Required env vars: WATCHDOG_EXCLUDE_PATTERNS - Comma-separated job name patterns to exclude from monitoring WATCHDOG_NO_RETRY_PATTERNS - Comma-separated job name patterns that should never auto-retry WATCHDOG_INSTALL_VALIDATION_PATTERNS - Comma-separated job name patterns identifying install-validation jobs WATCHDOG_RETRY_ALLOWLIST_PATTERNS - Comma-separated job name patterns
// retryable when the classifier is down
//
// Optional env vars (chained mode; when unset the script monitors its own run, reading PR context from the event payload as it always did): WATCHDOG_TARGET_RUN_ID - CI run to monitor (a dispatched generation's own context.runId is the watchdog run, not the target) WATCHDOG_PR_NUMBER - PR number for live label reads WATCHDOG_DEADLINE_SECONDS - hand off to the next generation after
// this long WATCHDOG_PENDING_RERUN - 'true' when a prior generation classified a
//                                 failure as transient; wait + rerun mode
// WATCHDOG_SKIP_RERUN - 'true' when rediacc_ci.ci.check_rerun_attempt (the dumb, deterministic attempt-cap backstop, run as a separate workflow step) refused the rerun
//
// Optional env vars (AI failure classification, DeepSeek V4 Pro via Cloudflare's OpenAI-compatible /ai/v1/chat/completions endpoint): CLOUDFLARE_API_TOKEN - Cloudflare API token with Workers AI permission CLOUDFLARE_ACCOUNT_ID - Cloudflare account ID
//
// Optional env vars (failure-log capture): WATCHDOG_LOG_CAPTURE_DIR - directory to write failed jobs' COMPLETE logs
//                                 into before any rerun; the workflow uploads it
//                                 as an artifact. Unset = no capture.
//
// Labels (PR context only, read LIVE at every decision, see refreshPrLabels): no-auto-retry - Skip AI + retry entirely (force-cancel immediately). no-auto-cancel - a FAILED job no longer cancels the run, so every job reports; a live job over its time budget still does (see evaluateCancelExemption).
//
// Usage (from actions/github-script):
//   script: return await require('./.ci/scripts/ci/watchdog-monitor.cjs')({github, context, core})

const {
  WK_ANTHROPIC_API_BASE,
  WK_CF_API_BASE,
  WK_GH_ORIGIN,
} = require('../../../scripts/ci/well-known.cjs');

// A downloaded release binary that will not execute is normally a truncated or stale CDN download (transient). It is a corrupt build only when no platform's install validation survives it. The classifier prompt says as much, but a prompt is advice; this signature + cross-job check is the enforcement.
const BINARY_EXEC_FAILURE_RE =
  /is not a valid application for this OS platform|cannot execute binary file|Exec format error/i;

const matchesPatterns = (name, patterns) => patterns.some((p) => name.includes(p));

// Jobs whose force-cancel fires INSTANTLY, without waiting for the drain below. Per CLAUDE.md a Review Gate failure means review feedback is outstanding, not that code is broken: there is no sibling verdict worth collecting, so holding the run open for one buys nothing. Nothing else skips the drain.
const NO_DRAIN_PATTERNS = ['Review Gate'];

// Run events the watchdog must never cancel.
//
// `workflow_dispatch` is here for a reason that is easy to miss. `ci.yml`'s dispatch path IS the nightly rehearsal, and its own header calls it "schedule-equivalent BY CONSTRUCTION". That claim was false on the single dimension that matters most: with only `schedule` exempt, a rehearsal whose gate failed got force-cancelled and reported `cancelled`, so the rehearsal reproduced the
// laundering bug instead of proving its absence. A tool built to prove the nightly is honest cannot itself be dishonest in the same way.
//
// It is also the right answer independent of the rehearsal. Force-cancelling exists to stop burning runners on a run that a newer push has already superseded. Nothing supersedes a dispatch: a human asked for it deliberately, there is no later commit implying they stopped caring, and the conclusion is the entire product of the run. Cancelling it destroys the only thing it was
// for. Retry handling is separate and unaffected, so a flaky leg in a dispatched
// run is still re-run; only the conclusion-rewriting cancel is withheld.
const CANCEL_EXEMPT_EVENTS = ['schedule', 'workflow_dispatch'];

// A cancelled job that ran this long or longer is classified as killed by its timeout (a budget violation) and is not auto-retried unless it stalled in an infra step (ruling #f8b7f499, evaluateInfraStallRetry). The per-job budget (PLAN-ci-time-budget T4.3); STUCK_THRESHOLD_MIN overrides it.
const DEFAULT_STUCK_THRESHOLD_MIN = 15;

// The failure annotation GitHub writes on a job it killed for exceeding its `timeout-minutes`. Measured 2026-09-30 with `gh api repos/rediacc/console/check-runs/106268923515/annotations` (Quality / Branch, run 35571489498, conclusion `cancelled`): "The job has exceeded the maximum execution time of 12m0s", followed by "The operation was canceled.". The
// same wording was found at 15m0s, 20m0s, 45m0s and 6h0m0s. A cancel by a person, a newer push or this watchdog reads "The run was canceled forcefully by @<actor>" instead. The job conclusion alone cannot tell the two apart: both are `cancelled`. Matched from "has exceeded" so an older "The job running on runner <x> has exceeded ..." spelling still counts.
const TIMEOUT_KILL_ANNOTATION_RE =
  /has exceeded the maximum execution time of (?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?(?:\s*(\d+) minutes)?/i;

/**
 * Was this job killed by its own `timeout-minutes`? Reads the check run's annotations (a job id is its check-run id). Returns `{ message, timeoutMin }` for the timeout annotation, `timeoutMin` null when the duration cannot be parsed, or null when no annotation says so. Pure, so the gate tests drive it directly.
 */
function findTimeoutKillAnnotation(annotations) {
  for (const a of annotations || []) {
    const message = String(a?.message || '');
    const m = TIMEOUT_KILL_ANNOTATION_RE.exec(message);
    if (!m) continue;
    const [, h, min, s, legacyMin] = m;
    let timeoutMin = null;
    if (legacyMin !== undefined) timeoutMin = Number(legacyMin);
    else if (h !== undefined || min !== undefined || s !== undefined)
      timeoutMin = Number(h || 0) * 60 + Number(min || 0) + Number(s || 0) / 60;
    return { message: message.trim(), timeoutMin };
  }
  return null;
}

// Per-job budget exemption caps, in minutes (PLAN-ci-time-budget "Exemption caps 2026-09-28", #d5ba825c, and ruling #fc4f34f8): the jobs whose fixed VM preparation keeps them over the ordinary per-job budget are judged against their ruled `timeout-minutes` instead. Keyed by the job's own display name (the segment after the last " / ", without a " (matrix)" suffix), so "Tests + Infra / E2E K8s Ceph" matches
// and "E2E K8s" does not. The same numbers live in `JOB_BUDGET_CAPS[].timeoutMinutes` of scripts/gates/check-lane-budget.ts; test_gate_watchdog_budget.py reds when the two disagree.
const JOB_BUDGET_CAPS = [
  // Operator ruling #a74699b5 (2026-10-25, "Cap it at 45 min"): suite 26 holds a 30-minute per-test ceiling, so the job cannot fit 15; its timeout-minutes in ct-tests.yml is 45.
  { job: 'E2E Backup Browse-At', budgetMin: 45 },
  { job: 'E2E K8s Ceph', budgetMin: 25 },
  { job: 'E2E K8s Multinode', budgetMin: 30 },
  // Operator ruling #fc4f34f8 (2026-09-30): the non-apt Ceph Workers matrix, one leg per distro ("... / E2E Ceph Workers non-apt (fedora-43)").
  { job: 'E2E Ceph Workers non-apt', budgetMin: 20 },
  // Operator ruling #153aace7 (2026-09-30): measured maxima sit at or over 15.
  { job: 'E2E Workers', budgetMin: 20 },
  { job: 'E2E Ceph Workers', budgetMin: 20 },
  // Ruling #4b9be429 (2026-10-22, "Raise limits to measured"): E2E Ceph p90 14 / timeout 15, 20 until the merge of branch 1121-1, its timeout-minutes in ct-tests.yml. Exact match only, so it never reaches "E2E Ceph Workers".
  { job: 'E2E Ceph', budgetMin: 20 },
  // Keyed by the full segment: "Renet (Full)" must not reduce to "Renet", which other Renet jobs share.
  { job: 'Renet (Full)', budgetMin: 20 },
  // Ruling #23e93715 (2026-10-19): Renet embed assets p90 13 / timeout 15, 20 until the merge of branch 1121-1, its timeout-minutes in ct-tests.yml and ci-ops-test.yml.
  { job: 'Renet embed assets', budgetMin: 20 },
  // #641f4f0e (2026-10-06, deferral DEFAULT executed): main-only, it promotes the whole edge channel (1,123 objects and growing) where a PR promotes its own (69); main measured 11.2-14.6 min for a month, then cancelled twice at 15.7 (run 37394654719).
  { job: 'Validate Promotion', budgetMin: 20 },
];

/** The one-line reason recorded for a job that ended failed, timed out, stuck or cancelled. */
function jobEndReason(isFailed, timeoutKill, isStuck, jobMin) {
  if (isFailed) return 'Job failed';
  if (timeoutKill) {
    return `Job killed by its timeout-minutes after ${jobMin}m (${timeoutKill.message})`;
  }
  if (isStuck)
    return `Job stuck (ran ${jobMin}m before cancellation -- likely timeout-minutes expiry)`;
  return 'Job cancelled (likely manual / supersession)';
}

/** The job's own display name: the segment after the last " / " (a reusable-workflow caller prefix), with any trailing " (matrix, leg)" suffix removed. */
function jobBaseName(name) {
  const segment = String(name || '')
    .split(' / ')
    .pop();
  return segment.replace(/ \([^()]*\)$/, '');
}

/**
 * When the job actually began running, in ms, or null when it never ran.
 *
 * NOT `job.started_at`: the jobs API fills it for a job still waiting for a runner, equal to `created_at`
 * (run 36709808117: "Quality / Gate tests" queued behind the 20-job concurrency limit showed started_at =
 * created_at, zero steps, and was cancelled as "ran 15.3m (budget 15m)" without ever running). The first
 * step's start is the job's real start; a job with no started step has not run and cannot be over budget.
 */
function jobRunStartMs(job) {
  // No `steps` field at all (a caller that never fetched them) keeps the old started_at reading; the real API always sends the array, empty for a job that never ran.
  if (!Array.isArray(job.steps)) return job.started_at ? new Date(job.started_at).getTime() : null;
  const starts = job.steps
    .map((s) => (s?.started_at ? new Date(s.started_at).getTime() : Number.NaN))
    .filter((ms) => Number.isFinite(ms));
  return starts.length ? Math.min(...starts) : null;
}

/** The per-job budget for one job: its ruled exemption cap when JOB_BUDGET_CAPS names it, else the ordinary budget. */
function jobBudgetFor(name, defaultMin, caps = JOB_BUDGET_CAPS) {
  // The full segment first ("Renet (Full)"), then the base name without a matrix suffix ("E2E Workers").
  const segment = String(name || '')
    .split(' / ')
    .pop();
  const base = jobBaseName(name);
  const cap = caps.find((c) => c.job === segment) || caps.find((c) => c.job === base);
  return cap ? cap.budgetMin : defaultMin;
}

/**
 * May the watchdog cancel this run at all?
 *
 * WHY THIS EXISTS. Cancelling a run REWRITES ITS CONCLUSION. A run whose job
 * genuinely failed reports `conclusion: failure`; the same run, force-cancelled
 * by the watchdog, reports `conclusion: cancelled` -- and everything downstream
 * reads `cancelled` as "superseded by a newer push, ignore me". On a PR that is
 * fine, because a human is watching the PR and the next push supersedes it
 * anyway. On the NIGHTLY it is a disaster, because the nightly is the only thing
 * validating main (`full_suite` is `github.event_name != 'push'`, so
 * push-to-main runs no tests) and nobody is watching it.
 *
 * Measured 2026-07-27: `gh run list --workflow ci.yml --event schedule -L 12`
 * returned TWELVE `cancelled` and ZERO `success`, unbroken back to 2026-07-16.
 * Every one of those nights had a real, fixable gate failure. None of them were
 * noticed, because the run-level rollup said `cancelled`. The individual gate
 * breaks were the symptom; this laundering is why they survived twelve days.
 *
 * WHY IT LIVES IN CODE AND NOT IN A LABEL. Labels are read from the PR, and a
 * `schedule` run has no PR: `prNumber` is null and the label block never runs.
 * The nightly is structurally incapable of wearing a PR-side escape hatch, so
 * the only place this exemption can live is here.
 *
 * FAIL-CLOSED DIRECTION. An unknown or unreadable event is NOT exempt, so it
 * cancels exactly as it does today. The exemption only ever fires on a positive
 * match, which keeps the PR path byte-identical.
 */
/** The PR label that leaves a failing run uncancelled, so every job reports (PLAN-ci-time-budget: sharded jobs could not report while any early failure cancelled the run). A debugging aid: remove it once the branch is green. */
const NO_AUTO_CANCEL_LABEL = 'no-auto-cancel';

/**
 * Why a cancel is being asked for. The label answers one question only: "should a job that FAILED take the rest of the run down with it?". A live job over its time budget is a different question, and the label does not answer it: a held-open run that also ignored its budgets would have no upper bound on what one hung leg costs (operator ruling 2026-10-13, which kept the hold-open
 * label and asked that budgets stay enforced under it). The event exemption covers both causes, because it protects the run's CONCLUSION, which a budget cancel rewrites just as a failure cancel does.
 */
const CANCEL_CAUSE_FAILURE = 'failure';
const CANCEL_CAUSE_BUDGET = 'budget';

function cancelExemptReason(byEvent, byLabel, event) {
  if (byEvent) {
    return `run event "${event}" is cancel-exempt: cancelling would rewrite this run's conclusion from "failure" to "cancelled", which is what hid twelve consecutive red nightlies`;
  }
  if (byLabel) {
    return `the PR carries the "${NO_AUTO_CANCEL_LABEL}" label: a failed job does not cancel the run, so every job reports and the run concludes "failure" on its own`;
  }
  return '';
}

function evaluateCancelExemption({ runEvent, labels = [], cause = CANCEL_CAUSE_FAILURE }) {
  const event = String(runEvent || '');
  const byEvent = CANCEL_EXEMPT_EVENTS.includes(event);
  // The label yields only to a POSITIVE budget cause. An absent or unrecognised cause reads as a failure, so a call site that forgets to say why keeps the run open rather than cancelling past the label.
  const byLabel =
    !byEvent && cause !== CANCEL_CAUSE_BUDGET && (labels || []).includes(NO_AUTO_CANCEL_LABEL);
  return {
    exempt: byEvent || byLabel,
    event,
    byLabel,
    reason: cancelExemptReason(byEvent, byLabel, event),
  };
}

/**
 * Is this run merely SUPERSEDED by a newer push, rather than actually failing?
 *
 * WHY THIS EXISTS. Measured on real traffic 2026-07-30, watchdog run
 * 30534675663 monitoring run 30530991847:
 *
 *   [0m] Run: in_progress | Jobs: 10 done, 7 running, 0 queued, 0 failed, 2 cancelled
 *   Retrying: classifier returned transient at confidence 0.8
 *   ##[error]Job cancelled (likely manual / supersession): "Quality / Content"
 *   [1m] Run: in_progress | Jobs: 19 done, 1 running, 0 queued, 0 failed, 11 cancelled
 *   Workflow externally cancelled (11/19 jobs cancelled) - exiting
 *
 * A push created run 30534726467 fifteen seconds before that first poll, which
 * cancelled 30530991847 by concurrency group. That is the most ordinary event in
 * the repo. The watchdog nonetheless treated a superseded job as a failure: it
 * paid for a billed Workers AI classification and called `core.setFailed`, so
 * the watchdog job concluded `failure` for a run nobody broke.
 *
 * WHY THE EXISTING GUARD CANNOT COVER IT. The mass-cancellation check further
 * down only fires once `cancelled >= completed / 2`. During a supersession the
 * jobs flip a few at a time, so on the first poll that ratio is nowhere near
 * met -- here it was 2 of 10 -- and by the time it is met, `setFailed` has
 * already stuck to the step. A ratio cannot express "something newer replaced
 * me"; only the existence of a newer run can.
 *
 * This is the same class as the defect above: a conclusion that reads wrong.
 * Its cost is the mirror image. Laundering `failure` into `cancelled` hid twelve
 * red nightlies; reporting `failure` for a routine supersession trains the
 * operator to ignore watchdog reds, which would eventually hide a real one.
 *
 * FAIL-CLOSED DIRECTION, and it matters more here than anywhere else in this
 * file. A false positive means silently swallowing a genuine failure, so the
 * verdict needs all three of: no job actually failed, at least one was
 * cancelled, and a newer run demonstrably exists. An unreadable or failed
 * lookup passes `newerRunExists: false` and the run reports exactly as it does
 * today.
 *
 * Pure, so the policy is testable without a network round trip.
 */
function evaluateSupersession({ failedCount, normalCancelledCount, newerRunExists }) {
  const noFailures = Number(failedCount) === 0;
  const hasCancellations = Number(normalCancelledCount) > 0;
  const superseded = noFailures && hasCancellations && newerRunExists === true;
  return {
    superseded,
    noFailures,
    hasCancellations,
    reason: superseded
      ? 'a newer run exists for this workflow and branch, and no job in this run failed: these cancellations are a concurrency-group supersession, not a defect'
      : '',
  };
}

/**
 * May a pending transient-failure rerun still fire on a run that has completed?
 *
 * NOT ON A SUPERSEDED HEAD. A rerun re-enters the PR's concurrency group, and that group cancels in-progress runs, so retrying a run a newer push already replaced cancels the NEWER run: on 2026-09-27 the watchdog re-ran 5654536fe's run 36309389932 (attempt 2, 10:14:27Z) and the same second killed 6b7000c71's run 36311800722 in Initialize, sixteen jobs cancelled with nothing failing. The attempt cap still applies first.
 */
function evaluatePendingRerun({ attempt, maxAttempts, newerRunExists }) {
  if (attempt >= maxAttempts) {
    return { rerun: false, reason: `already at attempt ${attempt}/${maxAttempts}` };
  }
  if (newerRunExists === true) {
    return {
      rerun: false,
      reason:
        'a newer run exists for this workflow and branch; a rerun would join the concurrency group and cancel it',
    };
  }
  return { rerun: true, reason: 'attempt cap not reached and no newer run' };
}

/**
 * Ask GitHub whether a newer run exists for the same workflow and branch.
 *
 * Only ever called once the cheap local half of evaluateSupersession already
 * holds, so a healthy run pays nothing. Any error resolves to `false`, which is
 * the fail-closed answer: the run then reports exactly as it would have.
 */
async function hasNewerRun({ github, context, run }) {
  try {
    const { data } = await github.rest.actions.listWorkflowRuns({
      owner: context.repo.owner,
      repo: context.repo.repo,
      workflow_id: run.workflow_id,
      branch: run.head_branch,
      per_page: 20,
    });
    return (data.workflow_runs || []).some((r) => r.id !== run.id && r.run_number > run.run_number);
  } catch (e) {
    console.log(`[supersession] newer-run lookup failed, assuming NOT superseded: ${e.message}`);
    return false;
  }
}

/**
 * Should a failed job force-cancel the run, before any retry handling
 * downstream?
 *
 * A no-retry job (Quality, Review Gate) that genuinely FAILED cancels: a lint
 * or type error is deterministic, so there is nothing to classify and nothing
 * to retry. A CANCELLATION of the same job is not a verdict about the code, so
 * it falls through -- see the branch comment at the call site.
 *
 * `noDrain` rides along because the two questions share the pattern lists: a
 * Review Gate failure cancels the instant it is seen, while everything else
 * waits for its sibling no-retry lanes to settle so one round reports every
 * failing lane (see pendingNoRetryJobs).
 *
 * Extracted and exported so the ordering is testable against the REAL
 * WATCHDOG_NO_RETRY_PATTERNS rather than a copy.
 */
function evaluateNoRetryCancel({ jobName, isFailure, noRetryPatterns }) {
  const noDrain = matchesPatterns(jobName, NO_DRAIN_PATTERNS);
  const matchesNoRetry = matchesPatterns(jobName, noRetryPatterns);
  return {
    cancel: Boolean(isFailure) && matchesNoRetry,
    noDrain,
    matchesNoRetry,
  };
}

/**
 * A failure was not a confident code-change verdict. May it be RETRIED?
 *
 * WHY THIS EXISTS (issue #537). The classifier has been returning HTTP 402, so
 * `classifyFailure` falls back to `{ classification: 'transient', confidence: 0 }`
 * on every single failure. The retry branch only checks for a CONFIDENT
 * code-change verdict, so a confidence-0 fallback always lands in the retry
 * path: every failure in the repo, of every kind, has been auto-retried on the
 * strength of a judgment nobody made.
 *
 * That is only defensible while somebody reads the log afterwards, and nobody
 * does -- worse, the retry itself destroyed the log (see persistJobLog). The
 * 07-27 nightly is the receipt: `Stage Artifacts` failed on a deterministic,
 * perfectly reproducible empty-channel bug, and the watchdog spent a full
 * second attempt (~55 minutes of machine time) re-proving it before cancelling
 * anyway.
 *
 * So when the classifier cannot speak, retry ONLY the jobs whose failures are
 * known to be genuinely flaky -- the ones that boot VMs or pull images across
 * the network -- and fail everything else fast. A deterministic gate failure
 * should cost one attempt, not two.
 *
 * FAIL-CLOSED DIRECTION. Unknown job, empty allowlist, or a classifier that
 * cannot be reached all resolve to NO retry. The permissive answer requires a
 * positive match, so a typo in the allowlist costs an extra red round, never a
 * silent blind retry.
 *
 * Pure so the policy is testable against the REAL allowlist and the REAL job
 * names, not a copy of either.
 *
 * A REPEAT IS NEVER RETRIED (agent/plans/PLAN-tooling-speed.md D7). `repeat` is
 * evaluateRepeatFailure's verdict; when it says the job failed on the same step
 * with the same first error line on the previous attempt, the answer is no
 * retry whatever the classifier said, and whatever the allowlist says when the
 * classifier is out: a third identical red costs a full round and proves
 * nothing the second did not (nightly 44882769573: Renet BPF rebuild check red
 * on attempts 1, 2 and 3).
 */
function evaluateRetryEligibility({
  jobName,
  isFailure,
  classification,
  confidence,
  classifierAvailable,
  threshold,
  retryAllowlistPatterns,
  guardForced = false,
  repeat = null,
}) {
  if (repeat?.repeat) {
    return {
      retry: false,
      repeat: true,
      reason: `"${jobName}" ${repeat.reason} -- a retry would fail the same way, so it is not retried whatever the classifier or the allowlist says`,
    };
  }
  // OPERATOR DECISION 2026-07-30: for provisioning legs the ALLOWLIST BEATS a confident code-change verdict. This deliberately re-opens part of #537 and the trade was made with that stated, so it is recorded here rather than buried.
  //
  // What forced it: run 30540751569 job 90867219911. `Tests + Infra / E2E Ceph` failed on "failed to install Docker on node 21: ssh command failed: exit status 6" -- infrastructure -- and the classifier answered code-change at 0.9 with the reasoning "the error message indicates a setup error and E2E tests failed, which suggests a problem with the code under test". That is a
  // tautology over the words "Setup failed", not an analysis, and because 0.9 clears the threshold it suppressed the retry and cost a full red round on an allowlisted leg.
  //
  // Why the allowlist is the safer authority HERE specifically: membership is a hand-curated statement that a leg boots VMs or pulls images across the network, which is a claim about the JOB and cannot be wrong about a given failure the way a model's reading of a log can. The cost is bounded and small: MAX_ATTEMPTS caps this at ONE extra attempt.
  //
  // guardForced is the one thing that still wins, and it must. The binary-exec guard synthesises `code-change` at confidence 1 precisely to BLOCK a retry of a job that downloads and executes a released binary; letting a pattern match override that would silently defeat a deliberate safety check. No install-validation job matches the current allowlist, so this is defence in depth
  // rather than a live conflict, and it stays correct if either list moves.
  const allowlistOverridesVerdict =
    Boolean(isFailure) && !guardForced && matchesPatterns(jobName, retryAllowlistPatterns || []);

  if (classification === 'code-change' && confidence >= threshold) {
    if (allowlistOverridesVerdict) {
      return {
        retry: true,
        allowlistOverride: true,
        reason:
          `classifier returned code-change at confidence ${confidence}, but "${jobName}" is on the ` +
          `provisioning retry allowlist, which OVERRIDES the verdict (operator decision 2026-07-30): ` +
          `these legs boot VMs and pull images, so a model reading of the log is less reliable than the ` +
          `curated list. Bounded to one extra attempt by MAX_ATTEMPTS`,
      };
    }
    return {
      retry: false,
      reason: `classifier returned code-change at confidence ${confidence} (>= ${threshold}) -- a retry would re-prove a deterministic failure`,
    };
  }
  if (classifierAvailable) {
    return {
      retry: true,
      reason: `classifier returned ${classification} at confidence ${confidence} -- treating as transient`,
    };
  }
  // THE ALLOWLIST GOVERNS FAILURES ONLY. A non-stuck CANCELLATION is not a verdict about the code: the job never reached one. It is a runner or infra flake, and the branch-1 comment above already states the rule this restores -- "nuking a 0-failure run for it is wrong" -- which is precisely why cancellations are routed to the retry path in the first place.
  //
  // Getting this wrong is not theoretical. The first version of this function applied the allowlist to cancellations too, and PR #541's own CI caught it within one round: `Quality / Built-www Gates` was CANCELLED with zero failed jobs anywhere in the run, and the watchdog force-cancelled the entire pipeline (39 green jobs, 16 killed) on the strength of an allowlist miss. Before
  // the change that cancellation would simply have been re-run.
  //
  // Stuck cancellations never arrive here: they bypass classification entirely at branch 0 and force-cancel, because a job that hung will hang again.
  if (!isFailure) {
    return {
      retry: true,
      reason: `classifier unavailable, but "${jobName}" was CANCELLED rather than failed -- a non-stuck cancellation is a runner/infra flake, not a code verdict, so it is re-run rather than used to kill the run`,
    };
  }
  const allowlisted = matchesPatterns(jobName, retryAllowlistPatterns || []);
  return allowlisted
    ? {
        retry: true,
        reason: `classifier unavailable, but "${jobName}" is on the known-flaky retry allowlist (boots VMs or pulls images), so one retry is warranted`,
      }
    : {
        retry: false,
        reason: `classifier unavailable and "${jobName}" is not on the known-flaky retry allowlist -- failing fast rather than retrying blind`,
      };
}

// The failure annotations GitHub writes for every failed or cancelled step, which name no cause.
const GENERIC_FAILURE_LINE_RE =
  /^(Process completed with exit code \d+\.?|The operation was canceled\.?|The job was canceled\b.*|The runner has received a shutdown signal\b.*)$/;

/**
 * The signature of one failed job: the name of its first failed step and the
 * first line of its first failure annotation (a job id is its check-run id, and
 * GitHub turns each `##[error]` line into a failure annotation that outlives a
 * rerun). Either half is null when the job does not say. Pure.
 */
function failureSignature(job, annotations) {
  const step = (job?.steps || []).find((s) => s && s.conclusion === 'failure');
  // GitHub's own closing lines say nothing about WHY: "Process completed with exit code 1." follows nearly every failed step (it is the only annotation on Renet (Full) in nightly 44882769573), so two unrelated failures of one step would read as a repeat. They are skipped; a job whose only failure annotations are generic has no first error line, and is never a repeat.
  const first = (annotations || []).find(
    (a) =>
      a &&
      a.annotation_level === 'failure' &&
      String(a.message || '').trim() !== '' &&
      !GENERIC_FAILURE_LINE_RE.test(String(a.message).trim().split('\n')[0].trim())
  );
  return {
    step: step ? String(step.name) : null,
    firstError: first ? String(first.message).trim().split('\n')[0].trim() : null,
  };
}

/**
 * The first error line of a job log excerpt, for a job whose failure
 * annotations name no cause: the first `##[error]` line when it says more than
 * GitHub's generic closing line, else the last real output line before it
 * (what a script printed as it failed: on Renet (Full) the BPF mismatch sits
 * there, above "##[error]Process completed with exit code 1."). Null when the
 * excerpt has no error marker. A line carrying a duration, a path or a pid can
 * differ between attempts, which costs a missed repeat (a retry), never a
 * false one. Pure.
 */
function firstErrorFromLog(text) {
  const lines = String(text || '').split('\n');
  const at = lines.findIndex((l) => l.startsWith('##[error]'));
  if (at < 0) return null;
  const marker = lines[at].slice('##[error]'.length).trim();
  if (marker && !GENERIC_FAILURE_LINE_RE.test(marker)) return marker;
  for (let i = at - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line && !line.startsWith('##[')) return line;
  }
  return null;
}

/**
 * Did this job fail exactly as it did on the previous attempt? `current` and
 * `previous` are failureSignature results (`previous` null on attempt 1, or when
 * the job did not fail then).
 *
 * EXACT MATCH ONLY, and an unknown half is NOT a repeat. The cost of a false
 * repeat is an under-retried real flake (the plan's named risk), so the skip
 * needs both the step and the first error line, read on both attempts, and
 * equal; a different line on the same step is a different failure and keeps its
 * retry.
 */
function evaluateRepeatFailure({ current, previous, attempt }) {
  if (!previous) {
    return { repeat: false, reason: 'no failed previous attempt of this job to compare against' };
  }
  if (!current?.step || !current.firstError || !previous.step || !previous.firstError) {
    return {
      repeat: false,
      reason:
        'the failed step or the first error line is unknown on one attempt, so a repeat is not shown',
    };
  }
  if (current.step === previous.step && current.firstError === previous.firstError) {
    return {
      repeat: true,
      reason: `failed on the same step ("${current.step}") with the same first error line as attempt ${attempt - 1} ("${current.firstError}")`,
    };
  }
  return {
    repeat: false,
    reason: `failed differently from attempt ${attempt - 1} (step "${previous.step}" -> "${current.step}")`,
  };
}

/**
 * The run-level line for a classifier that did not answer. An HTTP 402 is a
 * billing OUTAGE of that tier, not a verdict and not a flake, and it is named as
 * one so the fallback cannot read as a healthy classifier meeting a flaky day.
 */
function classifierOutageNote(statuses) {
  const seen = [...new Set((statuses || []).filter((s) => Number.isInteger(s)))];
  if (seen.includes(402)) {
    return `classifier OUTAGE: a provider answered HTTP 402 (billing), statuses seen ${seen.join(', ')}`;
  }
  return seen.length
    ? `classifier unavailable: providers answered HTTP ${seen.join(', ')}`
    : 'classifier unavailable: no provider answered';
}

/**
 * Job-level and run-level CI TIME BUDGET violations (operator spec W: every
 * CI job finishes in 15 minutes or less, except the JOB_BUDGET_CAPS
 * exemptions; the whole pipeline in ~35 minutes, ruling D-W1). Meant to be
 * called every poll, right after the job fetch, exactly like the other
 * `evaluate*` functions in this file.
 *
 * TWO SWITCHES, NOT ONE (T4.2, worklist #a631eaf1). `jobMode` governs the
 * per-job budget and `runMode` the whole-pipeline budget, because the
 * operator ruled them apart: per-job budgets are enforced first, and the
 * run-level cancel stays report-only until the measured wall-time p90 is at
 * or under the D-W1 target. One shared switch could only flip both.
 *
 * ENFORCEMENT NEEDS A POSITIVE SIGNAL, NOT CALLER DISCIPLINE.
 * `forceCancelRequested` is the one output a caller acts on, and it is only
 * true when the matching mode is passed as 'enforce' explicitly -- the
 * default for both is 'report'. That mirrors evaluateCancelExemption's own
 * shape: the destructive action requires a positive, explicit signal, and
 * everything else fails toward not acting.
 *
 * ONLY A LIVE JOB IS ENFORCED. A job still running over its budget is what a
 * cancel can reclaim time from. One that already COMPLETED over budget is
 * reported (below) but never cancels the run: there is nothing left of it to
 * stop, and one killed by its own `timeout-minutes` is the stuck-cancellation
 * path's to classify (T4.3), not this function's.
 *
 * PER-JOB BUDGET. `jobBudgetMin`, or the job's JOB_BUDGET_CAPS entry when it
 * has one (K8s Ceph 25, K8s Multinode 30, Ceph Workers non-apt 20).
 *
 * The CANCEL_EXEMPT_EVENTS exemption (schedule, workflow_dispatch) is NOT
 * re-implemented here: every requested cancel goes through forceCancel, the
 * single chokepoint, which already refuses to cancel those runs.
 *
 * JOB CLOCK. `now - started_at` for a job still running, so a slow leg is
 * caught while it is still slow. `completed_at - started_at` for one that
 * has already finished BETWEEN POLLS -- the poll that would have caught it
 * live can land after it completes, and a job that blew its budget and then
 * finished must still be reported, not missed because nobody was watching
 * at the right instant.
 *
 * RUN CLOCK. `now - run.run_started_at`. GitHub resets `run_started_at` to
 * the CURRENT ATTEMPT's own start on every rerun, so a rerun gets a fresh
 * clock for free -- no attempt-tracking of this function's own is needed,
 * the same "a rerun starts a fresh clock" shape the chain header already
 * documents for the watchdog as a whole.
 *
 * EXCLUDED jobs (WATCHDOG_EXCLUDE_PATTERNS: Watchdog, CI Complete, Review
 * Complete) never violate: they are aggregators and observers, not budgeted
 * work, and without this the watchdog's own chain generations would budget-
 * flag themselves.
 *
 * Pure, like every other `evaluate*` here: nothing is fetched, warned or
 * cancelled. The call site does all three.
 */
function evaluateBudget({
  jobs,
  run,
  nowMs,
  jobBudgetMin,
  runBudgetMin,
  excludePatterns = [],
  jobCaps = JOB_BUDGET_CAPS,
  jobMode = 'report',
  runMode = 'report',
}) {
  const minutesElapsed = (job) => {
    const startMs = jobRunStartMs(job);
    if (startMs === null) return null;
    const endMs =
      job.status === 'completed' && job.completed_at ? new Date(job.completed_at).getTime() : nowMs;
    return (endMs - startMs) / 60000;
  };

  const jobViolations = [];
  const hasJobBudget = jobBudgetMin !== null && jobBudgetMin !== undefined;
  if (hasJobBudget) {
    for (const job of jobs || []) {
      if (matchesPatterns(job.name, excludePatterns)) continue;
      const minutes = minutesElapsed(job);
      const budgetMin = jobBudgetFor(job.name, jobBudgetMin, jobCaps);
      if (minutes !== null && minutes > budgetMin) {
        jobViolations.push({
          name: job.name,
          minutes,
          budgetMin,
          live: job.status !== 'completed',
        });
      }
    }
  }
  const enforcedJobViolations = jobMode === 'enforce' ? jobViolations.filter((v) => v.live) : [];

  let runViolation = null;
  if (run?.run_started_at && runBudgetMin !== null && runBudgetMin !== undefined) {
    const minutes = (nowMs - new Date(run.run_started_at).getTime()) / 60000;
    if (minutes > runBudgetMin) {
      runViolation = { minutes, budgetMin: runBudgetMin };
    }
  }

  const runCancelRequested = runMode === 'enforce' && runViolation !== null;
  const hasViolation = jobViolations.length > 0 || runViolation !== null;
  return {
    jobViolations,
    runViolation,
    hasViolation,
    enforcedJobViolations,
    runCancelRequested,
    forceCancelRequested: enforcedJobViolations.length > 0 || runCancelRequested,
  };
}

/**
 * Where a budget-violating job is stuck: ` -- in step '<name>' for <m>m`, or ''.
 *
 * WHY THE STEP AND NOT THE LAST LOG LINE. agent/plans/PLAN-ci-verdict.md asked
 * for the job's last log line and its age, but the job-logs endpoint answers
 * 404 BlobNotFound until a job completes (measured 2026-10-02 on the live job
 * 110725009608 of run 36953549081), and an enforced budget violation is by
 * definition a LIVE job. The step list arrives with the job list already
 * fetched, costs no API call, and names the phase that went silent: run
 * 36953549081's `E2E Workers (fedora-43, 1/8)` sat in renet's essentials setup
 * for 916 s with nothing logged.
 *
 * Appended AFTER the T4.2 text, so `CI BUDGET VIOLATION: '<job>' ran <m>m
 * (budget <b>m)` still parses with the same regex. Pure.
 */
function budgetStepNote(job, nowMs) {
  const step = stalledStep(job);
  if (!step?.started_at) return '';
  const startMs = new Date(step.started_at).getTime();
  const endMs =
    step.status === 'completed' && step.completed_at
      ? new Date(step.completed_at).getTime()
      : nowMs;
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return '';
  return ` -- in step '${step.name}' for ${((endMs - startMs) / 60000).toFixed(1)}m`;
}

/**
 * The step a job was in when its budget ran out, or null.
 *
 * A LIVE job: its `in_progress` step. A job GitHub already killed at its timeout: the step the kill CANCELLED, which is not the last step with a start time -- after a timeout the runner still runs the `Post ...` cleanup steps and `Complete job`, so a plain "last started step" names the teardown instead of the stall. The last started step is the fallback for neither shape. Pure.
 */
function stalledStep(job) {
  const steps = Array.isArray(job?.steps) ? job.steps : [];
  return (
    steps.find((s) => s.status === 'in_progress') ||
    steps.find((s) => s.conclusion === 'cancelled' && s.started_at) ||
    [...steps].reverse().find((s) => s.started_at) ||
    null
  );
}

// Steps whose stall is the RUNNER's, not the code's (ruling #f8b7f499, 2026-10-22): a package install, KVM or VM setup, an image build, pull or bake. A budget overrun stuck in one of these takes the transient retry path under MAX_ATTEMPTS instead of the no-retry pipeline cancel of T4.3 (see evaluateInfraStallRetry).
//
// The receipt is run 39766647743 (PR #601), which lost three attempts with nothing failing: 'E2E Probe (18-ops-workflow.test.ts)' at 15.1m in 'Setup KVM Host' (6.6m), Probe 04 at 15.0m silent 833s in 'Install clang for BPF compilation' (apt), and 'Devcontainer (amd64)' at 11.0m in 'Build and push'.
//
// CURATED and ANCHORED, never a bare /Install/: 'Install table' and 'Install-script tests' are quality gates, 'Test APT Installation' is a test, and a slow test step must stay a no-retry cancel. Every entry names a step that exists in .github/workflows or .github/actions; test_gate_watchdog_budget.py reds on an entry that matches none, and on a test step that matches one.
const INFRA_STEP_PATTERNS = [
  // Package installs (apt, npm, the CLI and renet binaries).
  /^Install clang( for BPF compilation)?$/,
  /^Install dependencies( and build packages)?$/,
  /^Install CLI Globally$/,
  /^Install renet$/,
  /^Install the pinned npm$/,
  /^Setup workspace$/,
  // An UNNAMED `uses: ./.github/actions/<x>` step is labelled "Run ./.github/actions/<x>" by the runner. Run 39840878669 (2026-10-23) lost 'Build (CLI) / CLI (mac-x64)' silent 512 s in "Run ./.github/actions/setup-workspace" (npm install). Only the composite actions that install or prepare the runner are infra: setup-workspace (npm install / node_modules restore), setup-node-npm (pinned npm download), free-disk-space (runner deletion), apt-mirror (apt source rewrite). app-token, bws-secrets, setup-aws and profiler stay out: a stall there is a credential or API fault, not the runner. test_every_infra_run_action_pattern_has_a_uses_line reds when an action is renamed.
  /^Run \.\/\.github\/actions\/setup-workspace$/,
  /^Run \.\/\.github\/actions\/setup-node-npm$/,
  /^Run \.\/\.github\/actions\/free-disk-space$/,
  /^Run \.\/\.github\/actions\/apt-mirror$/,
  // KVM host and VM preparation.
  /^Setup KVM Host$/,
  /^Enable KVM$/,
  /^Boot second KVM group/,
  /^Provision VMs?$/,
  /^Fetch baked VM image$/,
  /^Restore VM base image cache$/,
  // Image builds, pulls and bakes.
  /^Build and push$/,
  /^Build & push\b/,
  /^Pre-pull /,
  /^Stage Docker images$/,
  /^Bake the image$/,
];

/**
 * The steps GitHub's runner adds to every job, with no source in any workflow (so INFRA_STEP_PATTERNS' liveness test cannot see them). A stall there is the platform's own: run 39791585275 (2026-10-22, during the "Actions Results" incident) had 'Quality / Go' and 'Quality / Content' finish every real step in about 9 minutes and then sit in 'Complete job' until the watchdog cancelled the pipeline at 15.4m. Exact names, not patterns.
 */
const RUNNER_STEP_NAMES = ['Set up job', 'Complete job'];

/**
 * The runner's post-step for an UNNAMED `uses:` step is "Post Run <action>" (named ones are "Post <step name>", which a workflow
 * step such as "Post review report" can also be, so only this prefix is unambiguous, and test_no_workflow_step_is_named_like_a_runner_post_run_step keeps it so). A stall there is the platform's cleanup:
 * run 39821300649 (2026-10-22) was cancelled with 'E2E Probe (13-postgres-fork-isolation.test.ts#part1)' stuck in
 * 'Post Run actions/checkout@...' after its test steps had passed.
 */
const RUNNER_STEP_PREFIXES = ['Post Run '];

/** True when `stepName` is an infra step: a runner-owned step (`runnerSteps`, default RUNNER_STEP_NAMES, which also brings RUNNER_STEP_PREFIXES; any other list disables the prefixes) or a match for one of `patterns` (default INFRA_STEP_PATTERNS). Passing `[]` for `runnerSteps` isolates the patterns; the patterns alone cannot switch the runner-owned steps off. Pure. */
function isInfraStep(stepName, patterns = INFRA_STEP_PATTERNS, runnerSteps = RUNNER_STEP_NAMES) {
  if (typeof stepName !== 'string' || stepName === '') return false;
  if (runnerSteps.includes(stepName)) return true;
  if (
    runnerSteps === RUNNER_STEP_NAMES &&
    RUNNER_STEP_PREFIXES.some((pre) => stepName.startsWith(pre))
  )
    return true;
  return patterns.some((re) => re.test(stepName));
}

/**
 * A job overran its budget (live, or already killed at its timeout) while stuck in `stepName`. Retry it, or cancel the pipeline as T4.3 does?
 *
 * Ruling #f8b7f499 (2026-10-22, "Yes, in this PR"): an INFRA step's stall is the runner's (a slow apt mirror, a slow KVM host, a slow registry), so it takes the normal retry path, capped by MAX_ATTEMPTS. A slow TEST step stays a cancel without retry: that is the regression the budget exists to catch. T4.3 (1d29c3ffb) made every overrun a no-retry cancel; run 39766647743 lost three attempts to it on runner slowness with nothing failing.
 *
 * FAIL-CLOSED: no step name, an unknown step, the no-auto-retry label, the attempt cap, or a newer run all resolve to today's no-retry cancel. Pure.
 */
function evaluateInfraStallRetry({
  stepName,
  attempt,
  maxAttempts,
  newerRunExists,
  skipAutoRetry = false,
  patterns = INFRA_STEP_PATTERNS,
}) {
  const infra = isInfraStep(stepName, patterns);
  if (!infra) {
    return {
      retry: false,
      infra,
      reason: stepName
        ? `step '${stepName}' is not an infra step -- a slow test is a budget violation, not retried`
        : 'the stalled step is unknown -- treated as a budget violation, not retried',
    };
  }
  if (skipAutoRetry) {
    return { retry: false, infra, reason: 'the no-auto-retry label is on the PR' };
  }
  const pending = evaluatePendingRerun({ attempt, maxAttempts, newerRunExists });
  if (!pending.rerun) return { retry: false, infra, reason: pending.reason };
  return {
    retry: true,
    infra,
    reason: `stalled in infra step '${stepName}' (ruling #f8b7f499): retried as an infra stall, attempt ${attempt}/${maxAttempts}`,
  };
}

/**
 * Which no-retry jobs are still in flight?
 *
 * WHY THIS EXISTS. A failed `Quality / *` job used to force-cancel the run the
 * instant it was seen. That is why CI gates surfaced exactly ONE failure per
 * round: nine other quality jobs were killed mid-flight, their verdicts never
 * reported, and the operator learned about the next problem only after fixing
 * this one and pushing again. With gates grouped into ten lanes the same
 * behaviour would be worse, because each kill now discards a whole lane's worth
 * of pending results.
 *
 * So a quality failure now DRAINS: the run is still force-cancelled with no
 * retry and no AI classification (a lint error is deterministic; retrying it is
 * pointless), but only once every other no-retry job has reached a terminal
 * state. The expensive jobs the cancel exists to stop -- the E2E and OPS legs --
 * are not in this set, so they still die at the same moment they used to.
 *
 * NO_DRAIN_PATTERNS jobs (Review Gate) are excluded: CLAUDE.md specifies those
 * fail immediately, full stop, and an outstanding review is not something to
 * wait on.
 *
 * Pure so the ordering is testable against the REAL pattern list.
 */
function pendingNoRetryJobs({ jobs, noRetryPatterns, excludePatterns = [] }) {
  return jobs.filter(
    (j) =>
      j.status !== 'completed' &&
      !excludePatterns.some((p) => j.name.includes(p)) &&
      matchesPatterns(j.name, noRetryPatterns) &&
      !matchesPatterns(j.name, NO_DRAIN_PATTERNS)
  );
}

// Formats the COMPLETE set of failed jobs into a human-readable banner plus a one-line summary for the GitHub annotation. The watchdog force-cancels on the first failure it classifies, but a single poll can hold several already-failed jobs (e.g. lint + types + tests all red at once). Reporting only the one that drove the decision forces whoever reads the cancelled run to re-scan
// every job to find the siblings -- so both the banner and the annotation name them all. Pure (no closure/env dependency) so it can be unit-tested in isolation.
function formatFailureRoster(failedJobs, { owner, repo, runId }) {
  const jobUrl = (j) => `${WK_GH_ORIGIN}/${owner}/${repo}/actions/runs/${runId}/job/${j.id}`;
  const lines = [];
  lines.push('#'.repeat(70));
  lines.push(`Cancelling: ${failedJobs.length} job(s) failed`);
  for (const j of failedJobs) {
    lines.push(`  ✗ "${j.name}"${j.id ? `  ${jobUrl(j)}` : ''}`);
  }
  lines.push('#'.repeat(70));
  const names = failedJobs.map((j) => `"${j.name}"`).join(', ');
  const summary =
    failedJobs.length === 1 ? `Job failed: ${names}` : `${failedJobs.length} jobs failed: ${names}`;
  return { lines, summary };
}

/**
 * Signal an outcome the watchdog produced BY DESIGN, without failing the step.
 *
 * Phase 3b (operator-approved 2026-08-26). The watchdog used to core.setFailed()
 * on three paths where it had worked perfectly: it cancelled the monitored run,
 * it deliberately did NOT cancel an exempt run, or it is holding a pending
 * rerun. Measured over three days, 63 of the 64 repo-wide `failure` conclusions
 * were these -- so `conclusion=failure` carried almost no information, a human
 * scanning the Actions tab could not spot a real watchdog defect, and every
 * consumer had to special-case this workflow.
 *
 * Exiting 0 gives `conclusion=failure` its plain meaning back. The outcome is
 * still fully recorded: a notice annotation, step outputs, and a step summary.
 *
 * A REAL error -- e.g. a rerun that could not be triggered -- still setFailed()s.
 * That distinction is the entire point; do not "simplify" it away.
 */
async function signalByDesign(core, kind, headline, detail, targetRunId) {
  core.setOutput('by_design', 'true');
  core.setOutput('by_design_kind', kind);
  core.setOutput('by_design_reason', detail);
  const body =
    '## ' +
    headline +
    '\n\n' +
    'The watchdog produced this outcome **by design**; it is not a defect here.\n\n' +
    '- Monitored run: `' +
    targetRunId +
    '`\n' +
    '- Kind: `' +
    kind +
    '`\n' +
    '- Detail: ' +
    detail +
    '\n\n' +
    'Read the monitored run for the real verdict. This generation needs no rerun.';
  try {
    await core.summary.addRaw(body).write();
  } catch (e) {
    // Diagnostics only. The notice below is the durable signal.
    console.log(`Could not write step summary (${e.message}).`);
  }
  // core.notice is optional surface: older @actions/core lacks it, and the gate harnesses stub `core` with only what they exercise. The OUTPUTS above are the durable signal, so an absent annotation API must degrade to a log line rather than throw -- a throw here would abort the monitor on a path where it had just worked correctly.
  if (typeof core.notice === 'function') {
    core.notice(`${headline}: ${detail}`, { title: `Watchdog: ${kind}` });
  } else {
    console.log(`::notice::${headline}: ${detail}`);
  }
}

// Returns null when the guard does not apply (not an install-validation job, or no binary-exec signature in the log tail). Otherwise returns the decision:
//   { override: true }  -> the whole matrix failed to execute the binary: corrupt build
//   { override: false } -> at least one platform passed, or did not fail
//   { defer: true }     -> siblings still running; the matrix outcome is not known yet
function evaluateBinaryExecGuard({ job, logTail, jobs, installPatterns }) {
  if (!installPatterns.length || !matchesPatterns(job.name, installPatterns)) return null;
  if (!logTail || !BINARY_EXEC_FAILURE_RE.test(logTail)) return null;

  const installJobs = jobs.filter((j) => matchesPatterns(j.name, installPatterns));

  const passed = installJobs.filter((j) => j.conclusion === 'success');
  if (passed.length > 0) {
    return {
      override: false,
      reason: `binary-exec failure in "${job.name}", but ${passed.length} install-validation job(s) passed (${passed.map((j) => j.name).join(', ')}) -- the build executes elsewhere, treating as a download flake`,
    };
  }

  const unfinished = installJobs.filter((j) => j.status !== 'completed');
  if (unfinished.length > 0) {
    return {
      defer: true,
      reason: `binary-exec failure in "${job.name}", but ${unfinished.length} install-validation job(s) have not finished (${unfinished.map((j) => j.name).join(', ')}) -- deferring until the matrix settles`,
    };
  }

  const nonFailures = installJobs.filter((j) => j.conclusion !== 'failure');
  if (nonFailures.length > 0) {
    return {
      override: false,
      reason: `binary-exec failure in "${job.name}", but ${nonFailures.length} install-validation job(s) did not fail (${nonFailures.map((j) => `${j.name}=${j.conclusion}`).join(', ')})`,
    };
  }

  return {
    override: true,
    reason: `every install-validation job (${installJobs.length}) failed to execute the downloaded binary -- corrupt cross-platform build, not a CDN flake`,
  };
}

const monitor = async ({ github, context, core }) => {
  // Pin the GitHub REST API version on every request from this Octokit instance. Without an explicit X-GitHub-Api-Version header, requests default to 2022-11-28 and emit a per-call deprecation warning (that version sunsets 2028-03-10). Pinning to the latest stable version silences the warning and locks us to a known surface until we deliberately bump. See:
  // https://docs.github.com/en/rest/about-the-rest-api/api-versions https://docs.github.com/en/rest/overview/breaking-changes The endpoints used here (createWorkflowDispatch, listJobsForWorkflowRun, getWorkflowRun, force-cancel, cancel, downloadJobLogsForWorkflowRun) have
  // no breaking changes between 2022-11-28 and 2026-03-10 that affect us;
  // createWorkflowDispatch returns 200 with run details instead of 204, but we await without reading the body.
  github.hook.before('request', (options) => {
    options.headers ??= {};
    options.headers['x-github-api-version'] ||= '2026-03-10';
  });

  // Chained-mode parameters (see the header comment). Fallbacks keep the module runnable un-chained against its own run, which is what the gate tests and any ad-hoc github-script invocation exercise.
  const targetRunId = Number(process.env.WATCHDOG_TARGET_RUN_ID || 0) || context.runId;
  const prNumber =
    Number(process.env.WATCHDOG_PR_NUMBER || 0) || context.payload.pull_request?.number || null;
  const deadlineMs = Number(process.env.WATCHDOG_DEADLINE_SECONDS || 0) * 1000;
  // How long a quality force-cancel may be held while its siblings drain. 90s catches a near-simultaneous second failure (the roster the drain exists for) without waiting out a lane that runs for minutes.
  const HELD_CANCEL_MAX_SECONDS = Number(process.env.WATCHDOG_HELD_CANCEL_MAX_SECONDS || 90);
  let pendingRerun = process.env.WATCHDOG_PENDING_RERUN === 'true';
  // Every non-2xx a classifier provider answered this generation, for classifierOutageNote (an HTTP 402 is an outage, named as one).
  const classifierStatuses = [];
  const skipRerun = process.env.WATCHDOG_SKIP_RERUN === 'true';

  const pollInterval = 30000; // 30 seconds (was 15s; halved API quota per generation)
  const maxRuntime = 10800000; // 3 hours
  const minRuntime = 30000; // 30 seconds minimum before allowing exit
  const startTime = Date.now();

  const MAX_ATTEMPTS = 2;

  // Grace period: wait N consecutive polls with all jobs complete before exiting. Prevents premature exit during partial reruns where new jobs haven't appeared yet.
  const GRACE_POLLS = 3; // 3 polls × 30s = 90 seconds grace period
  let allCompleteStreak = 0;

  // Jobs to exclude from monitoring (required env var)
  if (
    !process.env.WATCHDOG_EXCLUDE_PATTERNS ||
    !process.env.WATCHDOG_NO_RETRY_PATTERNS ||
    !process.env.WATCHDOG_INSTALL_VALIDATION_PATTERNS
  ) {
    throw new Error(
      'WATCHDOG_EXCLUDE_PATTERNS, WATCHDOG_NO_RETRY_PATTERNS and WATCHDOG_INSTALL_VALIDATION_PATTERNS env vars are required'
    );
  }
  // Required too, and deliberately so: defaulting it would let a config drift silently restore retry-everything, which is the behaviour issue #537 is about. Missing config must be loud, not permissive.
  if (!process.env.WATCHDOG_RETRY_ALLOWLIST_PATTERNS) {
    throw new Error(
      'WATCHDOG_RETRY_ALLOWLIST_PATTERNS env var is required (see evaluateRetryEligibility)'
    );
  }
  const excludePatterns = process.env.WATCHDOG_EXCLUDE_PATTERNS.split(',').map((s) => s.trim());

  // Jobs that should not trigger auto-retry (failures are never transient)
  const noRetryPatterns = process.env.WATCHDOG_NO_RETRY_PATTERNS.split(',').map((s) => s.trim());

  // Jobs that download and execute a released binary; subject to the binary-exec guard
  const installValidationPatterns = process.env.WATCHDOG_INSTALL_VALIDATION_PATTERNS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  // Jobs whose failures may still be retried when the classifier cannot speak. See evaluateRetryEligibility.
  const retryAllowlistPatterns = process.env.WATCHDOG_RETRY_ALLOWLIST_PATTERNS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  // CI time budget (operator spec W, T1.2/T1.3, see evaluateBudget). Every knob is optional so an un-migrated caller (the gate tests' own ad-hoc invocations, or a stripped-down env) sees no budget behaviour at all -- absent minutes disable that half of the check rather than defaulting to a number nobody chose here.
  //
  // TWO MODES (T4.2, #a631eaf1). WATCHDOG_BUDGET_MODE is the PER-JOB switch; WATCHDOG_RUN_BUDGET_MODE is the whole-pipeline switch, kept at 'report' until the wall-time p90 is at or under the D-W1 target. Anything but the literal 'enforce' reads as 'report', so a typo or an absent value fails toward not cancelling. Rollback of either is that one env value back to 'report'.
  const budgetJobMode = process.env.WATCHDOG_BUDGET_MODE === 'enforce' ? 'enforce' : 'report';
  const budgetRunMode = process.env.WATCHDOG_RUN_BUDGET_MODE === 'enforce' ? 'enforce' : 'report';
  const jobBudgetMin = process.env.WATCHDOG_JOB_BUDGET_MIN
    ? Number(process.env.WATCHDOG_JOB_BUDGET_MIN)
    : null;
  const runBudgetMin = process.env.WATCHDOG_RUN_BUDGET_MIN
    ? Number(process.env.WATCHDOG_RUN_BUDGET_MIN)
    : null;
  // Where the JSON violation report is written for the workflow to upload, same best-effort shape as WATCHDOG_LOG_CAPTURE_DIR: unset means no file, which is what ad-hoc/local invocations and the gate tests get.
  const BUDGET_REPORT_DIR = process.env.WATCHDOG_BUDGET_DIR || '';
  // Dedupe within this ONE generation: a fresh process (a later generation) re-warns, which is fine -- the annotation is meant to be visible on whichever generation happens to be open when someone looks.
  const warnedBudgetJobs = new Set();
  let warnedBudgetRun = false;
  const budgetViolationLog = [];

  function writeBudgetArtifact() {
    if (!BUDGET_REPORT_DIR || budgetViolationLog.length === 0) return;
    try {
      const fs = require('node:fs');
      const path = require('node:path');
      fs.mkdirSync(BUDGET_REPORT_DIR, { recursive: true });
      fs.writeFileSync(
        path.join(BUDGET_REPORT_DIR, 'budget-violations.json'),
        JSON.stringify(
          {
            jobMode: budgetJobMode,
            runMode: budgetRunMode,
            jobBudgetMin,
            runBudgetMin,
            jobCaps: JOB_BUDGET_CAPS,
            violations: budgetViolationLog,
          },
          null,
          2
        )
      );
    } catch (e) {
      console.log(`[budget] could not write the budget artifact: ${e.message}`);
    }
  }

  // Record and surface newly-seen violations from one evaluateBudget() call. `core.warning` is per-job/per-run so a human scanning the run's annotations sees each offender once; the step summary and the uploaded JSON both accumulate the full log seen so far this generation.
  // The ENFORCED annotation text is the one T4.2 names: `CI BUDGET VIOLATION: '<job>' ran <m>m (budget <b>m)`. The report-only text keeps its "(report-only)" marker so the two are never confused in an annotation list.
  const budgetEnforcedText = (name, minutes, budgetMin) =>
    `CI BUDGET VIOLATION: '${name}' ran ${minutes.toFixed(1)}m (budget ${budgetMin}m)`;
  const budgetReportText = (name, minutes, budgetMin) =>
    `CI BUDGET VIOLATION (report-only): '${name}' at ${minutes.toFixed(1)}m, budget ${budgetMin}m`;

  // Rewrite the step summary table and budget-violations.json from the full log seen so far this generation. Called once per batch of new entries, not per entry: each core.summary write appends, so a per-entry call would stack one table per violation.
  function flushBudgetReport() {
    try {
      const rows = budgetViolationLog
        .map(
          (v) =>
            `| ${v.name} | ${v.minutes}m | ${v.budgetMin}m | ${v.enforced ? 'enforced' : 'report-only'} |`
        )
        .join('\n');
      core.summary
        .addRaw(
          `### CI time budget violations\n\n| Job | Elapsed | Budget | Action |\n| --- | --- | --- | --- |\n${rows}\n`
        )
        .write();
    } catch (e) {
      console.log(`[budget] could not write the step summary (${e.message}).`);
    }
    writeBudgetArtifact();
  }

  // Record and surface newly-seen violations from one evaluateBudget() call. An ENFORCED violation (a live job over its budget under jobMode 'enforce', or the run under runMode 'enforce') is recorded with the T4.2 text and returned, for the caller to hand to forceCancel or, for an infra stall, to the retry path (evaluateInfraStallRetry); everything else is a report-only warning. Returns `{ text, job }` per enforced violation (`job` null for the run-level one), empty when nothing is to be cancelled.
  function reportBudget(budget, jobs = []) {
    const enforcedNames = new Set(budget.enforcedJobViolations.map((v) => v.name));
    const jobByName = new Map(jobs.map((j) => [j.name, j]));
    const enforcedMessages = [];
    const logLengthBefore = budgetViolationLog.length;
    for (const v of budget.jobViolations) {
      if (warnedBudgetJobs.has(v.name)) continue;
      warnedBudgetJobs.add(v.name);
      const enforced = enforcedNames.has(v.name);
      const text = enforced
        ? budgetEnforcedText(v.name, v.minutes, v.budgetMin) +
          budgetStepNote(jobByName.get(v.name), Date.now())
        : budgetReportText(v.name, v.minutes, v.budgetMin);
      if (enforced) {
        core.error(text);
        enforcedMessages.push({ text, job: jobByName.get(v.name) || null });
      } else {
        core.warning(text);
      }
      budgetViolationLog.push({
        kind: 'job',
        name: v.name,
        minutes: Number(v.minutes.toFixed(1)),
        budgetMin: v.budgetMin,
        enforced,
        message: text,
      });
    }
    if (budget.runViolation && !warnedBudgetRun) {
      warnedBudgetRun = true;
      const enforced = budget.runCancelRequested;
      const { minutes, budgetMin } = budget.runViolation;
      const text = enforced
        ? budgetEnforcedText('whole pipeline', minutes, budgetMin)
        : budgetReportText('whole pipeline', minutes, budgetMin);
      if (enforced) {
        core.error(text);
        enforcedMessages.push({ text, job: null });
      } else {
        core.warning(text);
      }
      budgetViolationLog.push({
        kind: 'run',
        name: 'whole pipeline',
        minutes: Number(minutes.toFixed(1)),
        budgetMin,
        enforced,
        message: text,
      });
    }
    if (budgetViolationLog.length > logLengthBefore) flushBudgetReport();
    return enforcedMessages;
  }

  // Ruling #f8b7f499: a budget stall in an infra step holds a pending rerun (BY DESIGN, so it signals rather than fails the step). Shared by the live-overrun and timeout-kill call sites so the signal text is one. Returns true, the new pendingRerun.
  async function holdInfraStallRerun(failureMsg) {
    await signalByDesign(
      core,
      'rerun-pending',
      'Holding a pending rerun for an infra-step budget stall',
      failureMsg,
      targetRunId
    );
    return true;
  }

  // Track jobs already handled to avoid re-logging the same failure every poll
  const handledJobs = new Set();

  // Deferred jobs stay eligible for handling on later polls, so they are tracked separately from handledJobs and only announced once.
  const deferredJobs = new Set();

  // A no-retry (quality) failure has been seen and its force-cancel is being held until the sibling no-retry jobs finish, so one round reports every failing lane. See pendingNoRetryJobs for why.
  let pendingQualityCancel = false;
  // The drain has a DEADLINE. Waiting for every sibling no-retry lane to settle buys a full roster, but only when a sibling is actually about to fail; when nothing else does it is dead time on a run already known to be red.
  //
  // Measured on run 30470189106: Quality/Go failed at 16:25:10 and the cancel was
  // held on Quality/Security. Every OTHER Quality lane had finished by 16:25;
  // Security alone was still running two minutes later. The hold was waiting on the single long pole, and it gained nothing because nothing else failed.
  let heldSince = 0;
  let heldQualityFailureMsg = '';

  // The TARGET run's event, re-read from the API every poll. Not `context.eventName`: in chained mode this process is a `workflow_dispatch` watchdog generation monitoring somebody else's run, so its own event name says nothing about what it is watching. Consumed by evaluateCancelExemption inside forceCancel. Stays null until the first successful fetch, which fails closed (null is
  // not exempt, so it cancels as it always did), and every forceCancel call site sits after that fetch inside the poll loop.
  let targetRunEvent = null;
  let announcedExemption = false;

  // Helper: rerun the target run's failed jobs (the API behind `gh run rerun --failed`). Only valid once the run has completed.
  async function executeRerun() {
    try {
      await github.request('POST /repos/{owner}/{repo}/actions/runs/{run_id}/rerun-failed-jobs', {
        owner: context.repo.owner,
        repo: context.repo.repo,
        run_id: targetRunId,
      });
      console.log(`Rerun of failed jobs triggered for run ${targetRunId}`);
      return true;
    } catch (e) {
      console.log(`WARNING: Failed to rerun failed jobs for run ${targetRunId}: ${e.message}`);
      return false;
    }
  }

  // AI failure classification: fetch job logs, call the classifier model, classify as
  // transient/code-change. Falls back to { classification: 'transient', confidence: 0 }
  // on any error (safe default = retry).
  // DeepSeek V4 Pro is a partner-served (Fireworks) model in Cloudflare's catalog, reached through the OpenAI-compatible /ai/v1/chat/completions endpoint rather than the native-Workers-AI /ai/run/<model> route the previous qwen model used.
  const AI_CONFIDENCE_THRESHOLD = 0.8;
  // NATIVE Workers AI, not a partner-served catalog model, and that distinction is the whole point. This tier was moved to `deepseek/deepseek-v4-pro` on the OpenAI-compatible /ai/v1 route, which is partner-served (Fireworks) and billed from a PREPAID AI GATEWAY BALANCE rather than from the Workers Paid plan. That balance is empty, so tier 1 has been answering
  //   HTTP 402 {"code":2021,"message":"Insufficient balance; add money to your
  //   gateway or use BYOK"}
  // continuously, and every allowlisted CI failure has been taking a blind retry (~500 machine-minutes) with no classification behind it. Verified live 2026-07-30 against the real account: the partner route returns 402 while /ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast returns 200 on the SAME credentials, so the subscription is healthy and only the gateway is unfunded. To go
  // back to a partner-served model, fund the gateway or configure BYOK first, and re-probe before trusting it.
  const AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
  // Tier 2. Sonnet rather than Haiku deliberately: this verdict decides whether to spend a full retry (~500 machine-minutes), so the marginal token cost of the better model is irrelevant next to being wrong. Overridable for a cheap experiment without editing code.
  const CLAUDE_MODEL = process.env.WATCHDOG_CLAUDE_MODEL || 'claude-sonnet-5';
  // Reasoning model: thinking happens before the answer, so give it a real timeout and enough tokens that the reasoning phase cannot starve the final JSON verdict. Budget-wise 25s still fits the generation deadline
  // (480s poll + ~25s AI + <=5min force-cancel wait < the 15-min slim cap).
  const AI_TIMEOUT = 25000; // 25 seconds
  const AI_MAX_TOKENS = 1024;

  // A non-2xx from either provider used to log the STATUS ONLY, which is how the classifier chain went fully dark without anyone noticing what was wrong: "HTTP 402" and "HTTP 400" say a request failed, not why, and both tiers failing is indistinguishable from both tiers being absent. The body is where the API names the cause (a wrong model id, a quota, a missing beta header), and
  // every one of those is a different fix. Truncated because a provider error page can be an entire HTML document, and this lands in a public run log.
  async function errorBody(response) {
    try {
      const text = (await response.text()).trim().replace(/\s+/g, ' ');
      return text ? text.slice(0, 300) : '(empty body)';
    } catch {
      return '(body unreadable)';
    }
  }

  // A completed job's log never changes, so a deferred job re-examined on the next poll costs no extra API call.
  const logTails = new Map();

  async function getLogTail(job) {
    if (!logTails.has(job.name)) logTails.set(job.name, await fetchJobLogs(job));
    return logTails.get(job.name);
  }

  // Persist a failed job's COMPLETE log to disk so the workflow can upload it as an artifact.
  //
  // WHY THIS EXISTS. A rerun DESTROYS the evidence it was triggered by: once attempt 2 starts, attempt 1's job logs are no longer reachable through the normal run view, and the watchdog retries blind by default (the classifier has been returning HTTP 402, so every failure fell back to
  // `transient, confidence 0` = retry). The only thing that ever saw attempt
  // 1's log was an 80-line in-memory excerpt in `logTails`, which dies with the generation. So the single most common question after an auto-retry -- "was that a real break or a flake?" -- was unanswerable by construction.
  //
  // Best-effort by design: capture must never be able to break the watchdog, so every failure here is swallowed with a log line. No capture directory configured means no capture, which is what ad-hoc/local invocations get.
  const LOG_CAPTURE_DIR = process.env.WATCHDOG_LOG_CAPTURE_DIR || '';
  function persistJobLog(job, fullText) {
    if (!LOG_CAPTURE_DIR) return;
    try {
      const fs = require('node:fs');
      const path = require('node:path');
      fs.mkdirSync(LOG_CAPTURE_DIR, { recursive: true });
      // Job names carry slashes, spaces and parentheses ("Tests + Infra / E2E Workers (opensuse-16.0)"), none of which belong in a filename. The id keeps it unique when two legs sanitise to the same string.
      const safeName = String(job.name)
        .replace(/[^A-Za-z0-9._-]+/g, '_')
        .slice(0, 120);
      const file = path.join(LOG_CAPTURE_DIR, `${safeName}-${job.id}.log`);
      fs.writeFileSync(file, fullText);
      console.log(
        `[logs] captured the full log for "${job.name}" (${fullText.length} bytes) before any retry`
      );
    } catch (e) {
      console.log(`[logs] could not capture the log for "${job.name}": ${e.message}`);
    }
  }

  async function fetchJobLogs(job) {
    try {
      const response = await github.rest.actions.downloadJobLogsForWorkflowRun({
        owner: context.repo.owner,
        repo: context.repo.repo,
        job_id: job.id,
      });
      const lines = String(response.data).split('\n');
      // Strip timestamp prefixes and ANSI escape codes. ESC is built from its char code rather than written literally: a raw control character in a regex is what no-control-regex exists to catch, and spelling it out keeps the rule ENABLED for the accidental cases. Same shape as packages/www/scripts/validate-tutorial-cast-output.js.
      const ESC = String.fromCharCode(0x1b);
      const ANSI_SGR_RE = new RegExp(`${ESC}\\[[0-9;]*m`, 'g');
      const stripped = lines.map((l) =>
        l.replace(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z\s?/, '').replace(ANSI_SGR_RE, '')
      );
      // Persist the WHOLE log, not the excerpt below. The excerpt is tuned for the classifier's context window; a human debugging afterwards wants everything, and this is the last moment it exists.
      persistJobLog(job, stripped.join('\n'));
      // Anchor the excerpt at the FIRST failure marker, not the end of the log: a failed job keeps logging through its if:always() cleanup and post-steps, so a plain tail shows successful teardown instead of the error. Run 29931338016 is the receipt: a deterministic `sudo: renet: command not found` sat hundreds of lines before the tail, the classifier was shown post-checkout
      // git-config scrubbing, and it honestly called that "no explicit error messages" -> transient (0.8). The first marker is the root cause; later ones are cascade (failed cleanup). Consecutive ##[error] lines belong to the same annotation. No marker (rare) falls back to the tail. The binary-exec guard reads this same excerpt, so the anchor un-blinds it too.
      let end = stripped.findIndex((l) => l.startsWith('##[error]'));
      if (end >= 0) {
        do {
          end++;
        } while (end < stripped.length && stripped[end].startsWith('##[error]'));
      } else {
        end = stripped.length;
      }
      return stripped.slice(Math.max(0, end - 80), end).join('\n');
    } catch (e) {
      console.log(`[AI] Failed to fetch logs for "${job.name}": ${e.message}`);
      return null;
    }
  }

  // The system prompt is shared by every provider: the verdict contract must not vary by who is answering, or the allowlist tier would be comparing verdicts produced under different rules.
  function readClassifierPrompt() {
    try {
      return require('node:fs').readFileSync('.ci/prompts/ci-failure-classifier.md', 'utf8').trim();
    } catch (e) {
      console.log(`[AI] Failed to read prompt file: ${e.message}`);
      return null;
    }
  }

  // One parser for every provider. Each returns text that must be the same JSON verdict; validation is deliberately strict, because an unparseable or out-of-contract answer must count as NO ANSWER (fall through to the next tier) rather than as a low-confidence one.
  function parseClassifierVerdict(rawText) {
    try {
      const cleaned = String(rawText)
        .trim()
        .replace(/^```(?:json)?\n?/, '')
        .replace(/\n?```$/, '');
      const parsed = JSON.parse(cleaned);
      if (!['transient', 'code-change'].includes(parsed.classification)) return null;
      if (typeof parsed.confidence !== 'number' || parsed.confidence < 0 || parsed.confidence > 1)
        return null;
      return {
        classification: parsed.classification,
        confidence: parsed.confidence,
        reason: String(parsed.reason || '').slice(0, 200),
      };
    } catch {
      return null;
    }
  }

  // TIER 1: Cloudflare, DeepSeek V4 Pro.
  //
  // Partner-served (Fireworks) catalog model, so it is reached through the OpenAI-compatible /ai/v1/chat/completions route rather than the native-Workers-AI /ai/run/<model> route the previous qwen model used.
  async function callCloudflareClassifier(logTail, systemPrompt) {
    const token = process.env.CLOUDFLARE_API_TOKEN;
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    if (!token || !accountId) return null;

    const url = `${WK_CF_API_BASE}/accounts/${accountId}/ai/run/${AI_MODEL}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AI_TIMEOUT);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        // No `model` field: the /ai/run route names the model in the URL, unlike the OpenAI-compatible /ai/v1 route this used to call.
        body: JSON.stringify({
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: logTail },
          ],
          max_tokens: AI_MAX_TOKENS,
          temperature: 0.1,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!response.ok) {
        classifierStatuses.push(response.status);
        console.log(
          `[AI] Cloudflare classifier returned HTTP ${response.status}: ${await errorBody(response)}`
        );
        return null;
      }
      const data = await response.json();
      // Reasoning models put their thinking in message.reasoning_content; the verdict must come from content only.
      //
      // TWO SHAPES ON PURPOSE. The /ai/run route wraps everything in `result`,
      // while the OpenAI-compatible /ai/v1 route does not. Accepting both means
      // moving between routes (see AI_MODEL) cannot silently produce "no answer"
      // from a perfectly good reply, which would fall through to the allowlist
      // and look exactly like the outage this tier just came back from.
      const envelope = data.result ?? data;
      const aiResponse = envelope.choices?.[0]?.message?.content ?? envelope.response;
      if (!aiResponse) {
        console.log(`[AI] Cloudflare unexpected response: ${JSON.stringify(data).slice(0, 200)}`);
        return null;
      }
      return parseClassifierVerdict(
        typeof aiResponse === 'string' ? aiResponse : JSON.stringify(aiResponse)
      );
    } catch (e) {
      clearTimeout(timeout);
      console.log(`[AI] Cloudflare ${e.name === 'AbortError' ? 'request timed out' : e.message}`);
      return null;
    }
  }

  // TIER 2: Anthropic direct.
  //
  // WHY A SECOND PROVIDER AT ALL. Tier 1 has been returning HTTP 402 (billing) continuously, which is not a transient outage: it is an unavailable tier. With only one model, every failure fell through to the allowlist, so a judgment nobody made decided whether to spend a ~500-machine-minute retry. The allowlist is a safety net, not a classifier, and it cannot tell a real break in
  // an E2E job from a flake in one.
  //
  // AUTH. ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN, which is the credential this org has. The OAuth path needs the oauth beta header; without it the API rejects a Bearer token. If it is not set this tier is simply absent and the chain moves on, which is why a missing secret degrades to today's behaviour instead of breaking the watchdog.
  //
  // There was an ANTHROPIC_API_KEY branch here, preferred when set. It was removed on 2026-09-02: the operator ruled out pay-as-you-go API billing, so that key will never exist, and a branch nobody can reach is a branch that invites someone to make it reachable. Behaviour is unchanged -- the key was never set, so the OAuth branch is the one that always ran.
  async function callClaudeClassifier(logTail, systemPrompt) {
    const oauth = process.env.ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN || '';
    if (!oauth) return null;

    const headers = {
      'Content-Type': 'application/json',
      'anthropic-version': '2023-06-01',
      Authorization: `Bearer ${oauth}`,
      'anthropic-beta': 'oauth-2025-04-20',
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AI_TIMEOUT);
    try {
      const response = await fetch(`${WK_ANTHROPIC_API_BASE}/messages`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: CLAUDE_MODEL,
          max_tokens: AI_MAX_TOKENS,
          temperature: 0.1,
          system: systemPrompt,
          messages: [{ role: 'user', content: logTail }],
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!response.ok) {
        classifierStatuses.push(response.status);
        console.log(
          `[AI] Claude classifier returned HTTP ${response.status}: ${await errorBody(response)}`
        );
        return null;
      }
      const data = await response.json();
      // Messages API shape: content is a list of blocks; take the text ones.
      const text = Array.isArray(data.content)
        ? data.content
            .filter((b) => b && b.type === 'text')
            .map((b) => b.text)
            .join('')
        : '';
      if (!text) {
        console.log(`[AI] Claude unexpected response: ${JSON.stringify(data).slice(0, 200)}`);
        return null;
      }
      return parseClassifierVerdict(text);
    } catch (e) {
      clearTimeout(timeout);
      console.log(`[AI] Claude ${e.name === 'AbortError' ? 'request timed out' : e.message}`);
      return null;
    }
  }

  // THE CHAIN. Ordered deliberately, cheapest-capable first:
  //
  // 1. Cloudflare / DeepSeek V4 Pro (bulk-priced, currently HTTP 402) 2. Anthropic / Claude (the credential this org actually has)
  //   3. the known-flaky allowlist     (NOT a classifier; a safety net)
  //
  // A provider that returns null has NOT answered, whether it was unconfigured, billing-blocked, timed out, or replied off-contract. Those are all the same thing to the caller and must be, because the only safe reading of "no answer" is to ask the next tier rather than to invent a verdict. Only the exhaustion of tiers 1 and 2 reaches the allowlist. The tier-1 label is DERIVED from
  // AI_MODEL, never written out by hand. It was hardcoded to 'cloudflare/deepseek-v4-pro' and stayed that way after the model moved to @cf/meta/llama-3.3-70b-instruct-fp8-fast, so every log line and every stored `provider` field named a model that was no longer being called. Observed on watchdog run 30541558539: "[AI] verdict from cloudflare/deepseek-v4-pro" while the request went
  // to /ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast.
  //
  // Cosmetic only until it is not. This label is the ONLY record of which model produced a verdict that decides whether to spend ~500 machine-minutes on a retry, and the 402 that broke this tier was diagnosed BY MODEL IDENTITY. A label that lies about that sends the next investigation to the wrong provider, which is worse than having no label at all.
  const CLASSIFIER_PROVIDERS = [
    { name: `cloudflare/${AI_MODEL}`, call: callCloudflareClassifier },
    { name: 'anthropic/claude', call: callClaudeClassifier },
  ];

  async function callClassifierModel(logTail) {
    const systemPrompt = readClassifierPrompt();
    if (!systemPrompt) return null;

    for (const provider of CLASSIFIER_PROVIDERS) {
      const verdict = await provider.call(logTail, systemPrompt);
      if (verdict) {
        console.log(
          `[AI] verdict from ${provider.name}: ${verdict.classification} (${verdict.confidence})`
        );
        return { ...verdict, provider: provider.name };
      }
      console.log(`[AI] ${provider.name} did not answer; trying the next tier`);
    }
    return null;
  }

  // `jobs` is the full job list from this poll: the cross-job fact the guard needs, already fetched, so it is threaded in rather than re-queried. Only install-validation jobs can trigger the guard, so no other job pays
  // for a log fetch here.
  async function evaluateGuard(job, jobs) {
    if (!installValidationPatterns.length || !matchesPatterns(job.name, installValidationPatterns))
      return null;
    const logTail = await getLogTail(job);
    if (!logTail) return null;
    return evaluateBinaryExecGuard({
      job,
      logTail,
      jobs,
      installPatterns: installValidationPatterns,
    });
  }

  async function classifyFailure(job, guard) {
    // `classifierAvailable: false` is the load-bearing field, not `confidence: 0`. Downstream needs to tell "the model looked and was unsure" apart from "the model never answered", and those are indistinguishable by confidence alone -- a real verdict may legitimately carry a low confidence. Sniffing
    // `confidence === 0` would conflate them, which is how retry-everything got
    // mistaken for a judgment in the first place.
    const fallback = {
      classification: 'transient',
      confidence: 0,
      reason: 'classifier unavailable',
      classifierAvailable: false,
    };
    const logTail = await getLogTail(job);
    if (!logTail) return { ...fallback, reason: 'no job log available to classify' };

    const ai = await callClassifierModel(logTail);
    if (!ai)
      console.log(`[AI] Classification failed for "${job.name}" -- the classifier did not answer`);
    const result = ai ? { ...ai, classifierAvailable: true } : fallback;

    if (guard) {
      console.log(`[guard] ${guard.reason}`);
      if (guard.override) {
        console.log(
          `[guard] Overriding "${result.classification}" (${result.confidence}) with code-change -- no retry`
        );
        // The guard is a deterministic cross-job check, not a model call, so it counts as an available verdict even when the classifier was down. guardForced marks this verdict as SYNTHESISED by a deterministic cross-job check rather than read off a log. The retry allowlist may override a model's code-change verdict (operator decision 2026-07-30) but must never override this one,
        // so the distinction has to travel with the verdict rather than be inferred from confidence: a real classifier can also answer 1.0.
        return {
          classification: 'code-change',
          confidence: 1,
          reason: guard.reason,
          classifierAvailable: true,
          guardForced: true,
        };
      }
    }
    return result;
  }

  // Helper: log failure details with formatted header
  function logFailure(job, reason, runAttempt) {
    const msg = `${reason}: "${job.name}"`;
    console.log('');
    console.log('='.repeat(70));
    console.log(msg);
    if (job.id) {
      console.log(
        `   Job URL: ${WK_GH_ORIGIN}/${context.repo.owner}/${context.repo.repo}/actions/runs/${targetRunId}/job/${job.id}`
      );
    }
    console.log(`   Run attempt: ${runAttempt}/${MAX_ATTEMPTS}`);
    console.log('='.repeat(70));
    return msg;
  }

  // Helper: force-cancel the workflow run. Waits for critical jobs (WATCHDOG_WAIT_PATTERNS) to finish before cancelling, so cleanup traps (e.g., deleting temp D1 databases) can complete.
  //
  // RETURNS true when the run was actually cancelled, false when the cancel was suppressed by the event exemption. Callers use it to decide whether to end the generation: a real cancel is terminal, a suppressed one is not, and the watchdog must keep monitoring an exempt run so later failures still get their logs captured. `await forceCancel(...)` without checking the result would
  // end the chain at the first failure on the nightly, which is precisely the under-diagnosis this wave exists to fix.
  //
  // `preamble` is text that must survive the roster rebuild below: a budget cancel (T4.2) has no failed job of its own to name, and without it a run that also carries an unrelated failure would lose the CI BUDGET VIOLATION line from its roster annotation.
  //
  // `cause` says why the cancel is asked for (see CANCEL_CAUSE_BUDGET): only the live-job budget call site passes 'budget', which the no-auto-cancel label does not hold back.
  async function forceCancel(failureMsg, { preamble = '', cause = CANCEL_CAUSE_FAILURE } = {}) {
    // Re-fetch the job list so the cancellation names EVERY job that has failed by now, not only the one that drove the decision. Between the poll that detected the first failure and this call (AI classification + the critical-job wait below both take time) sibling jobs can also flip to failure; without this an operator or agent reading the cancelled run re-scans every job to find
    // failures the watchdog already saw. Best-effort:
    // if the refetch fails we fall back to the driving job's message.
    try {
      const jobsNow = await github.paginate(
        github.rest.actions.listJobsForWorkflowRun,
        { owner: context.repo.owner, repo: context.repo.repo, run_id: targetRunId, per_page: 100 },
        (response) => response.data
      );
      const failedNow = jobsNow.filter(
        (j) => j.conclusion === 'failure' && !excludePatterns.some((p) => j.name.includes(p))
      );
      if (failedNow.length > 0) {
        const { lines, summary } = formatFailureRoster(failedNow, {
          owner: context.repo.owner,
          repo: context.repo.repo,
          runId: targetRunId,
        });
        console.log('');
        for (const line of lines) console.log(line);
        failureMsg = preamble ? `${preamble}; ${summary}` : summary;
      }
    } catch (e) {
      console.log(
        `Warning: could not build the full failure roster (${e.message}); reporting the driving job only.`
      );
    }

    // The cancel-exemption check sits AFTER the roster build (an exempt run still gets the full "here is everything that failed" banner) and BEFORE the critical-job drain (there is nothing to drain for if nothing is being cancelled). This is the single chokepoint: all five call sites route through forceCancel, including the no-drain Review Gate path, so the exemption cannot be
    // bypassed by adding a sixth.
    // Labels are re-read HERE, at the decision, not trusted from the start of the generation: a label put on the PR after a run has started must hold that run open at its next failure, and one taken off must let the next failure cancel.
    await refreshPrLabels();
    const exemption = evaluateCancelExemption({
      runEvent: targetRunEvent,
      labels: prLabels,
      cause,
    });
    if (exemption.exempt) {
      console.log('');
      console.log('#'.repeat(70));
      console.log(`NOT cancelling run ${targetRunId}: ${exemption.reason}`);
      console.log('Leaving the run to finish so GitHub reports its true conclusion.');
      console.log('#'.repeat(70));
      await signalByDesign(
        core,
        'left-uncancelled',
        'Run left uncancelled so it reports its own conclusion',
        failureMsg,
        targetRunId
      );
      return false;
    }

    const waitPatternsRaw = process.env.WATCHDOG_WAIT_PATTERNS || '';
    const waitPatterns = waitPatternsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (waitPatterns.length > 0) {
      const maxWait = 300000; // 5 minutes
      const waitPoll = 15000; // 15 seconds
      const waitStart = Date.now();

      while (Date.now() - waitStart < maxWait) {
        try {
          const allJobs = await github.paginate(
            github.rest.actions.listJobsForWorkflowRun,
            {
              owner: context.repo.owner,
              repo: context.repo.repo,
              run_id: targetRunId,
              per_page: 100,
            },
            (response) => response.data
          );
          const criticalRunning = allJobs.filter(
            (j) => j.status === 'in_progress' && waitPatterns.some((p) => j.name.includes(p))
          );
          if (criticalRunning.length === 0) break;
          const elapsed = Math.round((Date.now() - waitStart) / 1000);
          console.log(
            `Waiting for critical jobs (${elapsed}s): ${criticalRunning.map((j) => j.name).join(', ')}`
          );
        } catch (e) {
          console.log(`Warning: failed to check critical jobs: ${e.message}`);
          break; // Don't block cancellation on API errors
        }
        await new Promise((r) => setTimeout(r, waitPoll));
      }
    }

    console.log('Force-cancelling workflow run...');
    try {
      await github.request('POST /repos/{owner}/{repo}/actions/runs/{run_id}/force-cancel', {
        owner: context.repo.owner,
        repo: context.repo.repo,
        run_id: targetRunId,
      });
    } catch (e) {
      // Fallback to regular cancel if force-cancel not available
      console.log(`Force-cancel failed (${e.message}), using regular cancel...`);
      await github.rest.actions.cancelWorkflowRun({
        owner: context.repo.owner,
        repo: context.repo.repo,
        run_id: targetRunId,
      });
    }
    // THIS FAILURE IS THE WATCHDOG WORKING, and for months nothing said so.
    //
    // The watchdog cancels the CI run it monitors, then setFailed()s to signal that it did. Measured 2026-08-26 over three days of runs: 63 of the 64 repo-wide `failure` conclusions are THIS line. A human scanning the Actions tab, a dashboard, and any sweeper that keys on `conclusion` cannot tell it apart from a real failure -- which is exactly why the nightly retry has to exclude
    // this workflow by path.
    //
    // run-name cannot carry the distinction: GitHub evaluates it at run CREATION from inputs, before this outcome exists. The step summary is the earliest surface that can, so write one.
    await signalByDesign(
      core,
      'pipeline-cancelled',
      'Pipeline cancelled by the watchdog',
      failureMsg,
      targetRunId
    );
    return true;
  }

  // PR labels, fetched LIVE from the API: the event payload's label list is frozen at the event that created the run, so a label added afterwards (e.g. no-auto-retry added right before rerunning failed jobs) would be invisible in context.payload and silently ignored.
  //
  // RE-READ AT EVERY DECISION, not once per generation. One read at start made a label take effect only when the next generation began (up to WATCHDOG_DEADLINE_SECONDS later), and a failure landing inside that window cancelled a run its PR had already been labelled to hold open. refreshPrLabels runs once here, once per newly handled failure, and once inside forceCancel: one request
  // per decision, none per idle poll. A failed read keeps the last list that WAS read (the event payload before any read succeeds) and says so, rather than reading as "no labels".
  let skipAutoRetry = false;
  let prLabels = context.payload.pull_request?.labels?.map((l) => l.name) || [];
  async function refreshPrLabels() {
    if (!prNumber) return;
    try {
      const liveLabels = await github.rest.issues.listLabelsOnIssue({
        owner: context.repo.owner,
        repo: context.repo.repo,
        issue_number: prNumber,
        per_page: 100,
      });
      prLabels = liveLabels.data.map((l) => l.name);
    } catch (e) {
      console.log(
        `Could not fetch live PR labels (${e.message}) - keeping the last list read: [${prLabels.join(', ')}]`
      );
    }
    const nowSkipAutoRetry = prLabels.includes('no-auto-retry');
    if (nowSkipAutoRetry !== skipAutoRetry) {
      console.log(
        nowSkipAutoRetry
          ? 'Label "no-auto-retry" detected - will not auto-retry on failures'
          : 'Label "no-auto-retry" is no longer on the PR - auto-retry is back on'
      );
    }
    skipAutoRetry = nowSkipAutoRetry;
  }
  await refreshPrLabels();
  if (prLabels.includes(NO_AUTO_CANCEL_LABEL)) {
    console.log(
      `Label "${NO_AUTO_CANCEL_LABEL}" detected - a failed job will not cancel the run; time budgets are still enforced`
    );
  }

  // A refused rerun leaves the pending-rerun chain with nothing to do: in pending mode nothing is classified or cancelled, and the one remaining action just got vetoed by the deterministic backstop. End immediately instead of idle-polling generations until the run completes.
  if (pendingRerun && skipRerun) {
    console.log('Pending rerun refused by the attempt-cap backstop - ending the watchdog chain');
    return;
  }

  console.log('Watchdog started - monitoring jobs for failures...');
  console.log(
    `Target run: ${targetRunId}${deadlineMs ? ` | generation deadline: ${deadlineMs / 60000}m` : ''}`
  );
  console.log(`Exclude patterns: ${excludePatterns.join(', ')}`);
  console.log(`No-retry patterns: ${noRetryPatterns.join(', ')}`);
  console.log(`Install-validation patterns: ${installValidationPatterns.join(', ')}`);
  console.log(`Max runtime: ${maxRuntime / 3600000} hours`);

  // Loop-invariant: parse env var once. Cancelled jobs with elapsed runtime at or above this threshold are treated as "stuck" (likely hit their declared timeout-minutes) and bypass the AI / retry path -- a hung job will hang again on retry. REFINED by ruling #f8b7f499 (2026-10-22): a stuck job whose stalled step is an infra step (evaluateInfraStallRetry) takes the retry path under MAX_ATTEMPTS, because
  // run 39766647743 lost three attempts to apt, KVM setup and an image build running slow with nothing failing. A stall in a test step keeps the T4.3 rule below.
  //
  // 15, not 60 (PLAN-ci-time-budget T4.3). Every job's `timeout-minutes` is now the per-job budget (T4.1), so a leg the platform killed at its timeout is a BUDGET VIOLATION, not a flake: at 60 a 15-minute timeout read as a "normal cancellation" and went down the retry path, re-running a job that had already blown its budget. A JOB_BUDGET_CAPS job (K8s Ceph 25, K8s Multinode 30) is judged
  // against its own cap instead, so an infra cancel of one at, say, 20 minutes is still a retryable cancellation, and its timeout kill at 25 is not.
  const STUCK_THRESHOLD_MIN = Number.parseInt(
    process.env.STUCK_THRESHOLD_MIN || String(DEFAULT_STUCK_THRESHOLD_MIN),
    10
  );
  const stuckThresholdFor = (j) => jobBudgetFor(j.name, STUCK_THRESHOLD_MIN);
  const jobElapsedMin = (j) => {
    const startMs = jobRunStartMs(j);
    if (startMs === null || !j.completed_at) return 0;
    return Math.round((new Date(j.completed_at).getTime() - startMs) / 60000);
  };
  console.log(
    `Stuck-threshold: ${STUCK_THRESHOLD_MIN}m, or the job's budget cap (cancellations at or after this are budget violations and are not retried)`
  );

  // The threshold alone misses most timeout kills: since ce8ac0ad5 many jobs declare a `timeout-minutes` well under 15 (build-www 5, gate-tests 5, extract-renet-cross 9), and one killed at 5 read as a retryable cancellation. So a cancelled job under the threshold has its check-run annotations read, and GitHub's own "has exceeded the maximum execution time" line
  // (TIMEOUT_KILL_ANNOTATION_RE) marks it a timeout kill whatever its minutes. Needs `checks: read` on the watchdog job. A failed read falls back to the threshold, logged, and is not cached, so the next poll asks again. Keyed by job id: a rerun attempt's job is a new check run.
  // REPEAT FAILURES (agent/plans/PLAN-tooling-speed.md D7). The same job's signature on the previous attempt, read from that attempt's job list and its check-run annotations, which a rerun leaves readable. Any read failure answers "no previous signature", which keeps the retry: an unknown is never a repeat.
  async function failureAnnotations(job) {
    try {
      const { data } = await github.rest.checks.listAnnotations({
        owner: context.repo.owner,
        repo: context.repo.repo,
        check_run_id: job.id,
        per_page: 50,
      });
      return data;
    } catch (e) {
      console.log(`[repeat] could not read "${job.name}"'s annotations (${e.message})`);
      return null;
    }
  }
  async function repeatOfPreviousAttempt(job, attempt) {
    if (!(Number(attempt) >= 2)) {
      return evaluateRepeatFailure({ current: null, previous: null, attempt });
    }
    let previous = null;
    try {
      const { data } = await github.request(
        'GET /repos/{owner}/{repo}/actions/runs/{run_id}/attempts/{attempt_number}/jobs',
        {
          owner: context.repo.owner,
          repo: context.repo.repo,
          run_id: targetRunId,
          attempt_number: Number(attempt) - 1,
          per_page: 100,
        }
      );
      const prev = (data.jobs || []).find(
        (j) => j.name === job.name && (j.conclusion === 'failure' || j.conclusion === 'timed_out')
      );
      if (prev) {
        previous = failureSignature(prev, await failureAnnotations(prev));
        // Annotations naming no cause: read the cause from that attempt's own log (fetched by its job id, never through getLogTail's by-name cache, which holds THIS attempt's job).
        if (!previous.firstError) previous.firstError = firstErrorFromLog(await fetchJobLogs(prev));
      }
    } catch (e) {
      console.log(`[repeat] could not read attempt ${Number(attempt) - 1}'s jobs (${e.message})`);
    }
    const current = failureSignature(job, await failureAnnotations(job));
    if (!current.firstError) current.firstError = firstErrorFromLog(await getLogTail(job));
    const verdict = evaluateRepeatFailure({ current, previous, attempt: Number(attempt) });
    console.log(`[repeat] "${job.name}": ${verdict.reason}`);
    return verdict;
  }

  const timeoutKills = new Map();
  async function readTimeoutKill(job) {
    if (timeoutKills.has(job.id)) return timeoutKills.get(job.id);
    try {
      const { data } = await github.rest.checks.listAnnotations({
        owner: context.repo.owner,
        repo: context.repo.repo,
        check_run_id: job.id,
        per_page: 50,
      });
      const kill = findTimeoutKillAnnotation(data);
      timeoutKills.set(job.id, kill);
      if (kill) console.log(`[timeout] "${job.name}" was killed by its timeout: ${kill.message}`);
      return kill;
    } catch (e) {
      console.log(
        `[timeout] could not read "${job.name}"'s check-run annotations (${e.message}); falling back to the ${stuckThresholdFor(job)}m stuck-threshold`
      );
      return null;
    }
  }

  while (Date.now() - startTime < maxRuntime) {
    const elapsed = Date.now() - startTime;
    const elapsedMin = Math.round(elapsed / 60000);

    // Chained mode: hand off before the slim runner's hard 15-minute cap can kill this job mid-decision. Reaching here means no terminal path fired (those all return without the output), so the run is still live.
    if (deadlineMs && elapsed >= deadlineMs) {
      console.log(
        `[${elapsedMin}m] Generation deadline reached with the run still live - handing off to the next watchdog generation${pendingRerun ? ' (rerun still pending)' : ''}`
      );
      core.setOutput('continue', 'true');
      core.setOutput('pending_rerun', pendingRerun ? 'true' : 'false');
      return;
    }

    // Fetch run status and jobs, retrying on transient API errors (e.g. 401 Bad credentials)
    let run, allJobs;
    try {
      ({ data: run } = await github.rest.actions.getWorkflowRun({
        owner: context.repo.owner,
        repo: context.repo.repo,
        run_id: targetRunId,
      }));
      // Refreshed every poll rather than captured once: a rerun keeps the same run id and the same event, so this is stable, but re-reading it means forceCancel can never act on a stale value from a previous generation.
      targetRunEvent = run.event;

      if (!announcedExemption && evaluateCancelExemption({ runEvent: targetRunEvent }).exempt) {
        announcedExemption = true;
        console.log(
          `Run event "${targetRunEvent}" is cancel-exempt - failures are recorded and the run is left to conclude on its own`
        );
      }

      allJobs = await github.paginate(
        github.rest.actions.listJobsForWorkflowRun,
        {
          owner: context.repo.owner,
          repo: context.repo.repo,
          run_id: targetRunId,
          per_page: 100,
        },
        (response) => response.data
      );
    } catch (e) {
      console.log(`[${elapsedMin}m] API error (will retry next poll): ${e.message}`);
      await new Promise((resolve) => setTimeout(resolve, pollInterval));
      continue;
    }

    // Budget check, right after the job fetch and before anything else reads `allJobs` -- evaluateBudget already excludes WATCHDOG_EXCLUDE_PATTERNS itself, so this runs on the unfiltered list. A no-op (both minutes null) when the workflow has not set either budget env var.
    //
    // ENFORCEMENT (T4.2). A live job over its budget under WATCHDOG_BUDGET_MODE=enforce (or the run over its budget under WATCHDOG_RUN_BUDGET_MODE=enforce) goes through forceCancel, the single chokepoint, so the CANCEL_EXEMPT_EVENTS exemption applies to it exactly as to every other cancel: a nightly or a dispatch is recorded, never rewritten to `cancelled`. The no-auto-cancel
    // label does NOT apply (cause 'budget'): it holds a run open past a failed job, not past a live job that will not finish. Not in pending-rerun mode, where the retry decision is already made and nothing is cancelled. reportBudget dedupes per job, so an exempt run is not re-asked every poll.
    if (jobBudgetMin !== null || runBudgetMin !== null) {
      const budgetMessages = reportBudget(
        evaluateBudget({
          jobs: allJobs,
          run,
          nowMs: Date.now(),
          jobBudgetMin,
          runBudgetMin,
          excludePatterns,
          jobMode: budgetJobMode,
          runMode: budgetRunMode,
        }),
        allJobs
      );
      // A pending rerun (an infra hold, or a transient classification) skips enforcement ONLY while every new violation is itself an infra stall: a later test-step or run-level overrun still reaches the cancel, so it can never be recorded as enforced and left running (review 8aaf3a8e.1).
      const allInfraStalls =
        budgetMessages.length > 0 &&
        budgetMessages.every((m) => m.job && isInfraStep(stalledStep(m.job)?.name));
      if (budgetMessages.length > 0 && !(pendingRerun && allInfraStalls)) {
        const budgetMsg = budgetMessages.map((m) => m.text).join('; ');
        console.log('#'.repeat(70));
        console.log(`Budget enforcement: ${budgetMsg}`);
        console.log('#'.repeat(70));
        // Ruling #f8b7f499: every enforced violation a live JOB stalled in an infra step (no run-level one, which names no step) holds a pending rerun instead of cancelling. No single-job cancel exists in the REST API, so the job is left to its own `timeout-minutes` (the budget, T4.1); the run then completes and the pending-rerun path below persists its log (the job-logs endpoint 404s while it is live) and re-runs it. One non-infra violation among them keeps today's pipeline cancel.
        const verdicts = [];
        if (allInfraStalls && !pendingRerun) {
          await refreshPrLabels();
          const newerRunExists =
            run.run_attempt >= MAX_ATTEMPTS
              ? undefined
              : await hasNewerRun({ github, context, run });
          for (const m of budgetMessages) {
            verdicts.push(
              evaluateInfraStallRetry({
                stepName: stalledStep(m.job)?.name,
                attempt: run.run_attempt,
                maxAttempts: MAX_ATTEMPTS,
                newerRunExists,
                skipAutoRetry,
              })
            );
          }
        }
        if (verdicts.length > 0 && verdicts.every((v) => v.retry)) {
          for (const [i, m] of budgetMessages.entries()) {
            core.error(
              `${m.text}. INFRA STALL, RETRIED: ${verdicts[i].reason}. The pipeline is not cancelled; the job ends at its timeout-minutes and is re-run once the run completes.`
            );
          }
          pendingRerun = await holdInfraStallRerun(budgetMsg);
        } else {
          for (const v of verdicts.filter((x) => x.infra && !x.retry)) {
            console.log(`Infra stall NOT retried: ${v.reason}`);
          }
          // Operator ruling ASKED:2026-12-31T04:33Z ("Yes, let them go on"): a job over its limit does not take the others down. It ends red at its own `timeout-minutes`, which check:ci-lane-budget holds at the budget or below, and the others report. The run's own budget is report-only (`runMode`) and cancels only where it is set to `enforce`.
          if (budgetMessages.every((m) => m.job)) {
            for (const m of budgetMessages) {
              core.error(
                `${m.text}. The job ends at its timeout-minutes, and the other jobs go on.`
              );
            }
          } else if (
            await forceCancel(budgetMsg, { preamble: budgetMsg, cause: CANCEL_CAUSE_BUDGET })
          ) {
            return;
          }
        }
      }
    }

    // Filter out excluded jobs
    const monitoredJobs = allJobs.filter(
      (j) => !excludePatterns.some((pattern) => j.name.includes(pattern))
    );

    const completed = monitoredJobs.filter((j) => j.status === 'completed');
    const inProgress = monitoredJobs.filter((j) => j.status === 'in_progress');
    const queued = monitoredJobs.filter((j) => j.status === 'queued');
    const failed = monitoredJobs.filter((j) => j.conclusion === 'failure');
    const cancelled = monitoredJobs.filter((j) => j.conclusion === 'cancelled');

    console.log(
      `[${elapsedMin}m] Run: ${run.status} | Jobs: ${completed.length} done, ${inProgress.length} running, ${queued.length} queued, ${failed.length} failed, ${cancelled.length} cancelled`
    );

    // A held quality force-cancel fires as soon as its siblings settle. This sits BEFORE every other exit path in the loop: the all-jobs-complete branch below would otherwise return first and the run would end with no cancellation annotation naming the failures at all.
    if (pendingQualityCancel) {
      const stillRunning = pendingNoRetryJobs({
        jobs: monitoredJobs,
        noRetryPatterns,
        excludePatterns,
      });
      const heldSec = heldSince ? Math.round((Date.now() - heldSince) / 1000) : 0;
      const expired = heldSec >= HELD_CANCEL_MAX_SECONDS;
      if (stillRunning.length === 0 || expired) {
        if (expired) {
          console.log(
            `Held force-cancel EXPIRED after ${heldSec}s with ${stillRunning.length} sibling(s) still running. ` +
              'The drain collects a full roster; it does not keep a known-red run alive behind one slow lane.'
          );
        } else {
          console.log(
            'All no-retry jobs are terminal - firing the held force-cancel with the full roster'
          );
        }
        if (await forceCancel(heldQualityFailureMsg)) return;
        pendingQualityCancel = false; // exempt run: recorded, not cancelled; keep monitoring
      } else {
        console.log(
          `[${elapsedMin}m] Force-cancel held ${heldSec}s/${HELD_CANCEL_MAX_SECONDS}s: ` +
            `waiting on ${stillRunning.length} no-retry job(s)`
        );
      }
    }

    // Check if workflow was externally cancelled (mass cancellation)
    if (cancelled.length > 0 && cancelled.length >= completed.length / 2) {
      console.log(
        `Workflow externally cancelled (${cancelled.length}/${completed.length} jobs cancelled) - exiting`
      );
      return;
    }

    // Distinguish stuck-job timeouts from normal cancellations. A cancelled job that ran longer than STUCK_THRESHOLD_MIN almost certainly hit its declared timeout-minutes (or GitHub's 6h default), not a manual / supersession / watchdog cancel -- those happen within minutes of the job starting. The classifier path treats all cancellations as potentially transient and auto-retries;
    // that's how we ended up with a 4-hour debian-13 hang retried automatically before any human noticed. Stuck jobs go straight to force-cancel with no retry. (STUCK_THRESHOLD_MIN + jobElapsedMin hoisted above the loop as loop-invariants.)
    // Under the threshold, GitHub's own timeout annotation decides (see readTimeoutKill). Not in pending-rerun mode, which classifies nothing, and not for a job already handled.
    for (const j of cancelled) {
      if (pendingRerun || handledJobs.has(j.name) || jobElapsedMin(j) >= stuckThresholdFor(j))
        continue;
      await readTimeoutKill(j);
    }
    const isTimeoutKill = (j) =>
      jobElapsedMin(j) >= stuckThresholdFor(j) || Boolean(timeoutKills.get(j.id));
    const stuckCancellations = cancelled.filter(isTimeoutKill);
    const normalCancellations = cancelled.filter((j) => !isTimeoutKill(j));

    // Supersession check, and it must come BEFORE the classification below. Once a cancelled job reaches classifyFailure the damage is already done: a billed Workers AI request is spent and core.setFailed marks the step red, and nothing downstream un-marks it. See evaluateSupersession.
    //
    // The cheap local half is evaluated first so a healthy run never pays for the API call, and the answer is re-derived per poll rather than cached because a real failure can land at any time and must flip the verdict back immediately.
    const cheapSupersession = evaluateSupersession({
      failedCount: failed.length,
      normalCancelledCount: normalCancellations.length,
      newerRunExists: false,
    });
    if (cheapSupersession.noFailures && cheapSupersession.hasCancellations) {
      const newerRunExists = await hasNewerRun({ github, context, run });
      const verdict = evaluateSupersession({
        failedCount: failed.length,
        normalCancelledCount: normalCancellations.length,
        newerRunExists,
      });
      if (verdict.superseded) {
        console.log(`[supersession] ${verdict.reason} - exiting without classifying or failing`);
        core.notice(
          `Run ${targetRunId} was superseded by a newer run on "${run.head_branch}". ` +
            `${normalCancellations.length} job(s) cancelled, 0 failed. This is not a pipeline failure.`
        );
        return;
      }
    }

    // Unified failure + cancellation handling. AI classifies the failure and decides: transient (retry + keep monitoring) or code-change (force-cancel everything). Stuck cancellations bypass AI (a hung job will hang again on retry).
    const failedOrCancelled = [...failed, ...normalCancellations, ...stuckCancellations];

    // Filter to only NEW failures (not already handled in a previous poll). In pending-rerun mode classification stops entirely: the retry decision is already made, every failed job gets rerun at completion anyway, and the old exit-after-dispatch design never classified late failures either.
    const newFailures = pendingRerun
      ? []
      : failedOrCancelled.filter((j) => !handledJobs.has(j.name));

    // The binary-exec guard can defer an install-validation failure whose sibling platforms are still running: until the matrix settles, the same log cannot be told apart from a CDN flake and a corrupt build, and both a retry and a cancellation would be premature. Deferring must not starve the other failures in this poll, so pick the first candidate the guard does not defer
    // instead of always taking newFailures[0]. Deferred jobs are left out of handledJobs so a later poll reconsiders them; the 3h watchdog timeout is the backstop.
    let job = null;
    let jobGuard = null;
    for (const candidate of newFailures) {
      const guard = failed.includes(candidate) ? await evaluateGuard(candidate, allJobs) : null;
      if (guard?.defer) {
        if (!deferredJobs.has(candidate.name)) {
          deferredJobs.add(candidate.name);
          console.log(`[guard] ${guard.reason}`);
          console.log(
            `[guard] install matrix unfinished; deferring "${candidate.name}" until it completes`
          );
        }
        continue;
      }
      job = candidate;
      jobGuard = guard;
      break;
    }

    if (job) {
      const jobMin = jobElapsedMin(job);
      const isStuck = stuckCancellations.includes(job);
      const timeoutKill = isStuck ? timeoutKills.get(job.id) || null : null;
      const reason = jobEndReason(failed.includes(job), timeoutKill, isStuck, jobMin);
      // let, not const: the transient branch below widens the message to the
      // full failure roster before recording it.
      let failureMsg = logFailure(job, reason, run.run_attempt);
      handledJobs.add(job.name);

      // Capture this job's log NOW, before any branch below decides what to do about it. Capture is evidence, not classification, and tying the two together loses the evidence exactly where it matters most.
      //
      // It used to happen as a side effect of classifyFailure, which is only reached on the last branch. Every earlier branch -- a no-retry Quality failure, a cancel-exempt scheduled run, max-attempts -- returned or continued without ever fetching a log. So the NIGHTLY, which now takes the exempt path by construction, captured nothing at all. Caught by
      // test_gate_watchdog_log_capture.py's scheduled-run case, which expected one captured file and found zero.
      //
      // Cached in logTails, so the later classification does not re-fetch.
      await getLogTail(job);

      // The labels as they are NOW, before the no-auto-retry branch below reads them (forceCancel re-reads them again for its own decision).
      await refreshPrLabels();

      // 0. Stuck cancellations bypass AI + retry -- the job hung once, retrying would just hang again. Force-cancel and surface a loud annotation so the operator investigates the root cause. The one exception (ruling #f8b7f499): a kill whose stalled step is an INFRA step (evaluateInfraStallRetry) is the runner's stall, not the code's, and takes the retry path under MAX_ATTEMPTS.
      if (isStuck) {
        // A job GitHub's annotation names as timed out is judged against its declared timeout-minutes (rounded, "5m0s" -> 5); one caught by the threshold alone against the threshold.
        const threshold =
          timeoutKill && timeoutKill.timeoutMin !== null
            ? Math.round(timeoutKill.timeoutMin)
            : stuckThresholdFor(job);
        const budgetText =
          budgetEnforcedText(job.name, jobMin, threshold) + budgetStepNote(job, Date.now());
        const stallStep = stalledStep(job)?.name;
        const stall = evaluateInfraStallRetry({
          stepName: stallStep,
          attempt: run.run_attempt,
          maxAttempts: MAX_ATTEMPTS,
          // Asked only when the answer can matter: an infra step under the attempt cap.
          newerRunExists:
            isInfraStep(stallStep) && run.run_attempt < MAX_ATTEMPTS
              ? await hasNewerRun({ github, context, run })
              : undefined,
          skipAutoRetry,
        });
        budgetViolationLog.push({
          kind: 'timeout',
          name: job.name,
          minutes: jobMin,
          budgetMin: threshold,
          enforced: true,
          message: budgetText,
        });
        flushBudgetReport();
        if (stall.retry) {
          console.log(
            `"${job.name}" reached its ${threshold}m budget in an infra step -- ${stall.reason}`
          );
          core.error(
            `${budgetText}. INFRA STALL, RETRIED: ${stall.reason}. Its log is captured; the job is re-run once the run completes.`
          );
          pendingRerun = await holdInfraStallRerun(failureMsg);
          await new Promise((resolve) => setTimeout(resolve, pollInterval));
          continue;
        }
        if (stall.infra) console.log(`Infra stall NOT retried: ${stall.reason}`);
        console.log(
          `"${job.name}" reached its ${threshold}m budget before cancellation -- a budget violation (timeout kill), no retry`
        );
        core.error(
          timeoutKill
            ? `${budgetText}. GitHub killed it after ${jobMin}m: "${timeoutKill.message}". Not retried; investigate the slow step before re-running.`
            : `${budgetText}. Cancelled after ${jobMin}m, at or past the ${threshold}m stuck-threshold: its declared timeout-minutes likely expired. Not retried; investigate the slow step before re-running.`
        );
        // Cause 'failure', deliberately, although the text says budget: this job is already DEAD (GitHub's timeout killed it), so a cancel reclaims nothing from it and would only take the still-reporting jobs down, which is what the no-auto-cancel label exists to prevent. The budget was enforced by the kill itself, and the job is still never retried.
        if (await forceCancel(failureMsg, { preamble: budgetText })) return;

        // Cancel-exempt run (the nightly, or a PR labelled no-auto-cancel): the failure is recorded but the run is left to conclude on its own, so forceCancel returned false and did NOT end this generation. The job is nonetheless TERMINAL AND STUCK, so it must not fall through into the branches below.
        //
        // Falling through was a real regression, introduced when forceCancel began returning a boolean and caught in review of PR #541. Branch 4
        // would be reached with `isFailure: failed.includes(job)` === false --
        // correct, it IS a cancellation -- and evaluateRetryEligibility's "non-stuck cancellation is a runner/infra flake" path would resolve it to retry:true. The nightly would then re-run a job that had already hung for STUCK_THRESHOLD_MIN, which is exactly what branch 0 exists to prevent: "the job hung once, retrying would just hang again".
        //
        // sleep+continue rather than a bare `continue`, matching the drain path above: skipping the poll interval would busy-loop.
        await new Promise((resolve) => setTimeout(resolve, pollInterval));
        continue;
      }

      // 1. No-retry jobs (Quality, Review Gate) -- fast fail, no AI. Only for real FAILURES: a Quality failure (lint/type error) is deterministic, so retrying is pointless and we force-cancel fast. A non-stuck CANCELLATION of a Quality job, by contrast, is a runner/infra flake (not a code error) -- nuking a 0-failure run for it is wrong. Let cancellations fall through to the retry
      // handling below so a flaky-cancelled job can be re-run instead.
      //
      // The full roster still reaches the operator in ONE round: the drain below holds this cancel until every sibling no-retry lane is terminal, and forceCancel re-fetches the job list so the annotation names every job that failed by then.
      //
      // NO_DRAIN_PATTERNS is the exception. CLAUDE.md specifies that Review Gate fails immediately and force-cancels, full stop -- there is no sibling verdict worth waiting for when the red means "reply to the review".
      const noRetryVerdict = evaluateNoRetryCancel({
        jobName: job.name,
        isFailure: failed.includes(job),
        noRetryPatterns,
      });
      if (noRetryVerdict.cancel) {
        console.log(
          `"${job.name}" matches no-retry pattern${noRetryVerdict.noDrain ? ' (no drain)' : ''}`
        );

        // Drain before cancelling (see pendingNoRetryJobs). No-drain jobs keep the instant kill; everything else waits for its siblings so one round reports every failing lane instead of the first one.
        const stillRunning = noRetryVerdict.noDrain
          ? []
          : pendingNoRetryJobs({ jobs: monitoredJobs, noRetryPatterns, excludePatterns });
        if (stillRunning.length > 0) {
          pendingQualityCancel = true;
          heldSince = heldSince || Date.now();
          // Keep the FIRST held message: forceCancel re-fetches the job list and builds the full roster itself, so this is only the fallback text for the case where that refetch fails.
          heldQualityFailureMsg = heldQualityFailureMsg || failureMsg;
          console.log(
            `Holding the force-cancel until ${stillRunning.length} sibling no-retry job(s) finish: ` +
              stillRunning.map((j) => `"${j.name}"`).join(', ')
          );
          await new Promise((resolve) => setTimeout(resolve, pollInterval));
          continue;
        }

        if (await forceCancel(failureMsg)) return;

        // Cancel-exempt run: recorded, not cancelled, and this branch has already reached its verdict -- a no-retry job never retries, by definition. Falling through would hand it to branch 4, which independently re-derives "no retry" for a real failure and so reaches the same answer, but only after paying for a classifyFailure call (a billed Workers AI request) and emitting
        // duplicate log lines. Same outcome, wasted work, noisier log. Flagged as a non-blocking nit in review of PR #541; skipping is both cheaper and clearer.
        await new Promise((resolve) => setTimeout(resolve, pollInterval));
        continue;
      }

      // 2. Label: no-auto-retry -- force-cancel immediately
      if (skipAutoRetry) {
        console.log('Force-cancel due to "no-auto-retry" label');
        if (await forceCancel(failureMsg)) return;
      }
      // 3. Max attempts reached -- force-cancel
      else if (run.run_attempt >= MAX_ATTEMPTS) {
        console.log(`Attempt ${run.run_attempt}/${MAX_ATTEMPTS} -- no more retries`);
        if (await forceCancel(failureMsg)) return;
      }
      // 4. First failure: AI classifies. Transient -> hold a PENDING RERUN and keep monitoring. The chain waits
      // for the run to complete, reruns every failed job from this attempt
      // itself, and keeps watching attempt 2. Further failures are not classified while a rerun is pending (they get rerun anyway). Code-change -> force-cancel now, retry would be pointless.
      else {
        const statusesBefore = classifierStatuses.length;
        const ai = await classifyFailure(job, jobGuard);
        const repeat = await repeatOfPreviousAttempt(job, run.run_attempt);
        const eligibility = evaluateRetryEligibility({
          repeat,
          jobName: job.name,
          // Failures and non-stuck cancellations both reach this branch; only the former is a verdict about the code. See evaluateRetryEligibility.
          isFailure: failed.includes(job),
          classification: ai.classification,
          confidence: ai.confidence,
          classifierAvailable: ai.classifierAvailable !== false,
          threshold: AI_CONFIDENCE_THRESHOLD,
          retryAllowlistPatterns,
          // The binary-exec guard SYNTHESISES a code-change verdict to block a retry deliberately; the allowlist override must never undo that.
          guardForced: ai.guardForced === true,
        });

        // Make a classifier outage visible at run level rather than letting it hide behind a confident-looking "transient" line. Without this the only symptom of a dead classifier is that everything gets retried, which looks exactly like a healthy classifier meeting a flaky day.
        if (ai.classifierAvailable === false) {
          core.warning(
            `Failure classifier unavailable for "${job.name}" (${ai.reason}; ${classifierOutageNote(classifierStatuses.slice(statusesBefore))}). ` +
              `EVERY provider in the chain declined to answer: ` +
              `${CLASSIFIER_PROVIDERS.map((p) => p.name).join(' then ')}. ` +
              `Retry policy fell back to the known-flaky allowlist (a safety net, not a classifier): ` +
              `${eligibility.retry ? 'retrying' : 'failing fast'}. ` +
              `See issue #537.`
          );
        }

        if (eligibility.retry) {
          console.log(
            `[AI] "${job.name}" -> ${ai.classification} (${ai.confidence}): ${ai.reason}`
          );
          // The rerun covers every failed job from this attempt, so name them all in the annotation too (not just the classified one).
          if (failed.length > 1) {
            const { summary } = formatFailureRoster(failed, {
              owner: context.repo.owner,
              repo: context.repo.repo,
              runId: targetRunId,
            });
            failureMsg = summary;
            console.log(
              `Will retry all ${failed.length} failed jobs: ${failed.map((j) => `"${j.name}"`).join(', ')}`
            );
          }
          console.log(`Retrying: ${eligibility.reason}`);
          console.log(
            'Holding a pending rerun; the chain reruns the failed jobs once the run completes.'
          );
          pendingRerun = true;
          await signalByDesign(
            core,
            'rerun-pending',
            'Holding a pending rerun for a transient failure',
            failureMsg,
            targetRunId
          );
          // DON'T return -- keep monitoring until completion, then rerun below.
        } else {
          console.log(
            `[AI] "${job.name}" -> ${ai.classification} (${ai.confidence}): ${ai.reason}`
          );
          console.log(`No retry: ${eligibility.reason}`);
          if (await forceCancel(failureMsg)) return;
        }
      }
    }

    // Pending rerun: the run has finished, so retry its failed jobs and keep monitoring the new attempt (the workflow resets the generation counter). Checked BEFORE the completed-exit below, which would end the chain.
    if (pendingRerun && run.status === 'completed') {
      const rerunVerdict = evaluatePendingRerun({
        attempt: run.run_attempt,
        maxAttempts: MAX_ATTEMPTS,
        newerRunExists:
          run.run_attempt >= MAX_ATTEMPTS ? undefined : await hasNewerRun({ github, context, run }),
      });
      if (!rerunVerdict.rerun) {
        console.log(
          `Run ${targetRunId} completed; no retry: ${rerunVerdict.reason} - ending the chain`
        );
        return;
      }
      // Persist every job the rerun will re-run BEFORE it runs (persistJobLog). The classified failure was captured when it was handled, but an infra stall was held while its job was still live and unreadable, and a sibling that failed after the hold was never handled at all. getLogTail caches by name, so an already-captured job costs nothing.
      const toRerun = monitoredJobs.filter(
        (j) =>
          j.conclusion === 'failure' || j.conclusion === 'cancelled' || j.conclusion === 'timed_out'
      );
      if (toRerun.length === 0) {
        // An infra-stalled job can still finish inside its timeout; rerun-failed-jobs on a run with nothing to re-run is an API error, not a retry.
        console.log(
          `Run ${targetRunId} completed with no failed or cancelled job - nothing to re-run, ending the chain`
        );
        return;
      }
      // A REPEAT IS NEVER RETRIED (D7): when every failed job repeats its previous attempt's step and first error line, the rerun would only re-prove it. A cancelled job, or one failure that differs, keeps the rerun (GitHub re-runs every non-successful job either way).
      if (Number(run.run_attempt) >= 2 && toRerun.every((j) => j.conclusion === 'failure')) {
        const repeats = [];
        for (const j of toRerun) repeats.push(await repeatOfPreviousAttempt(j, run.run_attempt));
        if (repeats.every((r) => r.repeat)) {
          console.log(
            `Run ${targetRunId} completed; no retry: every failed job repeats attempt ${run.run_attempt - 1} exactly - ending the chain`
          );
          return;
        }
      }
      for (const j of toRerun) await getLogTail(j);
      if (await executeRerun()) {
        core.setOutput('continue', 'true');
        core.setOutput('pending_rerun', 'false');
        core.setOutput('rerun_executed', 'true');
      } else {
        core.setFailed(`Run ${targetRunId} completed but the pending rerun could not be triggered`);
      }
      return;
    }

    // Exit when workflow run is externally completed
    if (run.status === 'completed' && elapsed >= minRuntime) {
      console.log(
        `Workflow run completed (conclusion: ${run.conclusion}) - exiting watchdog (after ${elapsedMin}m)`
      );
      return;
    }

    // Exit when all monitored jobs are complete, with grace period to handle partial reruns. Not while a rerun is pending: the chain must survive to the run's completion to trigger that rerun. (The original deadlock this exit prevented -- the in-run watchdog being the only job keeping run.status in_progress -- no longer exists in chained mode, but the grace period still smooths
    // job-list lag around attempt transitions.)
    if (
      !pendingRerun &&
      monitoredJobs.length > 0 &&
      completed.length === monitoredJobs.length &&
      elapsed >= minRuntime
    ) {
      allCompleteStreak++;
      if (allCompleteStreak >= GRACE_POLLS) {
        console.log(
          `All ${monitoredJobs.length} monitored jobs completed for ${allCompleteStreak} consecutive polls - exiting watchdog (after ${elapsedMin}m)`
        );
        return;
      }
      console.log(
        `[${elapsedMin}m] All jobs complete (${allCompleteStreak}/${GRACE_POLLS} polls) - waiting for possible rerun...`
      );
    } else {
      allCompleteStreak = 0;
    }

    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }

  // Timeout reached
  console.log('Watchdog reached 3h timeout - exiting');
  core.warning('Watchdog timeout reached');
};

/**
 * `node .ci/scripts/ci/watchdog-monitor.cjs --selftest`: the retry policy against
 * the REAL allowlist (read from the workflow that sets it, never copied here),
 * with the D7 repeat rule in both directions. Returns the failure count.
 */
function selftest() {
  const fs = require('node:fs');
  const path = require('node:path');
  const wf = fs.readFileSync(
    path.join(__dirname, '..', '..', '..', '.github', 'workflows', 'ops-watchdog-monitor.yml'),
    'utf8'
  );
  const m = /WATCHDOG_RETRY_ALLOWLIST_PATTERNS:\s*'([^']*)'/.exec(wf);
  const allowlist = m
    ? m[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  let failures = 0;
  const check = (label, ok, detail = '') => {
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${ok || !detail ? '' : `: ${detail}`}`);
    if (!ok) failures++;
  };
  check(
    'VACUITY: the real retry allowlist was read from ops-watchdog-monitor.yml',
    allowlist.length > 0,
    'no WATCHDOG_RETRY_ALLOWLIST_PATTERNS in the workflow'
  );
  const e2e = 'Tests + Infra / E2E Ceph';
  check(
    'the fixture job is on the real allowlist',
    matchesPatterns(e2e, allowlist),
    allowlist.join(',')
  );

  const bpfJob = (attempt) => ({
    id: 1000 + attempt,
    name: e2e,
    conclusion: 'failure',
    steps: [
      { name: 'Set up job', conclusion: 'success' },
      { name: 'Renet BPF rebuild check', conclusion: 'failure' },
      { name: 'Post cleanup', conclusion: 'skipped' },
    ],
  });
  const bpfAnnotations = [
    { annotation_level: 'warning', message: 'Node.js 20 actions are deprecated' },
    { annotation_level: 'failure', message: 'bpf object out of date: run make bpf\nexit status 1' },
  ];
  const sig1 = failureSignature(bpfJob(1), bpfAnnotations);
  check(
    'failureSignature reads the failed step and the FIRST LINE of the first failure annotation',
    sig1.step === 'Renet BPF rebuild check' &&
      sig1.firstError === 'bpf object out of date: run make bpf',
    JSON.stringify(sig1)
  );
  const sig2 = failureSignature(bpfJob(2), bpfAnnotations);
  const repeat = evaluateRepeatFailure({ current: sig2, previous: sig1, attempt: 2 });
  check(
    'two attempts on the same step and line are a repeat',
    repeat.repeat === true,
    repeat.reason
  );

  const base = {
    jobName: e2e,
    isFailure: true,
    threshold: 0.8,
    retryAllowlistPatterns: allowlist,
  };
  const outage = {
    ...base,
    classification: 'transient',
    confidence: 0,
    classifierAvailable: false,
  };
  const transient = {
    ...base,
    classification: 'transient',
    confidence: 0.9,
    classifierAvailable: true,
  };
  for (const [label, args] of [
    ['a classifier HTTP 402 outage', outage],
    ['a confident transient verdict', transient],
  ]) {
    const v = evaluateRetryEligibility({ ...args, repeat });
    check(
      `a repeat is NOT retried under ${label}`,
      v.retry === false && v.repeat === true,
      v.reason
    );
  }

  // CONTROLS: the other direction, so the rule cannot pass by refusing everything.
  const first = evaluateRepeatFailure({ current: sig1, previous: null, attempt: 1 });
  const firstVerdict = evaluateRetryEligibility({ ...outage, repeat: first });
  check(
    'CONTROL: a first-attempt E2E failure with the classifier out is still retried (allowlisted)',
    first.repeat === false && firstVerdict.retry === true,
    firstVerdict.reason
  );
  const other = evaluateRepeatFailure({
    current: failureSignature(bpfJob(2), [
      { annotation_level: 'failure', message: 'ssh: connect timed out' },
    ]),
    previous: sig1,
    attempt: 2,
  });
  check(
    'CONTROL: the same step with a different first error line is not a repeat, and keeps its retry',
    other.repeat === false &&
      evaluateRetryEligibility({ ...transient, repeat: other }).retry === true,
    other.reason
  );
  const unknown = evaluateRepeatFailure({
    current: failureSignature(bpfJob(2), []),
    previous: sig1,
    attempt: 2,
  });
  check(
    'CONTROL: an unknown first error line is never a repeat',
    unknown.repeat === false,
    unknown.reason
  );
  const generic = [{ annotation_level: 'failure', message: 'Process completed with exit code 1.' }];
  const genericRepeat = evaluateRepeatFailure({
    current: failureSignature(bpfJob(2), generic),
    previous: failureSignature(bpfJob(1), generic),
    attempt: 2,
  });
  check(
    "CONTROL: GitHub's generic 'Process completed with exit code 1.' is not a first error line, so it never makes a repeat",
    genericRepeat.repeat === false && failureSignature(bpfJob(2), generic).firstError === null,
    genericRepeat.reason
  );
  const bpfLog = (n) =>
    [
      '##[group]Run make -C renet bpf-verify',
      'clang -O2 -target bpf -c bpf/sock.c -o /tmp/sock.o',
      'error: bpf/sock.o differs from a clean clang rebuild; run make bpf and commit',
      '##[endgroup]',
      `##[error]Process completed with exit code ${n}.`,
    ].join('\n');
  check(
    'firstErrorFromLog reads the cause above a generic ##[error] marker',
    firstErrorFromLog(bpfLog(1)) ===
      'error: bpf/sock.o differs from a clean clang rebuild; run make bpf and commit',
    String(firstErrorFromLog(bpfLog(1)))
  );
  const fromLogs = evaluateRepeatFailure({
    current: { step: 'Renet BPF rebuild check', firstError: firstErrorFromLog(bpfLog(1)) },
    previous: { step: 'Renet BPF rebuild check', firstError: firstErrorFromLog(bpfLog(1)) },
    attempt: 2,
  });
  check(
    'two attempts with the same logged cause are a repeat',
    fromLogs.repeat === true,
    fromLogs.reason
  );
  check(
    'CONTROL: a specific ##[error] marker is its own first error line, and an excerpt with no marker has none',
    firstErrorFromLog('step output\n##[error]Docker pull failed: TLS handshake timeout') ===
      'Docker pull failed: TLS handshake timeout' && firstErrorFromLog('all good\n') === null
  );
  check(
    'the specific failure line is read past a generic one that precedes it',
    failureSignature(bpfJob(2), [...generic, ...bpfAnnotations]).firstError ===
      'bpf object out of date: run make bpf'
  );
  check(
    'CONTROL: a non-allowlisted job with the classifier out still fails fast (the outage widens nothing)',
    evaluateRetryEligibility({ ...outage, jobName: 'Build (Docker) / CLI', repeat: first })
      .retry === false
  );
  check(
    'an HTTP 402 is named as a classifier OUTAGE',
    /OUTAGE.*402/.test(classifierOutageNote([402, 500])) &&
      !/OUTAGE/.test(classifierOutageNote([500])),
    classifierOutageNote([402, 500])
  );
  return failures;
}

if (require.main === module) {
  if (process.argv.includes('--selftest')) {
    const n = selftest();
    console.log(`${n === 0 ? '✓' : '✗'} watchdog-monitor selftest: ${n} failure(s)`);
    process.exit(n === 0 ? 0 : 1);
  }
  console.error(
    'usage: node .ci/scripts/ci/watchdog-monitor.cjs --selftest (the monitor itself runs through actions/github-script)'
  );
  process.exit(2);
}

module.exports = monitor;
module.exports.selftest = selftest;
module.exports.evaluateBinaryExecGuard = evaluateBinaryExecGuard;
module.exports.BINARY_EXEC_FAILURE_RE = BINARY_EXEC_FAILURE_RE;
module.exports.formatFailureRoster = formatFailureRoster;
module.exports.evaluateNoRetryCancel = evaluateNoRetryCancel;
module.exports.pendingNoRetryJobs = pendingNoRetryJobs;
module.exports.NO_DRAIN_PATTERNS = NO_DRAIN_PATTERNS;
module.exports.evaluateCancelExemption = evaluateCancelExemption;
module.exports.CANCEL_EXEMPT_EVENTS = CANCEL_EXEMPT_EVENTS;
module.exports.NO_AUTO_CANCEL_LABEL = NO_AUTO_CANCEL_LABEL;
module.exports.JOB_BUDGET_CAPS = JOB_BUDGET_CAPS;
module.exports.DEFAULT_STUCK_THRESHOLD_MIN = DEFAULT_STUCK_THRESHOLD_MIN;
module.exports.jobBudgetFor = jobBudgetFor;
module.exports.findTimeoutKillAnnotation = findTimeoutKillAnnotation;
module.exports.TIMEOUT_KILL_ANNOTATION_RE = TIMEOUT_KILL_ANNOTATION_RE;
module.exports.evaluateRetryEligibility = evaluateRetryEligibility;
module.exports.failureSignature = failureSignature;
module.exports.evaluateRepeatFailure = evaluateRepeatFailure;
module.exports.classifierOutageNote = classifierOutageNote;
module.exports.firstErrorFromLog = firstErrorFromLog;
module.exports.evaluateSupersession = evaluateSupersession;
module.exports.evaluatePendingRerun = evaluatePendingRerun;
module.exports.evaluateBudget = evaluateBudget;
module.exports.budgetStepNote = budgetStepNote;
module.exports.stalledStep = stalledStep;
module.exports.INFRA_STEP_PATTERNS = INFRA_STEP_PATTERNS;
module.exports.RUNNER_STEP_NAMES = RUNNER_STEP_NAMES;
module.exports.RUNNER_STEP_PREFIXES = RUNNER_STEP_PREFIXES;
module.exports.isInfraStep = isInfraStep;
module.exports.evaluateInfraStallRetry = evaluateInfraStallRetry;
