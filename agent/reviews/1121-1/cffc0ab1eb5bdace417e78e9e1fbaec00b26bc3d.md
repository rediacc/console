# Review cffc0ab1: fix(ai): the named-target guard asks its candidates on an executor-built question card

Commit: cffc0ab1eb5bdace417e78e9e1fbaec00b26bc3d
Repo: console
Branch: 1121-1
Parent: e70218a243fa625c3cc76f05021dc3ba5cff1038
Patch-Id: 28cd5b54682d327c3a29ef465763587c2790a20a
Reviewed-At: 2026-12-07T04:29:14Z
Model: claude-haiku-5-5
Cost: $0.0067 USD, 1 call(s), 33.2s
Diff: 31806 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes the refusal's plural text and makes the named-target guard stream a question card; internal, but the model-facing refusal text changed.
Dropped: 0
Body-Sig: d21dcb5b2dad9b18

## Findings

### cffc0ab1.1 [medium] packages/cli/src/services/ai/guards/provenance.ts:122
Anchor: in-diff
Claim: The question text is cut with `.slice(0, CARD_QUESTION_MAX)` at 500 characters, so when the candidate list is long the card's question ends mid-name and drops the tail of the list, although the doc on line 108 promises the whole bounded candidate list in the question.
Class: doc-contradicts-code
Resolution: open

### cffc0ab1.2 [low] packages/cli/src/services/ai/guards/provenance.ts:124
Anchor: in-diff
Claim: When there are no candidates, `labels` is only ["None of these"], a single option that the card schema most likely rejects, so the card falls back to null silently; the comment on line 108 does not say this case exists and no test covers it.
Class: missing-control-test
Resolution: open
