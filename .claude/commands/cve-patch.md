---
description: Security-news run for hostinger. Research the named CVEs or news, find the vulnerable AND exposed containers on hostinger, patch them from official images (fork-first for risky upgrades), sweep the repo's own pins, hand every defect found to the active session in parallel, then draft an English blog post for readers with the same CVE (what changes for them, never how the product works), with SVG diagrams, and after human approval its 12 Sonnet translations. Free text after the command names the CVEs or news (for example "CVE-2026-123007 nginx2root, PHP 8.5.13").
argument-hint: "<CVE ids, product names or a news headline>"
allowed-tools: Bash(date:*), Bash(ls:*)
---

## Security patch run: $ARGUMENTS

The worked example is the 2026-11-20 run (nginx2root plus the PHP 2026-11-19 release): epic `fe958571`, commits `f778c8c0b` (repo pins), `c3bae279d` (English post and SVGs) and the translation commit after it, post `packages/www/src/content/blog/en/patching-nginx2root-and-php-fork-first.md`. This run repeats the operational method; the post follows `.claude/agents/www-blog.md`, not the worked example's shape.

- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- Session prefix (`<me>`): the first 8 characters of this session's id. Every worklist item carries it.
- Existing English posts (newest first): !`ls -t packages/www/src/content/blog/en/`
- Live peer sessions: run `ListAgents` now. The busy session draining plans or writers is the one bug reports go to.

All live steps go through `./rdc.sh --config eu-bench`. hostinger is always available, needs no maintenance window, and patching it needs no operator question. Two things never run through eu-bench: `backup schedule` and `backup strategy bind` on hostinger.

## 1. Research the news (parallel, read-only)

1. For each CVE or product in `$ARGUMENTS`, run WebSearch in `extended` mode, with all searches sent in one turn. Record for each item:
   - the affected version range;
   - the fixed versions on every branch;
   - the exact preconditions (the feature, module or config that must be on for the bug to be reachable);
   - CVSS score;
   - whether a public proof of concept exists;
   - the distro backport status (Debian, Ubuntu and Alpine trackers).
2. Articles disagree. Distrust any claim about which image is fixed until step 3 reads it from the registry. Quote sources as markdown links in the final report.

## 2. Inventory hostinger: vulnerable, then exposed

1. Run `./rdc.sh --config eu-bench machine status hostinger --containers --output json` to get every container with its repo and image.
2. Run `repo list --machine hostinger --output json` to get each repo's `network_id`. A repo shell (`term connect <repo>@hostinger`) already exports `DOCKER_HOST=unix:///var/run/rediacc/net-<id>/docker-<id>.sock`.
3. **Probe inside every running container. Never trust tags.** `term connect -c` refuses redirects, so ship scripts as `echo <base64> | base64 -d | sh`. Probe in this order:
   - the binary version (`nginx -v`, `php -r 'echo PHP_VERSION;'`, `openssl version`, and so on);
   - the PACKAGE build (`dpkg-query -W <pkg>`, `apk info -v <pkg>`, `rpm -q <pkg>`), because distros backport fixes without changing the upstream version string;
   - the OS release.
   Containers with no shell (distroless Go and C++ builds) are listed, not probed.
4. **Exposure:** follow the real network path. Public traffic enters through Traefik (`rediacc-proxy`), which ends TLS and HTTP/2 and forwards plain HTTP/1.1 on loopback IPs. Grep each affected config for the CVE's preconditions (for example `http2`, `quic`, `mirror`, `resolver`, `auth_http`, FPM versus mod_php). Classify each container:
   - **exposed:** patch today;
   - **vulnerable but unreachable:** patch this week, no rush;
   - **unaffected.**

## 3. Find the official fix (registry over articles)

1. List tags newest first from Docker Hub: `curl -s "https://hub.docker.com/v2/repositories/<ns>/<repo>/tags?page_size=100&name=<prefix>&ordering=last_updated"`.
2. Read what is inside without pulling, from the image config blob. Get a token from auth.docker.io; fetch the manifest list (amd64), then the manifest, then the config blob; read `.config.Env` (for example `PHP_VERSION`) and `.history[].created_by`.
3. For a bundled component such as GitLab omnibus nginx, read the vendor's pin file at the release tag (for example `config/software/nginx.rb` through the gitlab.com API), and check for an open bump MR.
4. Prefer dated or exact tags (`7.2.2-20261119-apache`, `35.0.3-apache`) over floating ones: `compose up -d` never pulls an image it already has.
5. A package-based fix (Debian nginx inside an app image) can only be confirmed by running the image: `docker run --rm --entrypoint dpkg-query <image> -W <pkg>`. That happens on a fork in step 4.

