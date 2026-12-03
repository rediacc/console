#!/usr/bin/env tsx
/**
 * check:ci-pr-task-trailers -- every commit in a PR names the epic it belongs to.
 *
 * WHY. The review runs once per epic and selects that epic's commits with
 * `git log --grep='^PR-TASK: <id>'`. A commit carrying no trailer belongs to no
 * epic, so no review pass ever looks at it, and nothing says so. An unreviewed
 * change that nobody knows is unreviewed is strictly worse than a red gate.
 *
 * WHY CI AND NOT JUST THE HOOK. The local guard
 * (.claude/hooks/pre-bash/block-untagged-commit.sh) sees only the raw Bash
 * string. As of 2026-08-27 it reads more of it than it used to -- a heredoc body
 * is in the command, and a `-F <file>` is on disk -- but a piped stdin and a
 * command-substituted message remain genuinely opaque, and it allows those
 * rather than refusing a commit it cannot judge. It also never sees a commit
 * made outside the model's Bash tool. This is where the rule is actually
 * enforced, against the commits that really landed.
 *
 * IDS ARE CHECKED AGAINST THE PUBLISHED SNAPSHOT, not merely for shape. A typo'd
 * id is worse than a missing one: it looks tagged, passes a shape check, and
 * routes the commit to an epic that does not exist, so it is reviewed by nobody
 * while appearing accounted for.
 *
 * FAILS CLOSED. An unreadable commit list is not evidence that the commits are
 * tagged. check-claude-attribution.sh takes the same stance for the same reason
 * and even treats an empty list as a failed read.
 *
 * ---- gate ----
 * step: Every commit names its epic
 * emit: false
 * blocker: BLOCKER: this step has NO `if:` AT ALL -- it runs unconditionally -- so emitting it would ADD the standard guard and change WHEN the gate runs, which is a behaviour change rather than a retirement.
 *     THE ENV REASON IS DEAD AND THIS LINE USED TO STATE IT. Box A1 taught the
 *     binder `env-<KEY>:` on 2026-09-08, so "gate-bind cannot emit an env block"
 *     stopped being true -- and a BLOCKER whose reason has quietly expired is the
 *     exact shape check:ci-suppression-liveness exists to refuse. Corrected to the
 *     real obstacle rather than deleted, because retiring this one is a BEHAVIOUR
 *     change and needs its own box. check-docker-image-freshness.ts was the one of
 *     the six whose ONLY obstacle was env, and it retired the same day.
 * needs: node
 * selftest: true
 * env-PR_BASE_REF: origin/${{ github.event.pull_request.base.ref }}
 * env-PR_HEAD_REF: ${{ github.event.pull_request.head.ref || github.ref_name }}
 * why: Every commit must name the epic it belongs to, because the review selects
 *      an epic's commits by trailer. An untagged commit is reviewed by nobody.
 * ---- end gate ----
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A trailer must START a line; prose mentioning the token is not a trailer. */
export const trailerIds = (message: string): string[] => {
  const out: string[] = [];
  const re = /^[ \t]*PR-TASK:[ \t]*([0-9a-f]{6,32})[ \t]*$/gim;
  let m: RegExpExecArray | null;
  while ((m = re.exec(message)) !== null) out.push(m[1]);
  return out;
};

export const knownEpicIds = (snapshot: string): string[] => {
  const out: string[] = [];
  const re = /^`?PR-TASK:\s*([0-9a-f]{6,32})`?\s*$/gim;
  let m: RegExpExecArray | null;
  while ((m = re.exec(snapshot)) !== null) out.push(m[1]);
  return out;
};

/**
 * Epic ids as the LEDGER states them, `agent/worklist/epics.jsonl`.
 *
 * W12 P3.1b. `knownEpicIds` above reads the PUBLISHED SNAPSHOT, which is a copy
 * rendered by `worklist.py --publish`, and a copy drifts: the snapshot is a
 * tracked markdown file a session can hand-edit, and it is only as current as
 * the last `--publish`. The ledger is the source `wl_epic.record_epic` appends
 * to. Both are read below and compared in BOTH directions, because each
 * disagreement means something different and the gate should say which.
 *
 * TOLERANT OF A TORN LINE, deliberately and for the same reason
 * `wl_epic.load_epics` is: the file is appended to under a lock by several
 * sessions, and a crash mid-append must not make every epic unreadable. A line
 * that does not parse is SKIPPED. It is the ZERO case that is fatal, and that is
 * handled by the caller rather than here.
 */
export const ledgerEpicIds = (jsonl: string): string[] => {
  const out: string[] = [];
  for (const line of jsonl.split('\n')) {
    if (!line.trim()) continue;
    let rec: unknown;
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }
    if (!rec || typeof rec !== 'object') continue;
    const id = (rec as { id?: unknown }).id;
    if (typeof id !== 'string' || !/^[0-9a-f]{6,32}$/.test(id)) continue;
    if (!out.includes(id)) out.push(id);
  }
  return out;
};

/** Set difference in both directions, which is the whole acceptance criterion. */
export const bothWays = (
  ledger: string[],
  snapshot: string[]
): { ledgerOnly: string[]; snapshotOnly: string[] } => ({
  ledgerOnly: ledger.filter((i) => !snapshot.includes(i)),
  snapshotOnly: snapshot.filter((i) => !ledger.includes(i)),
});

export interface Verdict {
  sha: string;
  subject: string;
  problem: 'untagged' | 'unknown-epic';
  id?: string;
}

export const judge = (
  commits: { sha: string; message: string }[],
  known: string[],
  attributed: ReadonlySet<string> = new Set()
): Verdict[] => {
  const out: Verdict[] = [];
  for (const c of commits) {
    const subject = c.message.split('\n')[0].slice(0, 72);
    const ids = trailerIds(c.message);
    if (ids.length === 0) {
      if (attributed.has(c.sha)) continue;
      out.push({ sha: c.sha, subject, problem: 'untagged' });
      continue;
    }
    // An attribution entry repairs the whole commit, since history is never rewritten: a trailer naming no epic (a mistyped or wrong id) is covered, and so is one that mixes known and unknown ids (the known id already places the commit in its epic).
    if (attributed.has(c.sha)) continue;
    for (const id of ids) {
      if (!known.includes(id)) out.push({ sha: c.sha, subject, problem: 'unknown-epic', id });
    }
  }
  return out;
};

