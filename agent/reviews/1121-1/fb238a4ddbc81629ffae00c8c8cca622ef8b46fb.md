# Review fb238a4d: fix(enterprise): the proof lab passes the OpenBao path itself

Commit: fb238a4ddbc81629ffae00c8c8cca622ef8b46fb
Repo: console
Branch: 1121-1
Parent: 65062ed0050758e39b71e819edb1716489cf7109
Patch-Id: 4819a341b8b5479fa10e2d51c7632918b1af3f54
Reviewed-At: 2026-12-18T00:28:24Z
Model: claude-haiku-5-5
Cost: $0.0047 USD, 1 call(s), 17.4s
Diff: 19841 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal enterprise proof harness fix; the commit says no customer-visible change.
Dropped: 0
Body-Sig: 6a584bcc3b5debd1

## Findings

### fb238a4d.1 [low] .ci/rediacc_ci/enterprise/lab.py:1169
Anchor: in-diff
Claim: bao_path() uses `source.get(BAO_PATH_ENV) or DEFAULT_BAO_PATH`, so an empty string falls back to `enterprise` but a whitespace-only value such as " " is returned as the OpenBao path unchanged; no test covers whitespace.
Class: other
Resolution: fixed 75d02c6a71207d42299d9fe91c9a4f96530e2789 | d778be9d 2026-12-18T05:12:15Z

### fb238a4d.2 [low] .ci/rediacc_ci/enterprise/lab.py:297
Anchor: in-diff
Claim: With ENTERPRISE_PROOF_BAO_PATH unset, the context for export and remove (including delete_data=True) now binds the shared `enterprise` store silently, where the removed refusal used to stop the run; the commit states this intent, but the fail-closed guard for destructive paths is gone.
Class: other
Resolution: fixed 75d02c6a71207d42299d9fe91c9a4f96530e2789 | d778be9d 2026-12-18T05:12:15Z
