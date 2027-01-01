# Review b62b82ce: feat(docker): the on-premise image carries the fonts of its PDF documents

Commit: b62b82cef1c624bfc0c63c13e5ffea2eeef0bc95
Repo: console
Branch: 1121-1
Parent: 264bbbfe3199685c0c409cf3c1e16436e0e89fec
Patch-Id: c7b6a930075650ec91ad989bc8711f689c813be4
Reviewed-At: 2026-12-26T06:54:01Z
Model: claude-haiku-5-5
Cost: $0.0059 USD, 1 call(s), 33.7s
Diff: 19499 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature,ci why=Adds fonts to the on-premise image, a new capability for PDFs without internet; the airgapped test and Dockerfile stage are CI changes.
Dropped: 0
Body-Sig: a1cc68cd0e81231a

## Findings

### b62b82ce.1 [medium] .ci/rediacc_ci/testrun/onprem_image.py:128
Anchor: in-diff
Claim: The module docstring (item 6) and the commit say the folder holds every pinned font and 'their licenses', but this check passes when any single OFL-*.txt file is present, so a container missing the license of one of the seven fonts still passes the run and the image ships without that license.
Class: doc-contradicts-code
Resolution: open