/**
 * THE ATTRIBUTION LEDGER, `.ci/config/commit-attributions.json`. Operator ruling 2026-09-30: a commit that reached the branch WITHOUT a trailer (pushed from a machine whose commit-msg hook was not installed) is attributed to its epic here instead of rewriting published history. It is an escape hatch, so every way it could hide a commit is refused by name rather than tolerated:
 * a STALE entry (the sha is not reachable from the tip, so a rewrite killed it), a REDUNDANT one (the commit carries a trailer after all), a duplicate, a short sha (ambiguous today, possibly wrong tomorrow), an unknown epic, and a reason under 40 characters. An entry for a reachable, untrailered commit OUTSIDE the range (already merged) is inert, not an error. A MISSING file means no
 * attributions, so the gate stays strict; a file that does not parse is an error, because an unreadable ledger is not evidence of an empty one.
 */
export const ATTRIBUTIONS_REL = '.ci/config/commit-attributions.json';
export const MIN_REASON = 40;

export interface Attribution {
  sha: string;
  epic: string;
  reason: string;
}

export const parseAttributions = (text: string): { entries: Attribution[]; errors: string[] } => {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (err) {
    return { entries: [], errors: [`does not parse: ${(err as Error).message}`] };
  }
  const list = (doc as { attributions?: unknown } | null)?.attributions;
  if (!doc || typeof doc !== 'object' || !Array.isArray(list)) {
    return { entries: [], errors: ['has no "attributions" array'] };
  }
  const entries: Attribution[] = [];
  const errors: string[] = [];
  list.forEach((e, i) => {
    const r = e as Partial<Record<keyof Attribution, unknown>> | null;
    if (
      !r ||
      typeof r !== 'object' ||
      typeof r.sha !== 'string' ||
      typeof r.epic !== 'string' ||
      typeof r.reason !== 'string'
    ) {
      errors.push(`entry ${i} is not {sha, epic, reason} with string values`);
      return;
    }
    entries.push({ sha: r.sha, epic: r.epic, reason: r.reason });
  });
  return { entries, errors };
};

export interface CommitFacts {
  reachable: boolean;
  message: string;
}

export const checkAttributions = (
  entries: Attribution[],
  known: string[],
  inRange: ReadonlySet<string>,
  lookup: (sha: string) => CommitFacts
): { attributed: Set<string>; inert: string[]; stale: string[]; problems: string[] } => {
  const attributed = new Set<string>();
  const inert: string[] = [];
  const stale: string[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    const label = e.sha.slice(0, 12) || '(empty sha)';
    if (!/^[0-9a-f]{40}$/.test(e.sha)) {
      problems.push(`${label}: not a full 40-hex sha; a short sha is ambiguous`);
      continue;
    }
    if (seen.has(e.sha)) {
      problems.push(`${label}: DUPLICATE entry`);
      continue;
    }
    seen.add(e.sha);
    if (!known.includes(e.epic)) {
      problems.push(`${label}: epic ${e.epic || '(empty)'} is not in agent/worklist/epics.jsonl`);
      continue;
    }
    if (e.reason.trim().length < MIN_REASON) {
      problems.push(`${label}: reason is under ${MIN_REASON} characters`);
      continue;
    }
    const facts = lookup(e.sha);
    if (!facts.reachable) {
      stale.push(e.sha);
      problems.push(`${label}: STALE, not a commit reachable from the tip (rewritten away?)`);
      continue;
    }
    const carried = trailerIds(facts.message);
    if (carried.length > 0 && carried.every((id) => known.includes(id))) {
      problems.push(
        `${label}: REDUNDANT, the commit carries a PR-TASK trailer naming a known epic`
      );
      continue;
    }
    if (inRange.has(e.sha)) attributed.add(e.sha);
    else inert.push(e.sha);
  }
  return { attributed, inert, stale, problems };
};

/** Real-git facts for a ledger sha: does it exist and sit in the tip's ancestry, and what is its message. */
export const gitCommitFacts =
  (cwd: string, tip: string) =>
  (sha: string): CommitFacts => {
    const ok = (args: string[]): boolean => {
      try {
        execFileSync('git', args, { cwd, stdio: 'ignore' });
        return true;
      } catch {
        return false;
      }
    };
    if (!ok(['cat-file', '-e', `${sha}^{commit}`])) return { reachable: false, message: '' };
    if (!ok(['merge-base', '--is-ancestor', sha, tip])) return { reachable: false, message: '' };
    const message = execFileSync('git', ['log', '-1', '--format=%B', sha], {
      cwd,
      encoding: 'utf8',
    });
    return { reachable: true, message };
  };

// THE RANGE OUTGROWS NODE'S DEFAULT 1 MiB BUFFER. Measured 2026-09-24 on PR #590: 950 commits whose full bodies total 1,034,459 bytes, and execFileSync died with `spawnSync git ENOBUFS` before a single trailer was read. 64 MiB is the size the other range readers here use (check-changed-selection.ts:124). The selftest drives this against a throwaway repository whose range is larger than 1 MiB.
export const readRange = (repo: string, base: string, tip: string): string =>
  execFileSync('git', ['log', `${base}..${tip}`, '--format=%H%x1f%B%x1e', '--no-merges'], {
    encoding: 'utf8',
    cwd: repo,
    maxBuffer: 64 * 1024 * 1024,
  });

// A repository whose base..tip range prints more than Node's default 1 MiB, for the ENOBUFS control.
const oversizedRange = (): { dir: string; base: string; tip: string } => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-task-trailers-'));
  const git = (...args: string[]): string =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'base');
  const base = git('rev-parse', 'HEAD');
  const body = path.join(dir, 'msg');
  fs.writeFileSync(body, `feat: big\n\n${'x'.repeat(1536 * 1024)}\n\nPR-TASK: abc123\n`);
  git('commit', '-q', '--allow-empty', '-F', body);
  return { dir, base, tip: git('rev-parse', 'HEAD') };
};

