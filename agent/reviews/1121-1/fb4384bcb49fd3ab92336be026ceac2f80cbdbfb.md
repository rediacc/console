# Review fb4384bc: refactor(shared): move the advisory probe engine into @rediacc/shared and judge probe samples

Commit: fb4384bcb49fd3ab92336be026ceac2f80cbdbfb
Repo: console
Branch: 1121-1
Parent: c7674797410ee12f2918ffc73111d692de80f5a4
Patch-Id: a59662315a3cce9d24d2399a10846d8219f60c23
Reviewed-At: 2026-12-02T00:42:56Z
Model: claude-haiku-5-5
Cost: $0.0093 USD, 1 call(s), 38.9s
Diff: 50472 bytes, 7 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Internal refactor that moves the engine and adds a sample runtime used only by the account preview; no user-facing CLI change.
Dropped: 0
Body-Sig: 04c83d3190ad27bd

## Findings

### fb4384bc.1 [medium] packages/shared/src/advisory/probe-sample.ts:81
Anchor: in-diff
Claim: byCommand is keyed by command string, so when two command probes build the identical command (e.g. two config-match probes on the same root/path with different patterns), the later probe id overwrites the earlier one; a sample that supplies output under the earlier probe's id gets a failed command for that probe, so its component reads unknown.
Class: other
Resolution: not-a-bug | packages/shared/src/advisory/probe-sample.ts:1 already resolved at HEAD (fixed): packages/shared/src/advisory/probe-sample.ts:~78. `byCommand` maps each command to an array of probe ids, and | d778be9d 2026-12-05T09:16:38Z

### fb4384bc.2 [medium] packages/shared/src/advisory/probe-sample.ts:101
Anchor: in-diff
Claim: The 'no output in the sample reads as a failed command' fallback (exit 127, ok false) that the commit message and doc promise has no test: the only no-output case (web-new) is not-affected, so the error path never changes the asserted verdict.
Class: missing-control-test
Resolution: fixed 07e55761fc16741750ab10bd9b54c587b98e2f48 | d778be9d 2026-12-05T21:46:23Z

### fb4384bc.3 [low] packages/cli/src/services/advisory/probe-engine.ts:27
Anchor: in-diff
Claim: The header says the entry points take only a VerifiedAdvisory, but the re-exported judgeContainer (and judgeComponent on line 26) now accept JudgedAdvisory, so an unverified advisory can be judged through the CLI door; the previous CLI signature required VerifiedAdvisory.
Class: doc-contradicts-code
Resolution: open
