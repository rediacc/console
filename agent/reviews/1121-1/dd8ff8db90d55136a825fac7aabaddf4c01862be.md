# Review dd8ff8db: feat(hooks): writers-now runs the survey compiler through --writers-now-survey

Commit: dd8ff8db90d55136a825fac7aabaddf4c01862be
Repo: console
Branch: 1121-1
Parent: 593253779a9ee5162d94a495e3895c7fc097f6f9
Patch-Id: 7e95e564f3127b0eb004401a02822a223628b9ed
Reviewed-At: 2026-12-04T08:37:55Z
Model: claude-haiku-5-5
Cost: $0.0155 USD, 1 call(s), 71.4s
Diff: 95300 bytes, 9 files, truncated: yes
Unreviewed: .claude/rediacc_hooks/tests/test_wl_writersnow.py, docs/agent-reference/plan-records.md
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Internal writers-now compiler verbs in the hooks tooling; Release-Note none in the commit.
Dropped: 0
Body-Sig: f6bb4556ef4e92ae

## Findings

### dd8ff8db.1 [medium] .claude/hooks/stop/wl_cli.py:3532
Anchor: in-diff
Claim: The docstring says `--dry-run` writes the survey and the UNSURE file and records nothing, but the code writes the armed brief drafts (`_survey_armed_drafts`, called at line 3594) before the `if dry:` branch, so a dry run also writes the `-armed/` directory.
Class: doc-contradicts-code
Resolution: fixed a8ddbeab7b9c974a23a07dbe2f771c7ed1a9fcb0 | d778be9d 2026-12-04T19:05:00Z

### dd8ff8db.2 [medium] .claude/hooks/stop/wl_cli.py:3443
Anchor: in-diff
Claim: `_survey_plans` returns [] on an OSError reading QUEUE.md, so when plan words are given and the queue is unreadable the round compiles with no plans and is recorded with no error, which can clear the writers-now-due check for the window.
Class: swallowed-error
Resolution: fixed a8ddbeab7b9c974a23a07dbe2f771c7ed1a9fcb0 | d778be9d 2026-12-04T19:05:01Z

### dd8ff8db.3 [low] .claude/hooks/stop/wl_cli.py:3620
Anchor: in-diff
Claim: On a rerun onto the same survey path the seeds file is rewritten from the wider window, but the ledger row that start_round appended keeps the seed count of its own narrower window, so the row's seed_count can disagree with the survey's Seeds table.
Class: other
Resolution: fixed a8ddbeab7b9c974a23a07dbe2f771c7ed1a9fcb0 | d778be9d 2026-12-04T19:05:01Z