## 4. Roll out, one app at a time

The compose file lives in the repo mount at `<mount>/<app>/docker-compose.yml`. Some app dirs are owned by `rediacc`, so edit them with `sudo -n -u rediacc`. Each app follows the same routine:

1. **Snapshot:** `repo fork <app>@hostinger --tag pre-cve-<YYYYMMDD> --immutable`. It is crash-consistent while the app runs. For a schema-migrating upgrade, prefer a quiesced snapshot (`repo down` for a few seconds, fork, `repo up`).
2. **Back up the compose file** (`docker-compose.yml.pre-cve-<YYYYMMDD>`) and pin the exact tag.
3. **Check disk headroom** before pulling: `df -h .` against the image size. When it is short, run `repo expand <app>@hostinger --size <N>G` (online, seconds). A failed pull leaves the running app untouched, but the compose file already names the new tag, so never `repo up` before the pull succeeds.
4. **Pull.** A pull over 10 minutes can outlive the tool timeout and hang the ssh session. Run it with `run_in_background`, and confirm on the machine (`docker images`, `pgrep -f "docker pull"`) rather than waiting on the session.
5. **Deploy:** `repo up <app>@hostinger -y`, then run the app's own upgrade step. Earlier runs used:
   - Nextcloud: `occ upgrade`, run by the entrypoint; wait for `needsDbUpgrade:false`.
   - Mautic: `php ./bin/console doctrine:migrations:migrate`, run with `-w /var/www/html`.
   - Frappe: `bench --site all migrate`.
   - Read the Rediaccfile for the app's own helpers.
6. **Verify inside:** the version, the package build, migration status, and the logs since the start.
7. **Verify outside:** the public URL answers 200. Read the Traefik router rule from the container labels.

**Fork-first rehearsal**, for any upgrade that jumps more than one patch release or migrates business data:
1. `repo fork <app>@hostinger --tag cve-test`, then `repo up <app>:cve-test@hostinger --no-start`.
2. In the fork's compose file, set the new tag and park every scheduler, queue worker, mailer and cron under `profiles: ["fork-disabled"]`, so the copy of real data sends nothing to real people.
3. Pull, `repo up`, migrate, verify, and read the package build.
4. Patched and healthy: repeat on production, then `repo delete <app>:cve-test@hostinger -y`. Not patched: stop this app, delete the fork, and leave its production copy untouched; the other apps continue.

Final step: re-run the probe on every patched container and the machine-wide `machine status` check (all running, none unhealthy). Then add worklist items for:
- deleting the snapshots after 7 clean days (`NOT-BEFORE:` 7 days out);
- every vendor still without a fix (with the upstream MR or issue);
- every anomaly seen.

## 5. Sweep the repo's own pins (same class)

