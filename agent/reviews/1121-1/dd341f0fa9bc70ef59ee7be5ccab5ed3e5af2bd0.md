# Review dd341f0f: fix(sshca): renet sshca speaks through the catalog in all 13 locales

Commit: dd341f0fa9bc70ef59ee7be5ccab5ed3e5af2bd0
Repo: private/renet
Branch: 1121-1
Parent: cd78170dda277ba1752917f19f9f33a51d95c70b
Patch-Id: 0f7bf899c51abf87b3391cad41bc0e5cffdf459f
Reviewed-At: 2026-12-01T23:46:31Z
Model: claude-haiku-5-5
Cost: $0.0118 USD, 1 call(s), 33.3s
Diff: 140734 bytes, 24 files, truncated: yes
Unreviewed: pkg/i18n/locales/ko.go, pkg/i18n/locales/pt.go, pkg/i18n/locales/ru.go, pkg/i18n/locales/tr.go, pkg/i18n/locales/zh.go, pkg/sshca/authorized_keys.go, pkg/sshca/machine.go, pkg/sshca/notice.go, pkg/sshca/state.go, pkg/sshca/units.go, pkg/sshca/watch.go
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Translates renet sshca help, status and error text into 13 locales; a fix-type change with no new capability.
Dropped: 0
Body-Sig: 11aa253bc385c845

## Findings

### dd341f0f.1 [medium] cmd/renet/sshca.go:265
Anchor: in-diff
Claim: `renet sshca status` no longer prints the machine-readable `cut-off true|false` line; it prints a translated prose label (`State: cut off` in en, `Zustand: gesperrt` in de), so any script that greps the old line breaks in every locale, and the new active/cut-off text is only checked for the English cut-off case.
Class: other
Resolution: not-a-bug | cmd/renet/sshca.go:258-262 --json is the machine-readable form; the prose status line is localized by design, there are no external consumers, and cmd/renet/sshca_test.go:144 now pins both states. | d778be9d 2026-12-02T09:15:02Z

### dd341f0f.2 [low] pkg/sshca/sshca_test.go:396
Anchor: in-diff
Claim: The watcher test now stops on `strings.Contains(line, "Applied")`, which matches only the English catalog text; if the test process resolves to a non-English locale the cancel never fires and the test ends on the 5s deadline rather than context.Canceled, and the diff does not pin the locale.
Class: missing-control-test
Resolution: fixed bf42c2e8beba1d4fa3904c7d00cdc981157c4f55 | d778be9d 2026-12-02T09:15:03Z
