# Review 47dddb88: feat(web): installable PWA with a shell-caching service worker

Commit: 47dddb88a80dc8a8ffcd7d8dfc3bb07ed92f5f49
Repo: private/account
Branch: 1121-1
Parent: f2ac8feadf81c0e473676af7a8e2314e769a4a15
Patch-Id: be8cdd5325371e4ec2d0b322ffb2ee3e158a6494
Reviewed-At: 2026-12-01T15:18:06Z
Model: claude-haiku-5-5
Cost: $0.0060 USD, 1 call(s), 30.7s
Diff: 22381 bytes, 27 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Adds an installable PWA with a service worker and install prompt, a new user-facing capability.
Dropped: 0
Body-Sig: bd20eb09096f5786

## Findings

### 47dddb88.1 [medium] web/src/sw/InstallPrompt.tsx:9
Anchor: in-diff
Claim: main.tsx wraps the app in StrictMode, so in development the effect cleanup calls controller.dispose(), which removes the beforeinstallprompt and appinstalled listeners, and the remount re-runs an effect that does not re-attach them, so the install button never appears in dev builds.
Class: other
Resolution: fixed a06f4639dced52f65ea8ca47319a4ee914a4f7eb | d778be9d 2026-12-05T09:31:24Z

### 47dddb88.2 [medium] web/src/sw/sw.ts:22
Anchor: in-diff
Claim: install calls skipWaiting and activate calls clients.claim and deletes the previous shell cache, so after a deploy an already-open tab that lazily imports a hashed chunk from the old build can fetch a file the new build no longer serves.
Class: other
Resolution: fixed ed76d47201415fe3417668f796cd5e5746b4e666 | d778be9d 2026-12-05T09:31:25Z

### 47dddb88.3 [low] web/src/sw/sw.ts:41
Anchor: in-diff
Claim: The offline navigation fallback, the install precache and the asset cache-put in the fetch and install/activate handlers have no test; the 6 tests only cover the pure strategyFor, staleCaches, precacheList and install-prompt functions, so a broken wiring of the worker events would still pass.
Class: missing-control-test
Resolution: open
