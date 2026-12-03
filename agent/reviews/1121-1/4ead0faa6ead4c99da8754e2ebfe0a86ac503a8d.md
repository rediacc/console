# Review 4ead0faa: test(e2e): suite 17 proves CSI on the agent and fixes the cgroup anchor review findings

Commit: 4ead0faa6ead4c99da8754e2ebfe0a86ac503a8d
Repo: console
Branch: 1121-1
Parent: 1000ab39d0eda5028fdd8df9d4d89e5bd06757f4
Patch-Id: 060566eceeed504f33e50098cc3a176847a22672
Reviewed-At: 2026-12-03T06:12:24Z
Model: claude-haiku-5-5
Cost: $0.0081 USD, 1 call(s), 53.7s
Diff: 16428 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Test-only change to the e2e suite; no user-facing behaviour changed.
Dropped: 0
Body-Sig: eda7d8fc240eafff

## Findings

### 4ead0faa.1 [low] packages/e2e-tests/tests/kube/17-multinode-cluster.test.ts:585
Anchor: in-diff
Claim: The agent repo folder setup runs `sudo mkdir -p ${repoPath}/manifests` without checking its result, so a mkdir failure is dropped and only surfaces later as a less clear writeFileOn error.
Class: swallowed-error
Resolution: open

### 4ead0faa.2 [low] packages/e2e-tests/tests/kube/17-multinode-cluster.test.ts:356
Anchor: in-diff
Claim: Cleanup detaches and deletes the agent datastore mnagent before the `kube uninstall` line for w2 that follows it, and both calls end in `2>/dev/null; true`; if the agent's kubelet/CSI still uses the datastore, the detach fails silently and mnagent is left behind.
Class: other
Resolution: open

### 4ead0faa.3 [low] packages/e2e-tests/tests/kube/17-multinode-cluster.test.ts:253
Anchor: in-diff
Claim: The pause probe pipeline `pgrep -x pause | xargs -r -I{} cat /proc/{}/cgroup` exits 123 whenever one pause process exits between pgrep and cat, so poll rejects that sample even though path holds output; a transient race can make the later failure read as 'no pause container is running'.
Class: other
Resolution: open
