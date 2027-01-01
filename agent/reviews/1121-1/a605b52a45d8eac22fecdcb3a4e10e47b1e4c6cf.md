# Review a605b52a: feat(cli): tunnels of an app reach the app's own addresses

Commit: a605b52a45d8eac22fecdcb3a4e10e47b1e4c6cf
Repo: console
Branch: 1121-1
Parent: 46d26546814c6971539b547ddf26ce3b9b23636f
Patch-Id: 96384e6b87593488b1dfb8acedf3f7606432f0fa
Reviewed-At: 2026-12-30T19:59:02Z
Model: claude-haiku-5-5
Cost: $0.0177 USD, 1 call(s), 82.2s
Diff: 111011 bytes, 35 files, truncated: yes
Unreviewed: packages/cli/src/services/repo/repo-key-deployment.ts, packages/e2e-tests/tests/23g-app-functions.test.ts, packages/shared/src/cli-contract/animations/overlay/repo.migrate.json, packages/shared/src/cli-contract/data/i18n/en.json
Verdict: findings
Attempt: 1
Labels: bump=minor kind=bug,feature why=Adds VS Code port pinning, editor address and tunnel key handling, plus fixes for tunnels and key removal; new user-facing capability.
Dropped: 0
Body-Sig: 30461071488a7459

## Findings

### a605b52a.1 [medium] packages/cli/src/remote/vscode/settings.ts:203
Anchor: in-diff
Claim: The doc of setHostServerPorts says the VS Code server listens on the ports "of the machine's 127.0.0.1", but this commit makes the server bind the app's editorAddress (a 127.x.y.z address from networkId), so the comment states the wrong address.
Class: doc-contradicts-code
Resolution: fixed 1922eaad15d6011566536a8f3c7c0632f1611701 | d778be9d 2026-12-30T20:04:57Z

### a605b52a.2 [low] packages/cli/src/services/core/vscode-server-remote.ts:194
Anchor: in-diff
Claim: editorAddress checks only that networkId is truthy and that the sum is an integer, not that it stays inside 127.0.0.0/8; a large networkId makes first exceed 0x7fffffff, so the >>> octet split yields a non-loopback or wrapped address instead of an error.
Class: other
Resolution: fixed 1922eaad15d6011566536a8f3c7c0632f1611701 | d778be9d 2026-12-30T20:04:58Z

### a605b52a.3 [low] packages/cli/src/commands/repo-migrate-abandon.ts:172
Anchor: in-diff
Claim: removeKeyOf calls removeRepoKeyIfDeployed, which only writes a failed removal to stderr, so giveUpMove still reports the move as given up with exit 0 while the app's key can remain on the target machine.
Class: swallowed-error
Resolution: not-a-bug | packages/cli/src/services/repo/repo-key-deployment.ts:211 the removal is tried twice and a failure is said; a line that stays opens nothing once the engine has looked at the keys again | d778be9d 2026-12-30T20:04:59Z
