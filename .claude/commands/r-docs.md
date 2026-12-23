---
description: Bring the docs back in line with the code. Finds what changed since the last recorded sync (.ci/config/docs-sync-state.json), staffs parallel Sonnet docs writers in leases that verify every claim against the code, rewrite pages to short task-oriented pages of about 500 words, and report every bug, security hole or inconsistency they meet; the lead lands the pages, fixes the findings in the same session, runs the cross-page link pass, then the 12-locale translation wave, and records the new sync point. Free text after the command narrows the scope (a slug, a topic such as "backup", `full` to ignore the recorded sync point, or `since <ref>`).
argument-hint: "[full | since <ref> | <slug or topic>...]"
---

## Docs sync

- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- HEAD: !`git rev-parse --short HEAD`
- Last recorded sync: !`python3 -c "import json,os;p='.ci/config/docs-sync-state.json';s=json.load(open(p))['lastSync'] if os.path.exists(p) else None;print('none recorded' if s is None else ' '.join([s['commit'],s['at'],s['scope']]))" || echo "state file UNREADABLE: repair .ci/config/docs-sync-state.json before scoping"`
- Memory available (GB): !`free -g | awk '/Mem:/{print $7}'`
- Arguments: `$ARGUMENTS`

The operator's rulings behind this command (2026-12-03, agent/plans/PLAN-ui-findings-docs-proof.md R1 to R9 and agent/d778be9d/ux-rulings.md): every docs page except the CLI reference (`cli-application`) is short and task-oriented at about 500 words; English is written first and all 12 translations ship before the work is called finished; screenshots are English, light theme, WebP in git; plan limits have one source (`packages/shared/src/subscription/constants.ts`) and the docs link to it rather than restate it; verification sub-agents report every bug, security hole or inconsistency, and the session fixes them, without the reports exposing private code.

### 1. Scope

The default is a general code-to-docs sync, focused by what changed since the last recorded sync:

- With a recorded sync and no `full`: list the code paths changed since it in the console AND inside every submodule, because a console diff only shows a submodule as one gitlink line:
  - console: `git log --name-only --format= <lastSync.commit>..HEAD -- packages workers scripts | sort -u`
  - each submodule in `lastSync.submodules` (today `private/account`, `private/renet`, `private/elite`, `private/homebrew-tap`): `git -C <path> log --name-only --format= <recorded sha>..HEAD | sort -u`, prefixed with the submodule path. A submodule with no recorded sha (new since the last sync) is scanned whole. Renet changes (commands, flags, defaults, machine behaviour) map to the CLI and operations pages; account changes (routes, portal pages under `web/src/pages`, `PAGE_DOCS` rows in `web/src/lib/page-docs.ts`, emails, limits) map to the portal, account and licensing pages.
  Map the changed paths to docs pages: a CLI command path to the pages that name it (`grep -l` over `packages/www/src/content/docs/en/`), a portal page to its `PAGE_DOCS` row, a plan-limit or pricing change to every page that links the limits. Pages the mapping finds come first; the rest of the English pages follow in the same run only when the arguments say `full`.
- With `full`, no recorded sync, or a `since <ref>` the state file does not hold: every English page over 500 words (`wc -w`), largest first, `cli-application.md` excepted.
- With a slug or topic: only those pages and their children.

Read the state file's top-level `owed` list for the pages and findings a previous run left owed and add them to the scope.

### 2. Group and staff

Group the scoped pages by topic into file-disjoint groups of 5 to 10 pages (a page and the `<slug>-<topic>.md` children it may grow stay in one group). Before the wave, size it to memory: about 3 GB per writer plus 6 GB spare (docs/workstation-resources.md section 9). Start every group in ONE message as an `Agent` call with `subagent_type: www-site`, `model: sonnet`, `isolation: worktree`, `run_in_background: true`, each brief opening with the docs brief below and naming its pages as `Owns`. Track each with `worklist.py --add` and `--lease <id> +120 worker:<agent id>` once the id is back.

**The docs brief** (paste verbatim into each writer's prompt, then the group's page list):

