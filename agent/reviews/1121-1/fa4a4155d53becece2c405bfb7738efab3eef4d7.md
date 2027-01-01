# Review fa4a4155: fix(locking): a list of processes that cannot be read is not taken for nobody at work

Commit: fa4a4155d53becece2c405bfb7738efab3eef4d7
Repo: private/renet
Branch: 1121-1
Parent: c257597b9bf863ee30458d8b6b0e901533d96a3f
Patch-Id: 249b0725cdfc0829b50ca70f985d652ec2291004
Reviewed-At: 2026-12-31T04:22:18Z
Model: claude-haiku-5-5
Cost: $0.0071 USD, 1 call(s), 42.3s
Diff: 20290 bytes, 13 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes lock-holder detection and a BPF gate check; no new user-facing capability.
Dropped: 0
Body-Sig: e317b0cfb462259e

## Findings

### fa4a4155.1 [high] pkg/locking/holders_linux.go:61
Anchor: in-diff
Claim: HolderPIDs returns no error when a process's fdinfo or fd list cannot be read (its own doc says such a holder 'is not found'), so for an install run by another account Note.Runs and ofTheHolder see no holder and allow the undo of a live install, contrary to the commit's claim that an unreadable list is an error.
Class: other
Resolution: fixed ea3acbb94fb9dc11c3e08e710ec10af5317b4c72 | d778be9d 2026-12-31T04:48:57Z

### fa4a4155.2 [high] build.sh:104
Anchor: in-diff
Claim: The expected-name list mixes bare names (gen.go, toolchain/Dockerfile) with ./-prefixed globs (./*.c, ./*_bpfel.o, ./*_bpfel.go), so one group can never match the names in objects.sha256 and the diff fails, making ebpf_generate exit 1 on every build.
Class: other
Resolution: not-a-bug | private/renet/pkg/ebpf/objects.sha256:1 the list has the same two spellings, bare for the first two and ./ for the rest, so the comparison matches; the build of fa4a4155 went through it | d778be9d 2026-12-31T04:27:53Z
