# Review e261bd31: feat(telemetry): send usage data only after a yes, and name a closed country

Commit: e261bd31ffb9dfea4b85eedbe3d8c4beb1e4841e
Repo: private/renet
Branch: 1121-1
Parent: 9381c14b008b347942e62b7b70b4cbcd36824557
Patch-Id: 32ba4c963597fc5659ec309c1b8b411623bb9bf5
Reviewed-At: 2026-12-25T23:53:27Z
Model: claude-haiku-5-5
Cost: $0.0079 USD, 1 call(s), 40.3s
Diff: 28595 bytes, 11 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Telemetry now sends only after a consent login with new env names; the old names are ignored. A user-visible behaviour change.
Dropped: 0
Body-Sig: 1379764f3b7b3aff

## Findings

### e261bd31.1 [medium] pkg/i18n/locales/en.go:6412
Anchor: in-diff
Claim: The closed-place message says the machine calls from Russia, Belarus or North Korea, but renew.go:355 applies it to every HTTP 451 without checking the country, so a 451 for another legal reason shows the wrong reason.
Class: doc-contradicts-code
Resolution: fixed dd29b55eddca086a026a1649c5e0730a10040fc7 | d778be9d 2026-12-26T05:15:00Z

### e261bd31.2 [medium] pkg/telemetry/attributes.go:11
Anchor: in-diff
Claim: Organization() is now attached to every span (telemetry.go StartSpan) and every log record (EmitLog), but no test asserts the user.organization attribute is present on spans or logs, or absent from metrics as the new comment promises.
Class: missing-control-test
Resolution: not-a-bug | a test holds it: private/renet pkg/telemetry/sent_test.go:27 fails when the attribute is missing where it is sent, or stands on a metric | d778be9d 2026-12-26T05:18:47Z

### e261bd31.3 [low] pkg/telemetry/switch_test.go:31
Anchor: in-diff
Claim: The control case calls New(..., debug=false), which sets the process-global OTel error handler to a no-op (telemetry.go:159) and never restores it, so later tests in the package run with OTel errors silenced.
Class: seam-not-restored
Resolution: fixed 99f96ee1da9a95266db060668c40553cef9380c9 | d778be9d 2026-12-26T05:15:02Z
