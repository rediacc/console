# Review d79b2da0: fix(ci): deploy-inventory company cells held by their open box, bench lab companies exempt from probe and alert, boot-test declared

Commit: d79b2da02abbcdd230d37a6d7c82faa6f2984dbe
Repo: console
Branch: 1121-1
Parent: 32096bbe39e051ec77815cdd6622e733fb40eadf
Patch-Id: b3cc41aaa5e4951cb1164abadfc0a15bad692bbc
Reviewed-At: 2026-12-03T08:13:01Z
Model: claude-haiku-5-5
Cost: $0.0121 USD, 1 call(s), 67.1s
Diff: 44732 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=CI gate internals only; no user-facing product change.
Dropped: 0
Body-Sig: 964c9a922c9b7457

## Findings

### d79b2da0.1 [medium] .ci/rediacc_ci/quality/deploy_inventory.py:670
Anchor: in-diff
Claim: The _live_companies docstring says the listing is 'the listing of cf_leftovers.live_companies', but the new body no longer calls cf_leftovers at all; it calls registry.Registry(control_db.transport(), bench=...) for each of the two databases.
Class: doc-contradicts-code
Resolution: fixed b0a6fe453793c54a79a64966c8063bb78779d8bb | d778be9d 2026-12-03T11:12:05Z

### d79b2da0.2 [medium] .ci/rediacc_ci/quality/deploy_inventory.py:471
Anchor: in-diff
Claim: The company_holds docstring says a cell whose box is unknown to the plan is judged and that 'an unknown box is never a pass', but a judged cell with evidence returning "" (for example boot-test, which the commit makes green for every company) is counted covered and passes.
Class: doc-contradicts-code
Resolution: fixed b0a6fe453793c54a79a64966c8063bb78779d8bb | d778be9d 2026-12-03T11:12:05Z

### d79b2da0.3 [medium] .ci/rediacc_ci/quality/deploy_inventory.py:581
Anchor: in-diff
Claim: The boot-test evidence reader returns the same tree-level verdict for every company, so a specific company whose boot test never ran is green for boot-test as long as the template and case files exist; the per-company M1 cell for boot-test can no longer go red for that company.
Class: other
Resolution: not-a-bug | .ci/rediacc_ci/quality/deploy_inventory.py:566 boot-test verdict is tree-level on purpose (DI18) since every company boots from the shared template | d778be9d 2026-12-05T09:26:56Z

### d79b2da0.4 [low] .ci/rediacc_ci/quality/deploy_inventory.py:677
Anchor: in-diff
Claim: The old handler caught cf_leftovers.CfError and mapped it to UNCHECKED; the new except tuple names only registry.RegistryUnreachableError, RuntimeError and OSError, so a Cloudflare or credential error of another type would escape as a traceback rather than exit 2 (the diff does not show the error's base class, so this is unverified).
Class: other
Resolution: open

### d79b2da0.5 [low] .ci/rediacc_ci/quality/deploy_inventory.py:677
Anchor: in-diff
Claim: No test drives the new CompanyUnreadableError conversion in _live_companies: the added test_the_live_listing_tags_each_company_with_its_bench_flag covers only the happy path, so the UNCHECKED exit-2 route for an unreadable listing has no control.
Class: missing-control-test
Resolution: fixed b0a6fe453793c54a79a64966c8063bb78779d8bb | d778be9d 2026-12-03T11:12:05Z
