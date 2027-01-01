# Review ddd7e99e: fix(legal): privacy policy and DPA version 2026-11-26 match their disclosures to practice

Commit: ddd7e99e4befddecabe9e305e9732d5074383eee
Repo: console
Branch: 1121-1
Parent: 48ec82c0633df286873361733d37f294415683f0
Patch-Id: 40d8ddbb9af101a4b2408d52b28640873c35bcc7
Reviewed-At: 2026-12-05T09:58:07Z
Model: claude-haiku-5-5
Cost: $0.0082 USD, 1 call(s), 35.5s
Diff: 43621 bytes, 6 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=docs why=Legal document wording and archive updates with registry entries; no code behaviour change.
Dropped: 0
Body-Sig: 5991faeebf60509e

## Findings

### ddd7e99e.1 [low] packages/www/public/legal/archive/data-processing-agreement-2026-11-26.txt:8
Anchor: in-diff
Claim: Line 8 says the DPA does not apply to Telemetry Data processing, but line 54 lists Hostinger as a Subprocessor that receives Telemetry Data under this DPA, and the Subprocessor definition (line 18) covers only Customer Personal Data.
Class: doc-contradicts-code
Resolution: open

### ddd7e99e.2 [low] packages/www/public/legal/archive/data-processing-agreement-2026-11-26.txt:56
Anchor: in-diff
Claim: Line 56 promises at least 30 days' notice before adding a Subprocessor, yet the commit marks version 2026-11-26 as non-material with effective equal to the version date, so the newly disclosed Hostinger subprocessor takes effect with no notice period and no objection window.
Class: other
Resolution: open

### ddd7e99e.3 [low] packages/www/src/i18n/translations/en.json:1917
Anchor: in-diff
Claim: The telemetry policy hero now reads 'Effective Date: November 26, 2026', but this commit adds no telemetry-policy registry version dated 2026-11-26, so the displayed date names a version the registry does not record, contrary to the commit message's claim that heroes agree with registry dates.
Class: doc-contradicts-code
Resolution: not-a-bug | packages/www/src/i18n/translations/en.json:2034, The telemetry page has no registry version of its own, so there was none to add, and its date follows the registered legal pages. | d778be9d 2026-12-27T21:58:21Z

### ddd7e99e.4 [low] .ci/config/legal-documents.json:46
Anchor: in-diff
Claim: The new privacy-policy 2026-11-26 entry is material:false, although it adds a processor (Hostinger) disclosure and new forensics-related processing scope to the DPA; the material flag rests only on the cited operator ruling, so an unrequested re-acceptance decision is being made without a recorded check.
Class: other
Resolution: open
