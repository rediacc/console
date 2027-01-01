# Review cc72c71e: docs(www): agent safety pages in it, pt, et follow the one-decision rewrite

Commit: cc72c71e4ccaecc55ed19eb540f8167d4b6bbcf1
Repo: console
Branch: 1121-1
Parent: f62286b239ef06118b4f36cb7f8e93cb686ea0d4
Patch-Id: fffe352ee3f5e1e9683e99dac449f661acbd5b5d
Reviewed-At: 2026-12-05T09:50:17Z
Model: claude-haiku-5-5
Cost: $0.0106 USD, 1 call(s), 24.7s
Diff: 108279 bytes, 12 files, truncated: yes
Unreviewed: packages/www/src/content/docs/pt/ai-agents-overview.md, packages/www/src/content/docs/pt/ai-agents-safety.md
Verdict: findings
Attempt: 1
Labels: bump=none kind=docs why=Translation and doc-structure update of www safety pages only; no user-facing CLI change.
Dropped: 0
Body-Sig: 7e9e6af6d4ef6f6d

## Findings

### cc72c71e.1 [low] packages/www/src/content/docs/et/ai-agents-safety.md:40
Anchor: in-diff
Claim: The new table row links to #one-decision-opt-in-and-policy-ceiling, but this file's heading is '## Üks otsus: sõnaselge nõusolek JA poliitika lagi', so the in-page anchor matches no heading and the 'allpool' link does not scroll to the section.
Class: other
Resolution: not-a-bug | packages/www/src/content/docs/et/ai-agents-safety.md:33, The broken in-page anchor is no longer on the page. | d778be9d 2026-12-27T21:57:32Z

### cc72c71e.2 [low] packages/www/src/content/docs/et/ai-agents-safety.md:61
Anchor: in-diff
Claim: The bullet links to #how-a-local-opt-in-is-verified-on-each-os (copied from the English page), but this file's heading is '## Kuidas kohalikku sõnaselget nõusolekut igal OS-il kontrollitakse', so the anchor resolves to nothing.
Class: other
Resolution: not-a-bug | packages/www/src/content/docs/et/ai-agents-safety.md:1, The link to the English OS-verification anchor is gone. | d778be9d 2026-12-27T21:57:33Z

### cc72c71e.3 [low] packages/www/src/content/docs/it/ai-agents-safety.md:40
Anchor: in-diff
Claim: The Grand-repo table row links to #one-decision-opt-in-and-policy-ceiling, but the Italian heading '## Una sola decisione: adesione esplicita E limite della policy' produces a different slug, so the link lands at the top of the page instead of the section.
Class: other
Resolution: not-a-bug | packages/www/src/content/docs/it/ai-agents-safety.md:30, The broken anchor was removed. | d778be9d 2026-12-27T21:57:33Z
