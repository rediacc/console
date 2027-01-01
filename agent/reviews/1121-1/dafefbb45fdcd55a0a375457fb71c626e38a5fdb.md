# Review dafefbb4: fix(www): the keyboard scrolling script leaves an author's name, role and tab stop alone, and the smoke gate follows its rules

Commit: dafefbb45fdcd55a0a375457fb71c626e38a5fdb
Repo: console
Branch: 1121-1
Parent: 4b9d6cb9291c5d0e92f0544c53ac44608d0affc7
Patch-Id: fb3a465603f0f6e4aa1a740b84d9cc73bedac648
Reviewed-At: 2026-12-23T01:26:58Z
Model: claude-haiku-5-5
Cost: $0.0104 USD, 1 call(s), 67.9s
Diff: 20882 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Changes keyboard tab-stop behaviour of scroll-focus for authored markup and tightens the smoke gate; a site fix with no release note.
Dropped: 0
Body-Sig: a623f800d2af162b

## Findings

### dafefbb4.1 [medium] scripts/gates/check-browser-smoke.ts:245
Anchor: in-diff
Claim: A table head with no background of its own reports getComputedStyle(th).backgroundColor as 'rgba(0, 0, 0, 0)', which luminance() reads as black, so its contrast ratio ignores the card's real background and can pass or fail wrongly in the dark theme.
Class: other
Resolution: fixed 511cec9d360637d6ca548187ef079f7bb1f4927d | d778be9d 2026-12-23T01:39:26Z

### dafefbb4.2 [medium] packages/www/src/components/__tests__/footer-headings-and-language-button.test.tsx:47
Anchor: in-diff
Claim: The regex /tierEl\.\w+ = .*/ only matches plain '=' assignments, so a second write such as 'tierEl.textContent +=' or 'tierEl.append(...)' passes the test that claims the script writes the heading once only.
Class: missing-control-test
Resolution: fixed 511cec9d360637d6ca548187ef079f7bb1f4927d | d778be9d 2026-12-23T01:39:26Z

### dafefbb4.3 [low] packages/www/public/scripts/scroll-focus.js:47
Anchor: in-diff
Claim: The comment at line 4 says what an author set by hand stays, but this line removes any tabindex from a pre.astro-code block that fits, including one the author set by hand on that element.
Class: doc-contradicts-code
Resolution: fixed 511cec9d360637d6ca548187ef079f7bb1f4927d | d778be9d 2026-12-23T01:39:26Z