// git's own `git rev-parse --local-env-vars`: the variables that point a command at ONE repository. The selftest's scratch repositories must not inherit them, or a caller committing through a scratch GIT_INDEX_FILE hands every fixture `git commit` the CALLER's index, and the control dies on objects the fixture does not have (swept 2026-10-02, the same class as rediacc_ci.controls.git_isolated).
const GIT_REPO_ENV = [
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_CONFIG',
  'GIT_CONFIG_PARAMETERS',
  'GIT_CONFIG_COUNT',
  'GIT_OBJECT_DIRECTORY',
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_IMPLICIT_WORK_TREE',
  'GIT_GRAFT_FILE',
  'GIT_INDEX_FILE',
  'GIT_NO_REPLACE_OBJECTS',
  'GIT_REPLACE_REF_BASE',
  'GIT_PREFIX',
  'GIT_SHALLOW_FILE',
  'GIT_COMMON_DIR',
];

const selftest = (): number => {
  const saved = new Map<string, string>();
  for (const name of GIT_REPO_ENV) {
    const value = process.env[name];
    if (value !== undefined) saved.set(name, value);
    delete process.env[name];
  }
  try {
    return selftestBody();
  } finally {
    for (const [name, value] of saved) process.env[name] = value;
  }
};

const selftestBody = (): number => {
  let fail = 0;
  const check = (name: string, ok: boolean): void => {
    if (!ok) fail += 1;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  };

  check('a trailer on its own line is read', trailerIds('feat: x\n\nPR-TASK: abc123').length === 1);
  check('an indented trailer is read', trailerIds('feat: x\n\n  PR-TASK: abc123').length === 1);
  // CONTROL: the false positive that would make this gate useless in reverse.
  check(
    'prose mentioning it is NOT a trailer',
    trailerIds('feat: x, see PR-TASK docs').length === 0
  );
  check('mid-line is NOT a trailer', trailerIds('feat: x PR-TASK: abc123').length === 0);
  check('a short id is not accepted', trailerIds('PR-TASK: ab').length === 0);

  const known = ['abc123', 'def456'];
  check(
    'a tagged, known commit is clean',
    judge([{ sha: 's1', message: 'feat: x\n\nPR-TASK: abc123' }], known).length === 0
  );
  check(
    'an untagged commit is caught',
    judge([{ sha: 's1', message: 'feat: x' }], known)[0].problem === 'untagged'
  );
  // A typo'd id is the dangerous case: it LOOKS tagged.
  check(
    'a typo id is caught as unknown-epic',
    judge([{ sha: 's1', message: 'feat: x\n\nPR-TASK: aaa999' }], known)[0].problem ===
      'unknown-epic'
  );
  // Both trailers must be validated, not just the first. 'bbb111' is hex-shaped and unknown; a non-hex id would never have been read as a trailer at all, which is how the first version of this control passed vacuously.
  check(
    'several trailers all validated',
    judge([{ sha: 's1', message: 'x\n\nPR-TASK: abc123\nPR-TASK: bbb111' }], known).length === 1
  );
  check('no commits yields no verdicts', judge([], known).length === 0);

  // THE ATTRIBUTION LEDGER (operator ruling 2026-09-30). Every refusal has a control proving it fires, and the accept path has one proving an attribution is not silently ignored.
  const S1 = '1'.repeat(40);
  const S2 = '2'.repeat(40);
  const S3 = '3'.repeat(40);
  const S5 = '5'.repeat(40);
  const why = 'pushed from a machine whose commit-msg hook was not installed';
  const facts: Record<string, CommitFacts> = {
    [S1]: { reachable: true, message: 'feat: untagged' },
    [S2]: { reachable: true, message: 'feat: tagged\n\nPR-TASK: abc123' },
    [S3]: { reachable: true, message: 'feat: merged already' },
    [S5]: { reachable: true, message: 'feat: wrong id\n\nPR-TASK: fff000' },
  };
  const look = (sha: string): CommitFacts => facts[sha] ?? { reachable: false, message: '' };
  const range = new Set([S1, S2, S5]);
  const att = (entries: Attribution[]) => checkAttributions(entries, known, range, look);
  const good = att([{ sha: S1, epic: 'abc123', reason: why }]);
  check(
    'a valid entry attributes its in-range commit',
    good.problems.length === 0 && good.attributed.has(S1)
  );
  check(
    'an attributed untagged commit is not a verdict',
    judge([{ sha: S1, message: 'feat: untagged' }], known, good.attributed).length === 0
  );
  check(
    'CONTROL: without the attribution the same commit IS caught',
    judge([{ sha: S1, message: 'feat: untagged' }], known).length === 1
  );
  check(
    'an attribution for ANOTHER sha does not cover this one',
    judge([{ sha: S1, message: 'feat: untagged' }], known, new Set([S3])).length === 1
  );
  check(
    'a STALE entry (unreachable sha) is refused',
    att([{ sha: '4'.repeat(40), epic: 'abc123', reason: why }]).problems.some((p) =>
      p.includes('STALE')
    )
  );
  check(
    'a REDUNDANT entry (commit carries a trailer) is refused',
    att([{ sha: S2, epic: 'abc123', reason: why }]).problems.some((p) => p.includes('REDUNDANT'))
  );
  const wrongId = att([{ sha: S5, epic: 'abc123', reason: why }]);
  check(
    'an entry for a commit whose trailer names an unknown epic is accepted',
    wrongId.problems.length === 0 && wrongId.attributed.has(S5)
  );
  check(
    'an attributed commit with an unknown-epic trailer is not a verdict',
    judge([{ sha: S5, message: 'feat: wrong id\n\nPR-TASK: fff000' }], known, wrongId.attributed)
      .length === 0
  );
  const mixedMsg = 'feat: mixed\n\nPR-TASK: abc123\nPR-TASK: fff000';
  check(
    'a mixed known and unknown trailer is a verdict without an attribution',
    judge([{ sha: S5, message: mixedMsg }], known).length === 1
  );
  check(
    'a mixed trailer is repaired as a whole by its attribution',
    judge([{ sha: S5, message: mixedMsg }], known, wrongId.attributed).length === 0
  );
  check(
    'CONTROL: the same unknown-epic commit without an attribution IS caught',
    judge([{ sha: S5, message: 'feat: wrong id\n\nPR-TASK: fff000' }], known).length === 1
  );
  check(
    'a DUPLICATE sha is refused',
    att([
      { sha: S1, epic: 'abc123', reason: why },
      { sha: S1, epic: 'abc123', reason: why },
    ]).problems.some((p) => p.includes('DUPLICATE'))
  );
  check(
    'a short sha is refused even when it would resolve',
    att([{ sha: S1.slice(0, 9), epic: 'abc123', reason: why }]).problems.length === 1
  );
  check(
    'an unknown epic is refused',
    att([{ sha: S1, epic: 'aaa999', reason: why }]).problems.some((p) => p.includes('aaa999'))
  );
  check(
    'a reason under 40 characters is refused',
    att([{ sha: S1, epic: 'abc123', reason: 'no hook on that machine' }]).problems.length === 1
  );
  const merged = att([{ sha: S3, epic: 'abc123', reason: why }]);
  check(
    'a reachable entry OUTSIDE the range is inert, not an error',
    merged.problems.length === 0 && merged.inert[0] === S3 && merged.attributed.size === 0
  );
  check(
    'a ledger that does not parse is an error, not an empty ledger',
    parseAttributions('{"attributions": [').errors.length === 1
  );
  check(
    'a ledger with no attributions array is an error',
    parseAttributions('{"_comment": []}').errors.length === 1
  );
  check(
    'an entry missing a field is an error',
    parseAttributions('{"attributions": [{"sha": "x", "epic": "y"}]}').errors.length === 1
  );
  const realAtt = path.join(REPO, ATTRIBUTIONS_REL);
  if (fs.existsSync(realAtt)) {
    const parsed = parseAttributions(fs.readFileSync(realAtt, 'utf8'));
    check(
      `the tracked ${ATTRIBUTIONS_REL} parses to ${parsed.entries.length} entr(ies) with no error`,
      // An EMPTY ledger is a legitimate state (nothing needs attributing; the 2026-10-01 rewrite gave the seven commits their own trailers); the fixtures above prove entries are read.
      parsed.errors.length === 0
    );
  }

  // THE ENOBUFS REGRESSION, 2026-09-24. The CONTROL proves the fixture really exceeds the default buffer; without it, a fixture that shrank would let the second check pass against a reader that still had the bug.
  const big = oversizedRange();
  try {
    let defaultBufferFails = false;
    try {
      execFileSync('git', ['log', `${big.base}..${big.tip}`, '--format=%H%x1f%B%x1e'], {
        maxBuffer: 1 << 28,
        encoding: 'utf8',
        cwd: big.dir,
      });
    } catch (err) {
      defaultBufferFails = /ENOBUFS|maxBuffer/.test(String((err as Error).message));
    }
    check('CONTROL: the fixture range overflows the default 1 MiB buffer', defaultBufferFails);
    let read = '';
    try {
      read = readRange(big.dir, big.base, big.tip);
    } catch {
      read = '';
    }
    check(
      'a range larger than 1 MiB is read whole, trailer included',
      /PR-TASK: abc123/.test(read)
    );
  } finally {
    fs.rmSync(big.dir, { recursive: true, force: true });
  }

  // W12 P3.1b. THE LEDGER READER. These prove the helper; the plant that proves the FEATURE is driven through the real invocation with WORKLIST_EPICS_LEDGER and PR_HEAD_REF, and is recorded in the box. A selftest control alone would only show that a function nothing calls still works.
  const oneEpic = '{"at":"t","by":"s","id":"aaa111","title":"x","covers":[]}';
  const twoEpic = '{"at":"t","by":"s","id":"bbb222","title":"y","covers":[]}';
  check('a ledger line yields its id', ledgerEpicIds(oneEpic)[0] === 'aaa111');
  check(
    'a repeated id is counted once, because --epic add appends a second record',
    ledgerEpicIds(`${oneEpic}\n${oneEpic}`).length === 1
  );
  // A TORN LINE MUST NOT BE FATAL, and must not swallow the lines around it: the ledger is appended to under a lock by several sessions.
  check(
    'a torn line is skipped and its neighbours still read',
    ledgerEpicIds(`${oneEpic}\n{"id":"ccc\n${twoEpic}`).join(',') === 'aaa111,bbb222'
  );
  check('a record with no id is skipped', ledgerEpicIds('{"at":"t","title":"x"}').length === 0);
  // CONTROL, the anti-vacuity half: the empty case must read as ZERO rather than as anything, or the caller's refusal below could never fire.
  check(
    'CONTROL: an empty ledger yields no ids, so the refusal can fire',
    ledgerEpicIds('').length === 0
  );
  check(
    'CONTROL: a ledger of only torn lines yields no ids',
    ledgerEpicIds('not json\n{oops\n').length === 0
  );

  // BOTH DIRECTIONS, which is the box's acceptance criterion. Agreement must be SILENT: a comparison that always finds something is not a comparison.
  const agree = bothWays(['a1b2c3', 'd4e5f6'], ['d4e5f6', 'a1b2c3']);
  check(
    'CONTROL: equal sets in any order report no disagreement',
    agree.ledgerOnly.length === 0 && agree.snapshotOnly.length === 0
  );
  check(
    'a ledger-only id is reported as a stale snapshot',
    bothWays(['a1b2c3'], []).ledgerOnly.join(',') === 'a1b2c3'
  );
  check(
    'a snapshot-only id is reported as a document with no event behind it',
    bothWays([], ['a1b2c3']).snapshotOnly.join(',') === 'a1b2c3'
  );
  check(
    'both directions are reported at once, not just the first',
    (() => {
      const d = bothWays(['a1b2c3'], ['d4e5f6']);
      return d.ledgerOnly.join(',') === 'a1b2c3' && d.snapshotOnly.join(',') === 'd4e5f6';
    })()
  );

  // THE REAL LEDGER, read the way main() reads it. A helper that works on fixtures while the tracked file it is aimed at yields nothing is the vacuity this repo keeps paying for.
  const realLedger = path.join(REPO, 'agent', 'worklist', 'epics.jsonl');
  check(
    `the tracked ledger ${fs.existsSync(realLedger) ? 'parses to' : 'is ABSENT, so this reads'} ` +
      `${fs.existsSync(realLedger) ? ledgerEpicIds(fs.readFileSync(realLedger, 'utf8')).length : 0} epic(s), which must be non-zero`,
    fs.existsSync(realLedger) && ledgerEpicIds(fs.readFileSync(realLedger, 'utf8')).length > 0
  );

  // BASE-REF RESOLUTION, the CI-only failure this gate died on: PR_BASE_REF was set correctly and the ref was still absent from the checkout, so the gate reported an "ambiguous argument" about the RANGE and said nothing about the missing fetch. Both directions, against real git rather than a stub -- a stub would only prove the helper's arithmetic, and the defect was that the ref
  // genuinely was not there.
  const canResolve = (ref: string): boolean => {
    try {
      execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
        cwd: REPO,
        stdio: 'ignore',
      });
      return true;
    } catch {
      return false;
    }
  };
  check('a ref that exists resolves', canResolve('HEAD'));
  check(
    'CONTROL: a ref that cannot exist does NOT resolve, so the guard can fire',
    !canResolve('origin/zzz-no-such-ref-ever')
  );

  // THE SYNTHETIC MERGE COMMIT, and why `--no-merges` did not save us from it. On PR #579 this gate reported GitHub's `refs/pull/N/merge` commit as an untagged commit. The reflex reading is "--no-merges is missing"; it was there. `--no-merges` counts PARENTS, and in a depth-1 checkout the merge commit's parents are grafted away, so git sees a parentless root.
  //
  // Both directions against real git, in a scratch repo: a two-parent commit IS excluded, and a parentless commit whose subject reads exactly like a merge is NOT. Without the second control the fix below (name the tip explicitly) looks like belt-and-braces instead of the actual repair.
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'prtask-'));
  const g = (...args: string[]): string =>
    execFileSync('git', args, { cwd: scratch, encoding: 'utf8' }).trim();
  try {
    g('init', '-q', '-b', 'main');
    g('config', 'user.email', 'g@example.invalid');
    g('config', 'user.name', 'gate');
    const empty = execFileSync('git', ['hash-object', '-t', 'tree', '-w', '--stdin'], {
      cwd: scratch,
      encoding: 'utf8',
      input: '',
    }).trim();
    const a = g('commit-tree', empty, '-m', 'a');
    const b = g('commit-tree', empty, '-p', a, '-m', 'b');
    const realMerge = g('commit-tree', empty, '-p', a, '-p', b, '-m', 'Merge b into a');
    const graftedMerge = g('commit-tree', empty, '-m', `Merge ${b} into ${a}`);
    const listed = (tip: string): string =>
      execFileSync('git', ['log', tip, '--no-merges', '--format=%s'], {
        maxBuffer: 1 << 28,
        cwd: scratch,
        encoding: 'utf8',
      });
    check(
      'a REAL merge commit is excluded by --no-merges',
      !listed(realMerge).split('\n').includes('Merge b into a')
    );
    check(
      'CONTROL: a PARENTLESS commit that reads as a merge is NOT excluded -- the #579 defect',
      listed(graftedMerge).startsWith('Merge ')
    );
    // The merge-base precondition, which stops a too-shallow range from inventing findings instead of naming the missing depth.
    const orphan = g('commit-tree', empty, '-m', 'orphan');
    const hasBase = (x: string, y: string): boolean => {
      try {
        execFileSync('git', ['merge-base', x, y], { cwd: scratch, stdio: 'ignore' });
        return true;
      } catch {
        return false;
      }
    };
    // A BARE `git fetch origin <branch>` DOES NOT ALWAYS CREATE origin/<branch>. It updates the remote-tracking ref only when the fetched ref matches remote.origin.fetch, and actions/checkout configures a NARROW refspec on a PR. Both directions against real git, because the whole tip fix rests on this: with a narrow refspec the bare form leaves the tracking ref absent, and the
    // explicit form creates it. The scratch repo's commits were built with commit-tree, so no branch points at them yet; the fetch below needs a real refs/heads/main.
    g('branch', '-f', 'main', b);

    // gitCommitFacts against real git: the STALE oracle is ancestry of the tip, not mere existence, so a commit that exists but was rewritten off the branch must read as unreachable.
    const tagged = g('commit-tree', empty, '-p', b, '-m', 'feat: t\n\nPR-TASK: abc123');
    const onTip = gitCommitFacts(scratch, tagged);
    check('an ancestor of the tip is reachable', onTip(a).reachable);
    check(
      'CONTROL: an existing commit OFF the tip is NOT reachable (a rewrite leaves this shape)',
      !onTip(orphan).reachable
    );
    check('a sha that does not exist is NOT reachable', !onTip('f'.repeat(40)).reachable);
    check(
      'the message is read, so a trailered commit can be refused as redundant',
      trailerIds(onTip(tagged).message).length === 1
    );
    const narrow = fs.mkdtempSync(path.join(os.tmpdir(), 'prtask-clone-'));
    try {
      execFileSync('git', ['init', '-q', '-b', 'main', narrow], { stdio: 'ignore' });
      const n = (...args: string[]): void => {
        execFileSync('git', ['-C', narrow, ...args], { stdio: 'ignore' });
      };
      n('remote', 'add', 'origin', scratch);
      // The shape actions/checkout leaves behind: one refspec, not refs/heads/*.
      n('config', 'remote.origin.fetch', '+refs/heads/nothing:refs/remotes/origin/nothing');
      const tracks = (): boolean => {
        try {
          execFileSync('git', ['-C', narrow, 'rev-parse', '--verify', '--quiet', 'origin/main'], {
            stdio: 'ignore',
          });
          return true;
        } catch {
          return false;
        }
      };
      execFileSync('git', ['-C', narrow, 'fetch', '--no-tags', 'origin', 'main'], {
        stdio: 'ignore',
      });
      check('CONTROL: a BARE fetch under a narrow refspec leaves origin/main absent', !tracks());
      execFileSync(
        'git',
        ['-C', narrow, 'fetch', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'],
        { stdio: 'ignore' }
      );
      check('an EXPLICIT refspec creates it, which is what the gate now sends', tracks());
    } finally {
      fs.rmSync(narrow, { recursive: true, force: true });
    }

    check('two commits on one history share a merge base', hasBase(a, b));
    check('CONTROL: two unrelated roots do NOT, so the precondition can fire', !hasBase(b, orphan));

    // MERGE-BASE RECOVERY UNDER A GENUINELY SHALLOW FETCH. b7cc15b1 pulled the has-merge-base-or-deepen loop out of main() into `mergeBaseAfterDeepen` so this shape is a permanent control rather than the one-off manual repro (a throwaway --depth 50 clone, checked by hand) that shipped with the fix. Real git, a real shallow fetch, both directions.
    const disjoint = g('commit-tree', empty, '-m', 'disjoint root');
    g('branch', '-f', 'disjoint', disjoint);
    const shallow = fs.mkdtempSync(path.join(os.tmpdir(), 'prtask-shallow-'));
    try {
      execFileSync('git', ['init', '-q', '-b', 'work', shallow], { stdio: 'ignore' });
      const s = (...args: string[]): void => {
        execFileSync('git', ['-C', shallow, ...args], { stdio: 'ignore' });
      };
      const hasBaseIn = (x: string, y: string): boolean => {
        try {
          execFileSync('git', ['merge-base', x, y], { cwd: shallow, stdio: 'ignore' });
          return true;
        } catch {
          return false;
        }
      };
      s('remote', 'add', 'origin', scratch);
      s('fetch', '--no-tags', '--depth=1', 'origin', '+refs/heads/main:refs/remotes/origin/main');
      s('fetch', '--no-tags', 'origin', '+refs/heads/disjoint:refs/remotes/origin/disjoint');
      check(
        'CONTROL: a --depth=1 fetch truncates the merge base away, so recovery can be observed',
        !hasBaseIn('origin/main', a)
      );
      check(
        'mergeBaseAfterDeepen recovers a merge base a shallow fetch truncated away',
        mergeBaseAfterDeepen(shallow, 'origin/main', a)
      );
      check(
        'CONTROL: mergeBaseAfterDeepen reports false for genuinely unrelated history, ' +
          'even after --unshallow',
        !mergeBaseAfterDeepen(shallow, 'origin/main', 'origin/disjoint')
      );
    } finally {
      fs.rmSync(shallow, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }

  return fail === 0 ? 0 : 1;
};

// THE DEEPEN LOOP ITSELF, pulled out of main() so `--selftest` can drive it against a real shallow fetch instead of only being exercised by hand once
// (b7cc15b1 shipped with a manual repro against a throwaway --depth 50 clone;
// the repro itself did not persist). `cwd` is a parameter, not `REPO`, purely so the selftest below can point it at a scratch checkout.
const mergeBaseAfterDeepen = (cwd: string, base: string, tip: string): boolean => {
  const hasMergeBase = (): boolean => {
    try {
      execFileSync('git', ['merge-base', base, tip], { cwd, stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };
  if (hasMergeBase()) return true;
  for (const widen of [['--deepen=500'], ['--deepen=2000'], ['--unshallow']]) {
    try {
      execFileSync('git', ['fetch', '--no-tags', ...widen, 'origin'], { cwd, stdio: 'ignore' });
    } catch {
      // --unshallow refuses on a complete repository; that is not a failure here, it means the history we need is already present and the next check decides.
    }
    if (hasMergeBase()) return true;
  }
  return false;
};

const main = (): number => {
  if (process.argv.slice(2).includes('--selftest')) return selftest();

  const branch =
    process.env.PR_HEAD_REF ||
    process.env.GITHUB_HEAD_REF ||
    (() => {
      try {
        return execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
      } catch {
        return '';
      }
    })();

  if (!branch || branch === 'main') {
    console.log(`- skipped: on ${branch || 'an unknown branch'}; trailers are a PR artefact`);
    return 0;
  }

  const snapPath = path.join(REPO, 'agent', 'pr', `${branch.replace(/\//g, '-')}.md`);
  if (!fs.existsSync(snapPath)) {
    console.error(`✗ no snapshot at agent/pr/${branch.replace(/\//g, '-')}.md`);
    console.error('  Without it there is no set of valid epic ids to check trailers against.');
    console.error(`  Run: worklist.py --publish <me> ${branch}`);
    return 1;
  }
  const snapIds = knownEpicIds(fs.readFileSync(snapPath, 'utf8'));

  // W12 P3.1b. THE LEDGER IS THE ORACLE, NOT THE SNAPSHOT. Until 2026-09-09 the valid-id set was scraped from agent/pr/<branch>.md alone -- a GENERATED markdown file, tracked, hand-editable, and only as fresh as the last `worklist.py --publish`. So an id could be accepted because a document said so while no epic event had ever been recorded, and a real epic could be rejected
  // because nobody had re-published. The ledger, agent/worklist/epics.jsonl, is what `wl_epic.record_epic` appends to.
  //
  // WORKLIST_EPICS_LEDGER is the test seam, the same shape as WORKLIST_PUBLISH_ROOT in worklist.py: it lets a control point this at a file in /tmp so a plant can be driven through the REAL invocation without writing to a tracked ledger that only the worklist verbs may touch.
  const ledgerRel = 'agent/worklist/epics.jsonl';
  const ledgerPath = process.env.WORKLIST_EPICS_LEDGER || path.join(REPO, ledgerRel);
  if (!fs.existsSync(ledgerPath)) {
    console.error(`✗ no epic ledger at ${ledgerRel}.`);
    console.error('  The valid-id set comes from the ledger, not from the published');
    console.error('  snapshot, so without it this gate has nothing to judge against and');
    console.error('  its green would mean nothing.');
    console.error('  Run: worklist.py --epic <me> new <title>');
    return 1;
  }
  const ledgerIds = ledgerEpicIds(fs.readFileSync(ledgerPath, 'utf8'));
  if (ledgerIds.length === 0) {
    console.error(`✗ ${ledgerRel} declares no epic, so no trailer could ever be valid.`);
    console.error('  An empty or unparseable ledger is UNCHECKED, never clean.');
    return 1;
  }

  // ACCEPTANCE, one direction. The snapshot renders only THIS PR's epics plus the open system backlog (operator 2026-10-07, wl_epic.render), so an epic in the ledger that the snapshot omits is the design, not staleness. An epic in the snapshot that no ledger event recorded is still a hand edit or a lost entry, and still refused. Trailers are judged against the whole ledger below (`known = ledgerIds`).
  const { snapshotOnly } = bothWays(ledgerIds, snapIds);
  if (snapshotOnly.length > 0) {
    console.error(`✗ the epic ledger and agent/pr/${branch.replace(/\//g, '-')}.md disagree.`);
    console.error(`  in the snapshot but NOT in ${ledgerRel}: ${snapshotOnly.join(', ')}`);
    console.error('    -> the snapshot names an epic no event ever recorded, so it was');
    console.error('       hand-edited or its ledger entry was lost. Do not add it to the');
    console.error('       snapshot; record the epic: worklist.py --epic <me> new <title>');
    return 1;
  }

  const known = ledgerIds;

  // Local range against origin/main; in CI the PR base is authoritative.
  const base = process.env.PR_BASE_REF || 'origin/main';

  // THE BASE REF MUST EXIST, AND IN CI IT OFTEN DOES NOT. `PR_BASE_REF` was set correctly (`origin/main`) and the gate still died with `fatal: ambiguous argument 'origin/main..HEAD': unknown revision` -- because the PR checkout simply had not fetched that ref. Green on every developer machine, where origin/main is always present; red in CI for a reason that names the RANGE and not
  // the missing fetch.
  //
  // So the gate carries its own precondition rather than trusting a workflow step to have arranged it: a future edit to the checkout cannot silently take this gate down with it. One fetch, best-effort, only when the ref is genuinely absent.
  const resolves = (ref: string): boolean => {
    try {
      execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
        cwd: REPO,
        stdio: 'ignore',
      });
      return true;
    } catch {
      return false;
    }
  };
  if (!resolves(base)) {
    const remoteRef = base.startsWith('origin/') ? base.slice('origin/'.length) : base;
    try {
      // AN EXPLICIT REFSPEC, not a bare branch name. `git fetch origin main` only updates refs/remotes/origin/main when the fetched ref matches remote.origin.fetch, and actions/checkout configures a NARROW refspec (refs/pull/N/merge on a PR). A bare fetch there succeeds, writes FETCH_HEAD, leaves origin/main absent -- and this gate would then fail closed on every PR for a reason
      // that reads like a broken checkout.
      execFileSync(
        'git',
        [
          'fetch',
          '--no-tags',
          '--depth=200',
          'origin',
          `+refs/heads/${remoteRef}:refs/remotes/origin/${remoteRef}`,
        ],
        { cwd: REPO, stdio: 'ignore' }
      );
    } catch {
      // Reported below by the range read, with the base named.
    }
    if (!resolves(base)) {
      console.error(`✗ base ref ${base} does not exist here, and fetching it failed.`);
      console.error('  The commit range cannot be computed, so no trailer can be judged.');
      console.error(
        '  Failing closed: an unreadable range is not evidence the commits are tagged.'
      );
      return 1;
    }
  }

  // AND SO MUST THE TIP, which is the failure that actually landed. Measured on PR #579, run 33077…: this gate reported `1 of 1 commit(s) are not attributable`, naming `55b982fc0 Merge f05ea28fc… into d7d9fa46…`. That is GitHub's SYNTHETIC merge commit -- `refs/pull/N/merge`, the thing actions/checkout puts at HEAD on a pull_request event -- and it belongs to no epic because no
  // human wrote it.
  //
  // `--no-merges` was already on the log call and did not exclude it. It could not: the quality-code lane checks out at the default fetch-depth 1, so the merge commit's parents are GRAFTED AWAY and git sees a parentless root, not a merge. The same shallowness is why the range held one commit instead of the branch's thirty -- fetching the base made `origin/main` resolvable without
  // making HEAD's ancestry present.
  //
  // Fixing it in the workflow (fetch-depth: 0) would work and is the wrong place: it puts this gate's precondition in a shared lane where the next person tuning checkout cost silently removes it. So the gate names its own tip -- the PR's real head branch, fetched if absent -- exactly as it already does for the base.
  let tip = 'HEAD';
  const headRef = process.env.PR_HEAD_REF || process.env.GITHUB_HEAD_REF || '';
  if (headRef) {
    const remoteTip = `origin/${headRef}`;
    if (!resolves(remoteTip)) {
      try {
        execFileSync(
          'git',
          [
            'fetch',
            '--no-tags',
            '--depth=200',
            'origin',
            `+refs/heads/${headRef}:refs/remotes/origin/${headRef}`,
          ],
          { cwd: REPO, stdio: 'ignore' }
        );
      } catch {
        // Reported immediately below, with the ref named.
      }
    }
    if (!resolves(remoteTip)) {
      console.error(`✗ head ref ${remoteTip} does not exist here, and fetching it failed.`);
      console.error("  HEAD on a pull_request checkout is GitHub's synthetic merge commit,");
      console.error('  which carries no trailer, so judging it would report a defect nobody made.');
      console.error('  Failing closed rather than judging the wrong commits.');
      return 1;
    }
    tip = remoteTip;
  }

  // A SHALLOW `A..B` IS NOT AN ERROR, IT IS A WRONG ANSWER. Both refs above are fetched at depth 200, and if their merge base falls outside that window git does not complain -- it lists everything reachable from the tip, which here would report main's own untagged history as this PR's fault. Ask for the merge base explicitly so the failure is the missing depth, named, rather than
  // two hundred invented findings.
  //
  // DEEPEN RATHER THAN GUESS A BIGGER NUMBER, in `mergeBaseAfterDeepen` below. The depth above was 200 and this branch reached 227 commits, so the merge base fell outside the window and the gate failed closed -- correctly, and for a reason that will recur on any branch that outlives the constant. Raising 200 to 500 only moves the cliff. So the loop asks whether the merge base is
  // reachable, and
  // if not, deepens and asks again, ending at --unshallow -- driven by the QUESTION
  // rather than by a guess about history size. A repository that is already complete makes `--deepen` a no-op, so the common case costs one merge-base call.
  if (!mergeBaseAfterDeepen(REPO, base, tip)) {
    console.error(`✗ ${base} and ${tip} have no common ancestor in this checkout.`);
    console.error('  Deepening the shallow fetch to --unshallow did not reveal one.');
    console.error('  The range would list unrelated history, so no verdict here would be true.');
    return 1;
  }

  let raw: string;
  try {
    raw = readRange(REPO, base, tip);
  } catch (err) {
    console.error(
      `✗ could not read the commit range ${base}..${tip}: ${(err as Error).message.split('\n')[0]}`
    );
    console.error('  Failing closed: an unreadable range is not evidence the commits are tagged.');
    return 1;
  }

  const commits = raw
    .split('\x1e')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [sha, message] = r.split('\x1f');
      return { sha: (sha || '').trim(), message: message || '' };
    });

  if (commits.length === 0) {
    // An OPEN PR always has at least one commit, so an empty range under CI is a broken range, not a clean one. Reporting "skipped" there is the shape this repo calls a gate that cannot fail: it prints a success line for the exact topology defect it exists to survive.
    if (headRef) {
      console.error(`✗ ${base}..${tip} is empty, but a pull request always has commits.`);
      console.error('  Something is wrong with the range, not with the branch. Refusing to');
      console.error('  report "nothing to check" for a checkout whose history is not there.');
      return 1;
    }
    console.log(`- skipped: no commits in ${base}..${tip}`);
    return 0;
  }

  // THE ATTRIBUTION LEDGER. COMMIT_ATTRIBUTIONS_LEDGER is the test seam, the same shape as WORKLIST_EPICS_LEDGER above, so a plant can be driven through the real invocation without touching the tracked file.
  const attPath = process.env.COMMIT_ATTRIBUTIONS_LEDGER || path.join(REPO, ATTRIBUTIONS_REL);
  let attributed = new Set<string>();
  let inertCount = 0;
  if (fs.existsSync(attPath)) {
    const { entries, errors } = parseAttributions(fs.readFileSync(attPath, 'utf8'));
    if (errors.length > 0) {
      console.error(`✗ ${ATTRIBUTIONS_REL} is unreadable, so no attribution in it can be trusted:`);
      for (const e of errors) console.error(`    ${e}`);
      return 1;
    }
    const inRange = new Set(commits.map((c) => c.sha));
    let res = checkAttributions(entries, known, inRange, gitCommitFacts(REPO, tip));
    // A SHALLOW CHECKOUT CAN MAKE A MERGED ENTRY LOOK STALE: its commit sits below the fetched window. Unshallow once and re-judge before calling anything dead.
    if (res.stale.length > 0) {
      let shallow = false;
      try {
        shallow =
          execFileSync('git', ['rev-parse', '--is-shallow-repository'], {
            cwd: REPO,
            encoding: 'utf8',
          }).trim() === 'true';
      } catch {
        shallow = false;
      }
      if (shallow) {
        try {
          execFileSync('git', ['fetch', '--no-tags', '--unshallow', 'origin'], {
            cwd: REPO,
            stdio: 'ignore',
          });
        } catch {
          // The re-judge below decides; a failed unshallow leaves the STALE verdicts standing.
        }
        res = checkAttributions(entries, known, inRange, gitCommitFacts(REPO, tip));
      }
    }
    if (res.problems.length > 0) {
      console.error(`✗ ${res.problems.length} entr(ies) in ${ATTRIBUTIONS_REL} are refused:`);
      for (const p of res.problems) console.error(`    ${p}`);
      console.error('  An attribution hides a commit from the trailer check, so a dead, redundant');
      console.error('  or unverifiable one is removed rather than tolerated.');
      return 1;
    }
    attributed = res.attributed;
    inertCount = res.inert.length;
  }

  const bad = judge(commits, known, attributed);
  if (bad.length > 0) {
    console.error(
      `✗ ${bad.length} of ${commits.length} commit(s) are not attributable to an epic:`
    );
    for (const v of bad) {
      const why =
        v.problem === 'untagged'
          ? 'no PR-TASK trailer'
          : `PR-TASK: ${v.id} names no epic in the ledger`;
      console.error(`    ${v.sha.slice(0, 9)}  ${why}\n      ${v.subject}`);
    }
    console.error('');
    console.error('  The review runs per epic and selects commits by trailer, so these would be');
    console.error('  reviewed by nobody. Epics recorded in agent/worklist/epics.jsonl:');
    for (const k of known) console.error(`    ${k}`);
    console.error(`  A commit already pushed is attributed in ${ATTRIBUTIONS_REL}, not rewritten.`);
    return 1;
  }

  console.log(
    `✓ all ${commits.length} commit(s) name a known epic ` +
      `(${known.length} epic(s) in the ledger, ${snapIds.length} in the snapshot, sets equal; ` +
      `${attributed.size} attributed by ${ATTRIBUTIONS_REL}, ${inertCount} inert entr(ies) outside the range)`
  );
  return 0;
};

process.exit(main());
