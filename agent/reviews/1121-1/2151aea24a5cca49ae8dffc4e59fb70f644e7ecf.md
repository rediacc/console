# Review 2151aea2: fix(tutorials): give the recording bridge a swap file

Commit: 2151aea24a5cca49ae8dffc4e59fb70f644e7ecf
Repo: console
Branch: 1121-1
Parent: c3cba4917b317ed9f042d9bdc75a9d277b623e63
Patch-Id: 56a66b673a26dad00aa3a1790902d2fe817450d8
Reviewed-At: 2026-12-01T08:45:41Z
Model: claude-haiku-5-5
Cost: $0.0025 USD, 1 call(s), 17.2s
Diff: 1863 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Recorder tooling bootstrap only; no shipped surface changes per release note.
Dropped: 0
Body-Sig: 709ae72e53f16aed

## Findings

### 2151aea2.1 [medium] .ci/media/bridge.sh:182
Anchor: in-diff
Claim: The comment says the swap file 'is created once', but the guard at line 183 re-runs fallocate/mkswap/swapon on every bootstrap where no swap is active, including after a bridge reboot, because nothing persists the swap in /etc/fstab.
Class: doc-contradicts-code
Resolution: fixed 009ba5dcf751d16b85ef2b78b1a52e3e841d3659 | d778be9d 2026-12-05T09:27:06Z

### 2151aea2.2 [low] .ci/media/bridge.sh:183
Anchor: in-diff
Claim: The swap file is never added to /etc/fstab, so after a VM reboot it stays inactive until the next bootstrap run, and a recording started without bootstrap still OOMs on the same peak.
Class: other
Resolution: open

### 2151aea2.3 [low] .ci/media/bridge.sh:183
Anchor: in-diff
Claim: The new swap branch has no test; the stated verification is only shellcheck and a format check, so a regression in the guard or the swapon/mkswap chain would not be caught.
Class: missing-control-test
Resolution: open