1. List EVERY image first, then judge each one: `git grep -hoE "^\s*image:\s*\S+" -- 'packages/json/templates/**' 'packages/cli/templates/**' 'compose/**' | sort -u`. A name-based grep that expects `name:tag` misses untagged images (`image: wordpress`, `image: phpmyadmin`), which is what happened on 2026-11-21. Then `git grep -nE 'apk add.*<pkg>|apt-get install.*<pkg>'` across Dockerfiles and fixtures for package-installed copies.
2. Bump each pin.
3. Regenerate embedded artifacts (`cd packages/cli && npx tsx scripts/embed-templates.ts`).
4. Prove a package floor on the real base image, with a control that fails, for example `docker run --rm <base> apk add '<pkg>>=<fixed>'` against an impossible `'<pkg>>=99'`.
5. Run the named gates for the touched files. `npm run ci -- --narrow` once followed the whole dirty tree and timed out; if it does, fall back to named gates and say so in the commit.
6. Commit by pathspec with `PR-TASK: <epic>`. Create the epic with `worklist.py --epic <me> new "<title>"`, then commit its ledger row FIRST (`git commit -F <msg> -- agent/worklist/epics.jsonl`, after checking `git diff` on that file shows only this session's row). `check:ci-pr-task-trailers` runs on a clean clone, so a commit that names an epic held only in the uncommitted ledger fails `ci:quick` 25 minutes later and costs the branch owner a full rerun (it happened twice on 2026-11-20).
7. If another session owns the branch and is running `ci:quick`, ask before committing: a commit landing mid-run voids its receipt.

## 6. Hand every defect to the active session, in parallel

Every workaround in steps 2-5 is a bug report. Collect them as the run goes:
- the exact command;
- the exact output;
- the code location, when grep finds it fast.

Track each with `worklist.py --add <me> "(<me>) epic:<epic> ..."`. Then send ONE numbered `SendMessage` to the active session from `ListAgents`, covering:
- context;
- each bug with evidence;
- what is already fixed here;
- which commits ride its branch.

Keep working while it fixes them. Do not wait for its reply.

In the same message, add **improvement hints** in two groups: operator friction (an extra question, a confusing output) and agent friction (a missing flag, a silent failure, output on the wrong stream, a step that needed a base64 script).

## 7. Blog post: what the reader gets, never how it works

The post is written for a reader with the same CVE on their own servers, not as a diary of this run. The rules and the template are in `.claude/agents/www-blog.md`; the parts this command depends on are repeated here.

1. **Sources.** Write only from public docs, `rdc --help`, the vendor advisories and the cited sources from step 1. Never write from source code, plans, worklist items or session logs; the tool output of this run is evidence for a number, never text to paste.
2. **Frontmatter first**, before the body: `audience`, `readerProblem`, `benefit`, and `proofSource` (repo paths backing every number; nothing under `agent/`). Then `category: case-study`, lowercase kebab tags, `featured: true` (the newest featured post becomes the lead).
3. **NEVER PUBLISH:**
   1. how a feature works below the customer's view (storage layering, fork/diff/snapshot method, kernel or filesystem calls, on-disk formats, offsets, key derivation, record sealing);
   2. internal names and identifiers (renet, socket/status paths, UIDs, network ids, subnet sizes, Worker topology, token formats, internal gates/registries);
   3. timing breakdowns that reveal the method (publish end-to-end figures only);
   4. our own production inventory (host names, app lists, versions, CPU model, anything unpatched);
   5. internal mishaps, test-suite stories, competitive self-assessment;
   6. anything on the never-claim list in `.claude/agents/www-solution-pages.md`.
4. **EVERY POST MUST:**
   1. open with the reader's problem and outcome in two sentences before any product word;
   2. put benefits before mechanism; mechanism is one plain sentence at most, with a docs link;
   3. use only documented rdc commands;
   4. give proof as measured customer outcomes with a source in the repo (state test conditions, not the method);
   5. state limits plainly;
   6. follow the prose rules (`.ci/config/prose-style-rules.json`), with no em dashes;
   7. end with one next step (a docs link or a free account; never "trial").
5. **TEMPLATE:** TL;DR (who, problem, outcome, one number); The problem; What changes (the heading never addresses the reader); What it looks like; Proof; Limits; Next step.
6. **Safety.** Use no public hostnames, internal IPs, volume GUIDs or user names. Leave out anything still unpatched AND exposed, and never name a still-unpatched app.
7. **Style, enforced by gates:**
   - no second-person or first-person-singular pronouns (R1 and R2 are errors); "we" is fine;
   - no em dash anywhere, SVGs included;
   - no phrase from `.ci/config/content-quality-patterns.conf`;
   - one paragraph per line, never hard-wrapped;
   - plain, widely known technical words (container, fork, snapshot, reverse proxy, tag, image), not rare ones;
   - `.md` unless a component is needed;
   - internal links as `/en/...`.
8. **SVG diagrams (2-4)** go in `packages/www/public/img/blog-<topic>-*.svg` and are shared by every locale through `![alt](/img/...)`.
   - Style: width 800, background `#f5f5f5`, accent `#556b2f`, darks `#1a1a1a`/`#3d3d3d`, warn `#7a5a2f`, danger `#a02828`, Arial.
   - Accessibility: `role="img"`, plus `<title>` and `<desc>` that spell out the whole diagram.
   - Forbidden: `var(--` (`check:ci-svg-theme-reach`).
   - Render check: inline the SVG markup into a Playwright `setContent` page with `--disable-gpu`, take one screenshot, and Read the PNG. A file:// image on about:blank renders blank, and a plain screenshot of an SVG URL can time out. Fix any overflowing text, and re-count every number in a diagram against the raw probe output.
9. **Gates on the English, before any translation** (an English edit later re-keys all 12 hashes):
   - `npx tsx scripts/gates/check-disclosure.ts` (no never-publish term; a word a customer must literally type goes through a reviewed exception, never the baseline)
   - `npx tsx scripts/gates/check-blog-frontmatter.ts` (the reader-contract fields, `proofSource` paths, a TL;DR, a Limits heading)
   - `npm run check:ci-content-quality`
   - `.ci/scripts/quality/check_prose_style.py check <post>`, with a you/I control file that must fire
10. **A human approves publication.** Hand the English post back for review with the gate results; commit it and the SVGs by pathspec only after approval, and only then start the translations.

## 8. Translations: 12 Sonnet writers, one file each

1. Read the locales from `packages/locales/site-locales.json` (never hand-roll the list). Blog posts are NOT in `i18n:generate-hashes` or the naturalization ledger.
2. Compute the hash, checking the method against a post that already has one:
   ```bash
   cd packages/www && node --input-type=module -e "
   import { computeSourceHash } from './scripts/validate-translation-freshness.js';
   import matter from 'gray-matter'; import fs from 'node:fs';
   const p = matter(fs.readFileSync('src/content/blog/en/<slug>.md','utf8'));
   console.log(computeSourceHash(p.data, p.content));"
   ```
   `sourceCommit` is `git log -1 --format=%H -- <en file>` after the English commit. It is not part of the hash, so translators do not wait for that commit: brief them with `sourceCommit: "SOURCE_COMMIT_PENDING"`, then stamp the real SHA into all 12 files with one `sed` once the English commit lands. This is the path to take whenever the branch owner has asked for a commit pause.
3. Spawn the 12 translators in ONE message (`model: sonnet`, `run_in_background: true`), each owning only `packages/www/src/content/blog/<lang>/<slug>.md`. Brief each one with:
   - read an existing post in its locale for tone and variant;
   - copy the frontmatter, translating title, description, `audience`, `readerProblem` and `benefit`; keep the English tags and `proofSource`; add `language`, `sourceHash` and `sourceCommit`;
   - naturalized, not literal, using the loanwords developers in that language actually use;
   - no em dash, U+2014 (also not doubled, as Chinese often writes it; Russian rephrases its тире);
   - code fences byte-for-byte; product names, CVE ids and versions verbatim;
   - translate image alt text but keep the path;
   - same table shape;
   - internal links become `/<lang>/...`;
   - one paragraph per line, with no fewer lines than English;
   - no other file and no state-changing git command;
   - report with a gray-matter parse check and an em-dash count.
   The 2026-11-20 briefs are the template.
4. Spot-check every file in this session; do not trust the reports:
   - frontmatter fields and hash;
   - zero em dashes;
   - code fences identical to English;
   - image paths intact;
   - the localized link;
   - line count of at least 40% of the English body.
5. Gates:
   - `npm run check:ci-i18n-www-content`
   - `cd packages/www && node scripts/validate-translation-freshness.js --strict-all`
   - `npm run check:ci-content-quality`
   - `npm run check:ci-prose-style`
   - `npm run check:ci-svg-theme-reach`
   - `npm run check:ci-external-links`
6. Regenerate the search index (`cd packages/www && node scripts/generate-search-index.js --write-public`), then `npm run check:ci-search-index`.
7. Commit the 12 translations plus `public/search-index*.json` by pathspec, with every gate's exit code in the body.

## 9. Report

End with:
- a table of each app: before, after, public check;
- what was left unpatched, and why;
- the bugs handed off, with their worklist ids;
- the post's audience, reader problem and benefit, and the gate results it was handed back with;
- gates run, and gates skipped;
- commits made (not pushed unless the hooks call for it).