```
DOCS SYNC WRITER. Goal: every English docs page in your group becomes short, consistent and easy to understand, about 500 words per page (hard cap 650), in the same template: 2-5 sentences of purpose; the task-oriented body (short sections, numbered steps for tasks, one table only where it beats prose); "Related" links. Treat the existing text as probably outdated: verify each claim against the code, rewrite, split or delete; never keep text because it exists.
- A page over the cap splits: the original slug stays as the hub (no page redirect needed) and detail moves to `<slug>-<topic>.md` beside it, same frontmatter shape (title, description, category, tags, subcategory, order with a decimal after the hub, language: en).
- Every heading anchor linked from anywhere (grep the repo for `/docs/<slug>#` and `<slug>#`, including private/account/web/src/lib/page-docs.ts, blog posts and changelog.astro) stays on the hub or is listed in the report as `old-slug#anchor -> new-slug#anchor`; links inside your own pages are fixed by you.
- Facts: plan limits only by linking to the pricing page or the one plan-limit table; command names and flags must match packages/shared/src/cli-contract/data/contract.json; a claim that cannot be verified is dropped or listed under "unverified" in the report.
- English only (packages/www/src/content/docs/en/). Never touch other locales.
- Prose: docs/agent-reference/prose-style.md (no first or second person in prose; imperative steps are fine). Describe user-visible behaviour only: no internal paths, private module names, algorithms, keys, internal endpoints or architecture of private code. Compliance and legal pages never strengthen a claim beyond what the product does.
- FINDINGS: report every bug, security hole or inconsistency between docs, CLI, portal and code met while verifying, one line each: severity, the user-visible behaviour, and the module path for the lead. Never paste private source code or describe its internals; the lead fixes them.
- Lease rules: commit on the detached HEAD with `./run.sh worktree commit --msg - -- <paths>` (the message on stdin; a `--msg` file must sit under `$(git rev-parse --git-dir)/lease-msg/`, and a `mktemp` path is refused), trailers `PR-TASK: <epic>`, `Plan-Box: none -- docs sync` and `Release-Note: none -- docs sync, published with the www build`; no Co-Authored-By; never push, branch, rebase, amend, cherry-pick or touch agent/**; no git checkout/restore/stash/clean/reset; no www build.
- Accept: every page of the group under 650 words (`wc -w`); `.ci/scripts/quality/check_prose_style.py check <file>` clean on each page touched; no link inside your pages to an anchor that does not exist. A red page stops only itself: the other pages are finished, and the report lists every red (CLAUDE.md rule 3).
- Report: per page old -> new words, new pages, the anchor move list, FINDINGS, unverified claims, commits, commands with rc.
```

### 3. Land, then fix what the writers found

As each writer reports: spot-check one page against the code (rule 3), land with `./run.sh worktree land <id> --run --me <me>` (fall back to the printed `git cherry-pick -x` lines only when `--run` refuses, and say why), collect the tree with `./run.sh worktree gc --write --id <id>`, tick its item with the landed sha.

Every FINDINGS line becomes a worklist item the same turn and is fixed this session (CLAUDE.md rule 2): security holes first, by a lease writer of the right type (`renet-dev` for private/renet, `account-dev` or `general-purpose` for private/account, `general-purpose` for the CLI), each with tests first and a control that fails without the fix. Worklist items and commit messages describe the behaviour, never quote private code.

### 4. The cross-page pass

Once every group has landed, one writer (same brief, `Owns` the English docs, the blog link lines, changelog.astro, `page-docs.ts` anchors) repoints every moved anchor from the reports, checks every `/docs/<slug>#<anchor>` link in English sources against the real heading ids, moves any gate that hardcodes a split page (for example scripts/gates/check-mcp-docs-parity.ts), and drains the prose baseline (`check_prose_style.py check --drain`). Then run the www build once, alone on the machine.

### 5. Translations

`rehype-stable-heading-ids` assigns heading ids by position from the English file and fails the www build when a locale's heading structure differs, so a restructured English page breaks its 12 locale copies until they are retranslated: the translation wave is part of the sync, not a later task. One `sonnet` writer per locale (the `i18n-guardian` agent type), each re-translating every page the English pass changed or created, naturalized per docs/i18n/CONVENTIONS.md, with `npm run check:ci-i18n-www-translation-freshness` and `npm run check:ci-i18n-docs-untranslated` as accept. Old locale copies may still carry internal details the English pass removed; that makes this wave a priority, not polish.

### 6. Record the sync point

When the English pages, the findings fixes, the cross-page pass and the translations have landed, update `.ci/config/docs-sync-state.json`: `lastSync` becomes `{commit: <HEAD sha>, submodules: {<path>: <that submodule's HEAD sha>, ...} for every submodule that the git submodule listing names, at: <UTC>, scope: <general|full|topic list>, pages: <count>, findings: <count fixed>}`, and the previous `lastSync` moves to the front of `history`; the top-level `owed` list is replaced by the pages and findings left for the next run (empty when none), which is the list step 1 reads. Commit it with the run's last commit. A run that stopped early still records what it finished, with the rest under `owed`, so the next session starts from there.

### 7. Report

One table first: pages in scope, pages rewritten, new pages, words before and after, findings by severity (fixed / open with its item id), locales done. Then the new sync point and anything owed.
