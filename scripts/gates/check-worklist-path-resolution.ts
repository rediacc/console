/**
 * check:ci-worklist-path-resolution -- every hook resolves the worklist the
 * same way, through the shared resolver.
 *
 * WHY THIS EXISTS, measured 2026-09-04. `--migrate` resolved its path as
 * `worklist_for(project_root(project_start()))`. That doubled form lands on the
 * REPOSITORY root and ignores CLAUDE_PROJECT_DIR, so under the test harness the
 * verb read its items from the fixture store (which a different env var does
 * redirect) while looking for `.lastevent-*` beside the OPERATOR'S REAL
 * worklist. It found none, concluded a demonstrably live session was idle, and
 * migrated its work -- precisely the outcome the liveness refusal exists to
 * prevent. Sweeping the class found two more: `--publish` and `--epic`
 * resolved from `os.getcwd()` alone, which skips the CLAUDE_PROJECT_DIR rung
 * entirely and, in a tree with repos inside the repo (private/renet,
 * private/growth), walks into a nested one and reads ITS store. That nested-repo
 * incident is the reason project_start() exists at all.
 *
 * WHAT MADE IT INVISIBLE. Each site passed its own tests, because each test ran
 * it the one way that happened to work. Nothing compared the sites to each
 * other, so three spellings of "find the worklist" coexisted and only the
 * unlucky one was ever wrong. A per-site test cannot see that; a cross-site
 * rule can.
 *
 * THE RULE. In .claude/hooks, `worklist_for(...)` takes `project_start(...)`
 * and nothing else. Not `os.getcwd()`, not `project_root(project_start())` --
 * project_start's own ladder already ends at cwd, so the shared form is a
 * superset of both and never resolves worse.
 *
 * THE LANDING PIN (agent/plans/PLAN-two-track-merge-dev.md, box LT14). The
 * landing tree maps to the main checkout for the store, STATE.md and the
 * TMPDIR sidecars, through ONE redirect in wl_core.project_root and its
 * self-contained twin in worklist.py. A twin that loses the redirect points
 * `--path` and the append modes at a different store than the hook reads, and
 * every call site above still passes this gate's first rule. So the pin is
 * structural: project_root calls landing_main, _local_worklist_path calls
 * _local_landing_main, and both readers name the record file the landing
 * verb writes. test-landing-store.py is the behavioural half.
 *
 * THE CWD RULE (item #6954cbf2, 2026-12-05). The same incident class, one level wider: a bare `os.getcwd()` / `Path.cwd()` used as a ROOT in `.claude/hooks/stop/wl_*.py` reads whatever tree the process happened to start in, so a hook started from a lease or a subdirectory read the wrong writers, transcripts and projects directory (wl_cli `live_plans`, the task directory, `projects_dirs`; wl_git `repo_root`). A root comes from project_start(). Two spellings are admitted: the trailing `... or os.getcwd()` after a project_root(project_start()) resolution, and a site named in CWD_ALLOW with the reason cwd is genuinely the right answer there. A CWD_ALLOW entry whose site disappeared fails the gate so the list cannot rot.
 *
 * ---- gate ----
 * step: Worklist path resolution
 * needs: node
 * selftest: true
 * ---- end gate ----
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const HOOKS = path.join(ROOT, '.claude', 'hooks');
/** The second tree that resolves the worklist store: pr_freeze.py and the guards read it too. Its tests are not scanned (they build scratch roots on purpose). */
const RHOOKS = path.join(ROOT, '.claude', 'rediacc_hooks');
/** The one admitted spelling of a __file__-derived root handed to the PR freeze (see FREEZE_ADMISSION). */
const GITHOOKS_REL = '.claude/rediacc_hooks/git/githooks.py';
const FREEZE_ADMISSION_FN = 'pr_freeze_refusal';

/** The one sanctioned argument. `project_start()` and `project_start(event)`
 *  and `project_start({...})` all qualify; anything else does not. */
const OK = /worklist_for\(\s*(?:[A-Za-z_][A-Za-z0-9_]*\.)?project_start\(/;
/** Its own definition and self-contained twin are not call sites. */
const DEFINITION = /def\s+(worklist_for|_local_worklist_path)\b/;
/** Sites where the process cwd is genuinely the right answer: the file, a substring of the line, and why. */
const CWD_ALLOW: { file: string; text: string; why: string }[] = [
  {
    file: 'wl_core.py',
    text: 'return os.getcwd()',
    why: "project_start()'s own last rung, the floor of the ladder",
  },
  {
    file: 'wl_cli.py',
    text: 'event.get("cwd") or os.getcwd()',
    why: "the hook event's own cwd; getcwd only when the event carries none",
  },
  {
    file: 'wl_models.py',
    text: 'pathlib.Path.cwd().resolve()',
    why: "last ancestor walk for a file lookup, after the hook file's own ancestors",
  },
  {
    file: 'wl_store.py',
    text: 'pathlib.Path.cwd().resolve()',
    why: "last ancestor walk for a module lookup, after the hook file's own ancestors",
  },
  {
    file: 'wl_resprofile.py',
    text: 'Path(cwd or os.getcwd())',
    why: 'in_scope asks whether the given or process cwd lies inside the repo; cwd is the question',
  },
  {
    file: 'wl_reggate.py',
    text: 'else os.getcwd()',
    why: '--prove defaults its target to the directory the operator typed it in',
  },
  {
    file: 'wl_proofcheck.py',
    text: 'i, cwd = 1, os.getcwd()',
    why: 'resolves `git -C` against the directory the judged command will itself run in',
  },
  {
    file: 'wl_review.py',
    text: 'where = cwd or os.getcwd()',
    why: "review_root asks which bound tree the typed verb's cwd lies in",
  },
];
const CWD_CALL = /\bos\.getcwd\(\)|\bPath\.cwd\(\)/;
/** `X(project_start/root(...)) or os.getcwd()`: the cwd is only the floor after a real resolution, and the resolution itself does not take cwd. Matched from the resolver's opening; the tail must follow its balanced `)` (withoutCwdFallbacks). */
const CWD_FALLBACK_OPEN = /\bproject_(?:root|start)\(/g;
const CWD_FALLBACK_TAIL = /^\s*or\s*os\.getcwd\(\)/;

/** `line` with each admitted `project_root/start(...) or os.getcwd()` fallback cut out, so only the cwd calls it does not cover remain. */
function withoutCwdFallbacks(line: string): string {
  let out = line;
  for (const m of [...line.matchAll(CWD_FALLBACK_OPEN)].reverse()) {
    const open = (m.index as number) + m[0].length - 1;
    const close = closeParen(line, open);
    if (close < 0) continue;
    const tail = CWD_FALLBACK_TAIL.exec(line.slice(close + 1));
    if (tail) out = out.slice(0, m.index as number) + out.slice(close + 1 + tail[0].length);
  }
  return out;
}

/** Floor for the corpus: see the VACUOUS refusal in main(). */
const MIN_CALL_SITES = 10;

interface Finding {
  file: string;
  line: number;
  text: string;
  why: string;
}

/** A rediacc_hooks file the gate scans: non-test Python (no `tests/` directory, no test_*.py, no conftest.py). */
function isHookSource(base0: string, p: string): boolean {
  const rel = path.relative(base0, p).split(path.sep);
  const base = rel[rel.length - 1] as string;
  return (
    !rel.includes('tests') &&
    !base.startsWith('test_') &&
    base !== 'conftest.py' &&
    base.endsWith('.py')
  );
}

function rhookSources(dir: string): string[] {
  return pyFiles(dir).filter((p) => isHookSource(dir, p));
}

function pyFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.py')) out.push(p);
    }
  };
  walk(dir);
  return out.sort((a, b) => Number(a > b) - Number(a < b));
}

/**
 * A bare identifier is fine when it PROVABLY holds project_start's output:
 * either this file binds it from project_start, or it is a parameter of some
 * function here (in which case the caller is judged by this same gate, since
 * every hook file is scanned). Demanding the call be written inline would
 * report `worklist_for(start)` two lines under `start = C.project_start(...)`
 * -- a guard whose usual outcome is a false positive is one people route
 * around, which is the failure mode this repo has written down.
 */
function derivedFromFile(src: string, ident: string): boolean {
  return ident !== '__file__' && fileDerivedNames(src).has(ident);
}

/** Every name this file binds from `__file__`, transitively, plus `__file__` itself. */
function fileDerivedNames(src: string): Set<string> {
  // Transitive: `HERE = Path(__file__)...` then `ROOT = HERE.parents[2]` makes ROOT file-derived too.
  const derived = new Set<string>(['__file__']);
  const assign = /^[ \t]*([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)([^\n]*)$/gm;
  for (let grew = true; grew; ) {
    grew = false;
    for (const m of src.matchAll(assign)) {
      const name = m[1] as string;
      if (derived.has(name)) continue;
      const rhs = m[2] as string;
      if ([...derived].some((d) => new RegExp(`\\b${d}\\b`).test(rhs))) {
        derived.add(name);
        grew = true;
      }
    }
  }
  return derived;
}

function boundFromProjectStart(src: string, ident: string): boolean {
  const esc = ident.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const assigned = new RegExp(`\\b${esc}\\s*=\\s*(?:[A-Za-z_][A-Za-z0-9_]*\\.)?project_start\\(`);
  const param = new RegExp(`def\\s+[A-Za-z_][A-Za-z0-9_]*\\([^)]*\\b${esc}\\b[^)]*\\)`, 's');
  return assigned.test(src) || param.test(src);
}

/** The innermost `def` or `async def` whose body holds line `idx`, read by indentation: walking up, only a non-blank, non-comment line indented LESS than everything below it so far can open the enclosing block. "" at module level, so a line after a function's body is never attributed to it. */
function enclosingDef(lines: string[], idx: number): string {
  const indent = (l: string): number => (/^[ \t]*/.exec(l) as RegExpExecArray)[0].length;
  const at = lines[idx] as string;
  let cur = indent(at);
  for (let i = idx - 1; i >= 0 && cur > 0; i--) {
    const l = lines[i] as string;
    if (!l.trim() || l.trimStart().startsWith('#')) continue;
    const ind = indent(l);
    if (ind >= cur) continue;
    const m = /^\s*(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(l);
    if (m) return m[1] as string;
    cur = ind;
  }
  return '';
}

/** `<freeze>.check(` hands a root to pr_freeze, which opens the worklist store with it. Only the opening is matched: the arguments run to the balanced `)`, across lines (freezeCalls). */
const FREEZE_CHECK = /\b(?:pr_)?freeze\.check\(/g;

/** The index of the `)` closing the `(` at `open`, skipping quoted strings; -1 when unbalanced. */
function closeParen(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const ch = s[i] as string;
    if (ch === "'" || ch === '"') {
      const end = s.indexOf(ch, i + 1);
      if (end < 0) return -1;
      i = end;
    } else if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') {
      depth--;
      if (depth === 0) return ch === ')' ? i : -1;
    }
  }
  return -1;
}

/** The top-level comma-separated pieces of an argument list. */
function topLevelArgs(args: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of args) {
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Each `<freeze>.check(...)` call in `src` outside a comment line: its 0-based start line and its argument list, read to the balanced `)` across lines. An unbalanced call yields its arguments to the end of the source, so it is still judged. */
function freezeCalls(src: string): { line: number; args: string[] }[] {
  const lines = src.split('\n');
  const out: { line: number; args: string[] }[] = [];
  for (const m of src.matchAll(FREEZE_CHECK)) {
    const at = m.index as number;
    const line = src.slice(0, at).split('\n').length - 1;
    if ((lines[line] as string).trimStart().startsWith('#')) continue;
    const open = at + m[0].length - 1;
    const close = closeParen(src, open);
    out.push({ line, args: topLevelArgs(src.slice(open + 1, close < 0 ? src.length : close)) });
  }
  return out;
}

function scan(
  files: string[],
  relOf: (f: string) => string = (f) => path.relative(ROOT, f)
): Finding[] {
  const out: Finding[] = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf-8');
    const lines = src.split('\n');
    // SECOND RULE: a root derived from __file__ handed to the PR freeze. ADMITTED in exactly one place, by name: git hooks have no hook event to read project_start from, a lease commit is skipped before the call, and the hook file's own repo is the repo being committed to. An argument is a __file__ root when it names `__file__` or any name this file derives from it, anywhere in the argument (`str(ROOT)`, `ROOT / "x"`, an inline `Path(__file__).parents[2]`).
    const derived = fileDerivedNames(src);
    for (const call of freezeCalls(src)) {
      const bad = call.args.find((a) =>
        [...derived].some((d) => new RegExp(`(?<![.\\w])${d}\\b`).test(a))
      );
      const admitted =
        relOf(f) === GITHOOKS_REL && enclosingDef(lines, call.line) === FREEZE_ADMISSION_FN;
      if (bad && !admitted) {
        out.push({
          file: relOf(f),
          line: call.line + 1,
          text: (lines[call.line] as string).trim().slice(0, 100),
          why: `\`${bad}\` is derived from __file__ and handed to the PR freeze, which opens the worklist store with it; only ${GITHOOKS_REL} ${FREEZE_ADMISSION_FN}() is admitted (git hooks have no hook event). Take the root from project_start() instead.`,
        });
      }
    }
    lines.forEach((line, i) => {
      if (!/worklist_for\s*\(/.test(line)) return;
      if (DEFINITION.test(line)) return;
      if (line.trimStart().startsWith('#')) return; // prose about the rule
      if (OK.test(line)) return;
      const bare = /worklist_for\(\s*(?:str\(\s*)?([A-Za-z_][A-Za-z0-9_]*)\s*\)/.exec(line);
      const fileDerived = bare !== null && derivedFromFile(src, bare[1] as string);
      if (bare && !fileDerived && boundFromProjectStart(src, bare[1] as string)) return;
      const why = fileDerived
        ? `\`${bare?.[1]}\` is derived from __file__ (the hook file's own repo), not from project_start(), so a run from another checkout opens that checkout's store`
        : /os\.getcwd\(\)/.test(line)
          ? 'resolves from cwd, skipping the CLAUDE_PROJECT_DIR rung -- in a tree with nested repos this reads the WRONG store'
          : /project_root\s*\(/.test(line)
            ? 'double-resolves through project_root, which lands on the repository root and ignores CLAUDE_PROJECT_DIR'
            : 'does not pass project_start(), so it does not use the shared ladder';
      out.push({
        file: relOf(f),
        line: i + 1,
        text: line.trim().slice(0, 100),
        why,
      });
    });
  }
  return out;
}

/** Bare cwd used as a root in a stop-hook wl_*.py. `used` collects the allowlist entries that matched, for the staleness check. */
function scanCwd(
  files: string[],
  allow: { file: string; text: string; why: string }[],
  used: Set<{ file: string; text: string; why: string }>,
  relOf: (f: string) => string = (f) => path.basename(f)
): Finding[] {
  const out: Finding[] = [];
  for (const f of files) {
    const lines = fs.readFileSync(f, 'utf-8').split('\n');
    lines.forEach((line, i) => {
      if (line.trimStart().startsWith('#') || !CWD_CALL.test(line)) return;
      if (/project_(?:root|start)\(\s*os\.getcwd\(\)/.test(line)) {
        out.push({
          file: relOf(f),
          line: i + 1,
          text: line.trim().slice(0, 100),
          why: 'project_root/project_start fed os.getcwd() skips the CLAUDE_PROJECT_DIR rung; call project_start() with no cwd',
        });
        return;
      }
      if (!CWD_CALL.test(withoutCwdFallbacks(line))) return;
      const hit = allow.find((a) => a.file === path.basename(f) && line.includes(a.text));
      if (hit) {
        used.add(hit);
        return;
      }
      out.push({
        file: relOf(f),
        line: i + 1,
        text: line.trim().slice(0, 100),
        why: 'bare process cwd used as a root: a hook started from a lease or a subdirectory reads the wrong tree. Route it through C.project_start() / C.project_root(C.project_start()), or add a CWD_ALLOW entry naming why cwd is right',
      });
    });
  }
  return out;
}

/** The record file commit_policy.write_landing_record writes in the common git dir. */
const LANDING_RECORD = 'rediacc-landing.json';

/** The body of top-level `def name(` in `src`, through the line before the next top-level statement; "" when absent. */
function pyBody(src: string, name: string): string {
  const lines = src.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`def ${name}(`));
  if (start < 0) return '';
  let end = start + 1;
  while (end < lines.length && (lines[end] === '' || /^\s/.test(lines[end] as string))) end++;
  return lines.slice(start, end).join('\n');
}

/** Each missing piece of the landing mapping, named; empty when both resolvers carry it. */
function landingPins(core: string, cli: string): string[] {
  const out: string[] = [];
  if (!/\blanding_main\(/.test(pyBody(core, 'project_root'))) {
    out.push(
      'wl_core.project_root does not call landing_main: the landing tree would keep its own store'
    );
  }
  if (!pyBody(core, 'landing_main') || !core.includes(`"${LANDING_RECORD}"`)) {
    out.push(`wl_core has no landing_main reading ${LANDING_RECORD}`);
  }
  if (!/\b_local_landing_main\(/.test(pyBody(cli, '_local_worklist_path'))) {
    out.push(
      "worklist.py's _local_worklist_path does not call _local_landing_main: --path would name a different store than the hook"
    );
  }
  if (!pyBody(cli, '_local_landing_main') || !cli.includes(`"${LANDING_RECORD}"`)) {
    out.push(`worklist.py has no _local_landing_main twin reading ${LANDING_RECORD}`);
  }
  return out;
}

function selftest(): void {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'wlpr-'));
  const w = (name: string, body: string): string => {
    const p = path.join(tmp, name);
    fs.writeFileSync(p, body);
    return p;
  };

  const good = w('good.py', 'def f():\n    wl = C.worklist_for(C.project_start())\n');
  if (scan([good]).length !== 0) {
    console.error('  FAIL  CONTROL: the sanctioned form was reported');
    process.exit(1);
  }
  console.log('  PASS  CONTROL: worklist_for(project_start()) is accepted');

  const evt = w('evt.py', 'def f(event):\n    wl = C.worklist_for(C.project_start(event))\n');
  if (scan([evt]).length !== 0) {
    console.error('  FAIL  CONTROL: project_start(event) was reported');
    process.exit(1);
  }
  console.log('  PASS  CONTROL: project_start(event) is accepted too');

  // PLANT 1: the exact --migrate defect.
  const doubled = w(
    'doubled.py',
    'def f():\n    wl = C.worklist_for(C.project_root(C.project_start()))\n'
  );
  const d = scan([doubled]);
  if (d.length !== 1 || !d[0]?.why.includes('project_root')) {
    console.error(`  FAIL  the doubled form was not caught: ${JSON.stringify(d)}`);
    process.exit(1);
  }
  console.log('  PASS  the doubled project_root form is caught, and named');

  // PLANT 2: the --publish/--epic defect.
  const cwd = w('cwd.py', 'def f():\n    wl = C.worklist_for(os.getcwd())\n');
  const c = scan([cwd]);
  if (c.length !== 1 || !c[0]?.why.includes('cwd')) {
    console.error(`  FAIL  the getcwd form was not caught: ${JSON.stringify(c)}`);
    process.exit(1);
  }
  console.log('  PASS  the getcwd form is caught, and named');

  // The definition itself, and prose about the rule, must not be policed.
  const def = w(
    'def.py',
    'def worklist_for(start):\n    return start\n# use worklist_for(os.getcwd()) is WRONG, says this comment\n'
  );
  if (scan([def]).length !== 0) {
    console.error('  FAIL  CONTROL: the definition or a comment was policed');
    process.exit(1);
  }
  console.log('  PASS  CONTROL: the definition and prose about it are out of scope');

  // PLANT 5: a root derived from the hook file's own location, in a file where another function takes `root` as a parameter (the wl_schedred `_main` shape: the parameter rule used to excuse it).
  const fileRoot = w(
    'fileroot.py',
    'def other(root):\n    return root\n\n\ndef _main():\n    root = pathlib.Path(__file__).resolve().parents[3]\n    wl = C.worklist_for(root)\n'
  );
  const fr = scan([fileRoot]);
  if (fr.length !== 1 || !fr[0]?.why.includes('__file__')) {
    console.error(`  FAIL  a __file__-derived root was not caught: ${JSON.stringify(fr)}`);
    process.exit(1);
  }
  console.log('  PASS  a root derived from __file__ is caught, and named');
  // CONTROL: the same shape through project_start is accepted, and a str() wrapper around a parameter is read through.
  const viaStart = w(
    'viastart.py',
    'def other(root):\n    return root\n\n\ndef _main():\n    root = C.project_start()\n    wl = C.worklist_for(root)\n    return C.worklist_for(str(root))\n'
  );
  if (scan([viaStart]).length !== 0) {
    console.error('  FAIL  CONTROL: a project_start-bound root (also under str()) was reported');
    process.exit(1);
  }
  console.log('  PASS  CONTROL: a project_start-bound root is accepted, also under str()');

  // PLANT 6/7 + CONTROL: the rediacc_hooks scope and the githooks admission.
  const rh = path.join(tmp, '.claude', 'rediacc_hooks');
  fs.mkdirSync(path.join(rh, 'guards'), { recursive: true });
  fs.mkdirSync(path.join(rh, 'tests'), { recursive: true });
  fs.writeFileSync(path.join(rh, 'guards', 'g.py'), 'x = 1\n');
  fs.writeFileSync(path.join(rh, 'pr_freeze.py'), 'x = 1\n');
  fs.writeFileSync(path.join(rh, 'tests', 't.py'), 'x = 1\n');
  fs.writeFileSync(path.join(rh, 'test_a.py'), 'x = 1\n');
  fs.writeFileSync(path.join(rh, 'conftest.py'), 'x = 1\n');
  const picked = rhookSources(rh).map((p) => path.relative(rh, p));
  if (picked.join(',') !== ['guards/g.py', 'pr_freeze.py'].join(',')) {
    console.error(`  FAIL  rediacc_hooks scope is wrong: ${JSON.stringify(picked)}`);
    process.exit(1);
  }
  console.log(
    '  PASS  the rediacc_hooks scope takes the non-test sources and skips tests, test_*.py and conftest.py'
  );
  const planted = w(
    'planted.py',
    'HERE = pathlib.Path(__file__).resolve()\nROOT = HERE.parents[2]\n\n\ndef g():\n    return C.worklist_for(ROOT)\n'
  );
  const pl = scan([planted]);
  if (pl.length !== 1 || !pl[0]?.why.includes('__file__')) {
    console.error(
      `  FAIL  a transitively __file__-derived store lookup was not caught: ${JSON.stringify(pl)}`
    );
    process.exit(1);
  }
  console.log('  PASS  a __file__-derived store lookup (through an intermediate name) is caught');
  const githooksShape =
    'HERE = pathlib.Path(__file__).resolve().parent\nCONSOLE_ROOT = HERE.parents[2]\n\n\ndef pr_freeze_refusal(msg, repo, branch, paths):\n    ok, reason = freeze.check(repo, CONSOLE_ROOT, branch, msg, paths)\n    return ok\n';
  const gh = w('githooks.py', githooksShape);
  if (scan([gh], () => GITHOOKS_REL).length !== 0) {
    console.error('  FAIL  CONTROL: the admitted githooks shape was reported');
    process.exit(1);
  }
  console.log('  PASS  CONTROL: the githooks pr_freeze_refusal shape is admitted');
  const copy = scan([gh], () => '.claude/rediacc_hooks/guards/other.py');
  const copy2 = scan(
    [w('g2.py', githooksShape.replace('pr_freeze_refusal', 'other_fn'))],
    () => GITHOOKS_REL
  );
  if (copy.length !== 1 || copy2.length !== 1 || !copy[0]?.why.includes('PR freeze')) {
    console.error(
      `  FAIL  a copy of the admitted shape elsewhere was not caught: ${JSON.stringify([copy, copy2])}`
    );
    process.exit(1);
  }
  console.log(
    '  PASS  the same shape in another file, or another function of githooks.py, is caught'
  );
  // PLANT (f0fa7149.1): the freeze call split across lines, and one whose arguments hold a `)` (an inline Path(__file__) root, or a call before the root).
  const multi = scan(
    [
      w(
        'multi.py',
        'ROOT = pathlib.Path(__file__).resolve().parents[2]\n\n\ndef g(repo, branch):\n    return freeze.check(\n        repo,\n        ROOT,\n        branch,\n    )\n'
      ),
    ],
    () => '.claude/rediacc_hooks/guards/multi.py'
  );
  const paren = scan(
    [
      w(
        'paren.py',
        'ROOT = pathlib.Path(__file__).resolve().parents[2]\n\n\ndef g(repo):\n    return pr_freeze.check(str(repo), ROOT, b(), m)\n'
      ),
    ],
    () => '.claude/rediacc_hooks/guards/paren.py'
  );
  const inline = scan(
    [
      w(
        'inline.py',
        'def g(repo):\n    return freeze.check(repo, pathlib.Path(__file__).resolve().parents[2], b)\n'
      ),
    ],
    () => '.claude/rediacc_hooks/guards/inline.py'
  );
  if (multi.length !== 1 || multi[0]?.line !== 5 || paren.length !== 1 || inline.length !== 1) {
    console.error(
      `  FAIL  a multi-line freeze call, or one with \`)\` in its arguments, was not caught: ${JSON.stringify([multi, paren, inline])}`
    );
    process.exit(1);
  }
  console.log(
    '  PASS  a freeze call split across lines, or with `)` in its arguments, is caught at its first line'
  );
  const multiOk = scan(
    [
      w(
        'githooks.py',
        githooksShape.replace(
          'freeze.check(repo, CONSOLE_ROOT, branch, msg, paths)',
          'freeze.check(\n        repo,\n        CONSOLE_ROOT,\n        branch, msg, paths,\n    )'
        )
      ),
    ],
    () => GITHOOKS_REL
  );
  const projOk = scan(
    [
      w(
        'proj.py',
        'def g(repo):\n    return freeze.check(\n        repo, C.project_root(C.project_start()), b(), m,\n    )\n'
      ),
    ],
    () => '.claude/rediacc_hooks/guards/proj.py'
  );
  if (multiOk.length !== 0 || projOk.length !== 0) {
    console.error(
      `  FAIL  CONTROL: a multi-line admitted or project_start-rooted freeze call was reported: ${JSON.stringify([multiOk, projOk])}`
    );
    process.exit(1);
  }
  console.log(
    '  PASS  CONTROL: the admitted githooks shape split across lines, and a project_start root, stay silent'
  );
  // PLANT (f0fa7149.2): the admitted call copied past pr_freeze_refusal's body, at module level or inside a following `async def`, is not inside pr_freeze_refusal.
  const afterBody =
    githooksShape + '\n\nok2 = freeze.check(repo, CONSOLE_ROOT, branch, msg, paths)\n';
  const afterAsync =
    githooksShape +
    '\n\nasync def later(repo):\n    return freeze.check(repo, CONSOLE_ROOT, b, m, p)\n';
  const ab = scan([w('githooks.py', afterBody)], () => GITHOOKS_REL);
  const aa = scan([w('githooks.py', afterAsync)], () => GITHOOKS_REL);
  if (ab.length !== 1 || ab[0]?.line !== 10 || aa.length !== 1 || aa[0]?.line !== 11) {
    console.error(
      `  FAIL  a freeze call after pr_freeze_refusal's body was attributed to it: ${JSON.stringify([ab, aa])}`
    );
    process.exit(1);
  }
  console.log(
    '  PASS  a freeze call at module level or in a later `async def` after pr_freeze_refusal is caught'
  );
  const nested = githooksShape.replace(
    '    ok, reason =',
    '    if repo:\n        pass\n    ok, reason ='
  );
  if (scan([w('githooks.py', nested)], () => GITHOOKS_REL).length !== 0) {
    console.error(
      '  FAIL  CONTROL: the admitted call after a nested block inside pr_freeze_refusal was reported'
    );
    process.exit(1);
  }
  console.log(
    '  PASS  CONTROL: the admitted call after a nested block inside pr_freeze_refusal stays silent'
  );

  // CWD RULE plants and controls.
  const cw = (name: string, body: string): string => w(name, body);
  const none = new Set<{ file: string; text: string; why: string }>();
  const bareCwd = scanCwd(
    [cw('wl_x.py', 'def f():\n    return X.live_plans(os.getcwd(), s, fold)\n')],
    [],
    none
  );
  const pathCwd = scanCwd([cw('wl_y.py', 'def f():\n    return pathlib.Path.cwd()\n')], [], none);
  const fedCwd = scanCwd(
    [cw('wl_z.py', 'def f():\n    return C.project_root(os.getcwd()) or os.getcwd()\n')],
    [],
    none
  );
  if (bareCwd.length !== 1 || pathCwd.length !== 1 || fedCwd.length !== 1) {
    console.error(
      `  FAIL  a bare cwd root was not caught: ${JSON.stringify([bareCwd, pathCwd, fedCwd])}`
    );
    process.exit(1);
  }
  console.log(
    '  PASS  a bare os.getcwd()/Path.cwd() root, and project_root(os.getcwd()), are caught'
  );
  const okCwd = scanCwd(
    [
      cw(
        'wl_ok.py',
        'def f():\n    r = pathlib.Path(C.project_root(C.project_start()) or os.getcwd())\n    # os.getcwd() in prose\n    return r\n'
      ),
    ],
    [],
    none
  );
  if (okCwd.length !== 0) {
    console.error(
      `  FAIL  CONTROL: the project_start fallback or a comment was reported: ${JSON.stringify(okCwd)}`
    );
    process.exit(1);
  }
  console.log(
    '  PASS  CONTROL: the trailing `or os.getcwd()` after project_start() and prose are silent'
  );
  // PLANT (f514a662.1): the fallback exempts only its own `or os.getcwd()`, never another cwd call on the same line.
  const sharedLine = scanCwd(
    [
      cw(
        'wl_sl.py',
        'def f():\n    return X.live_plans(os.getcwd(), sid, C.project_root(C.project_start()) or os.getcwd())\n'
      ),
    ],
    [],
    none
  );
  const sharedPath = scanCwd(
    [
      cw(
        'wl_sp.py',
        'def f():\n    return g(C.project_root(C.project_start()) or os.getcwd(), pathlib.Path.cwd())\n'
      ),
    ],
    [],
    none
  );
  if (sharedLine.length !== 1 || sharedPath.length !== 1) {
    console.error(
      `  FAIL  a second cwd call on a fallback's line was exempted with it: ${JSON.stringify([sharedLine, sharedPath])}`
    );
    process.exit(1);
  }
  console.log(
    '  PASS  a bare cwd call sharing a line with the `or os.getcwd()` fallback is caught'
  );
  const entry = { file: 'wl_al.py', text: 'return os.getcwd()', why: 'floor' };
  const used = new Set<{ file: string; text: string; why: string }>();
  if (
    scanCwd([cw('wl_al.py', 'def f():\n    return os.getcwd()\n')], [entry], used).length !== 0 ||
    !used.has(entry)
  ) {
    console.error('  FAIL  CONTROL: an allowlisted site was reported or not recorded as used');
    process.exit(1);
  }
  console.log('  PASS  CONTROL: an allowlisted site is silent and recorded as used');
  const unused = scanCwd([cw('wl_al2.py', 'def f():\n    return 1\n')], [entry], new Set());
  if (unused.length !== 0) {
    console.error('  FAIL  CONTROL: a clean file was reported');
    process.exit(1);
  }

  const core = `LANDING_RECORD_NAME = "${LANDING_RECORD}"\n\n\ndef project_root(start):\n    tree = checkout_root(start)\n    return landing_main(tree) or tree\n\n\ndef landing_main(tree):\n    return None\n`;
  const cli = `def _local_landing_main(tree):\n    return tree / ".git" / "${LANDING_RECORD}"\n\n\ndef _local_worklist_path(start):\n    root = _local_landing_main(start) or start\n    return root\n`;
  const ok = landingPins(core, cli);
  if (ok.length !== 0) {
    console.error(`  FAIL  CONTROL: the landing mapping was reported: ${JSON.stringify(ok)}`);
    process.exit(1);
  }
  console.log('  PASS  CONTROL: a resolver pair carrying the landing redirect is accepted');
  // PLANT 3: the twin loses its redirect while the hook keeps it.
  const lost = landingPins(
    core,
    cli.replace('root = _local_landing_main(start) or start', 'root = start')
  );
  if (lost.length !== 1 || !lost[0]?.includes('_local_worklist_path')) {
    console.error(
      `  FAIL  a twin without the landing redirect was not caught: ${JSON.stringify(lost)}`
    );
    process.exit(1);
  }
  console.log('  PASS  a twin without the landing redirect is caught, and named');
  // PLANT 4: project_root loses its redirect.
  const bare = landingPins(core.replace('return landing_main(tree) or tree', 'return tree'), cli);
  if (bare.length !== 1 || !bare[0]?.includes('project_root')) {
    console.error(
      `  FAIL  a project_root without the landing redirect was not caught: ${JSON.stringify(bare)}`
    );
    process.exit(1);
  }
  console.log('  PASS  a project_root without the landing redirect is caught, and named');
  fs.rmSync(tmp, { recursive: true, force: true });
}

function main(): void {
  if (process.argv.includes('--selftest')) {
    selftest();
    console.log('check-worklist-path-resolution: selftest ok (23 controls)');
    return;
  }
  if (!fs.existsSync(HOOKS)) {
    console.error(`✗ ${path.relative(ROOT, HOOKS)} does not exist, so this gate checked NOTHING`);
    process.exit(1);
  }
  if (!fs.existsSync(RHOOKS)) {
    console.error(
      `✗ ${path.relative(ROOT, RHOOKS)} does not exist, so this gate checked NOTHING there`
    );
    process.exit(1);
  }
  const rfiles = rhookSources(RHOOKS);
  if (rfiles.length === 0) {
    console.error('✗ no non-test python files under .claude/rediacc_hooks; refusing a verdict');
    process.exit(1);
  }
  const files = [...pyFiles(HOOKS), ...rfiles];
  if (files.length === 0) {
    console.error('✗ no python files under .claude/hooks; refusing a verdict');
    process.exit(1);
  }
  // ANTI-VACUITY: if nothing resolves a worklist at all, the matcher is broken rather than the tree being clean. Zero call sites must FAIL.
  const sites = files.reduce(
    (n, f) => n + (fs.readFileSync(f, 'utf-8').match(/worklist_for\s*\(/g) ?? []).length,
    0
  );
  // A NAMED FLOOR, not merely "> 0". Zero is the obvious collapse; the quiet one
  // is a matcher that still finds three call sites after a rename silently took the other seventeen out of view. The floor is well under the real count (20 at the time of writing) so ordinary churn does not trip it, and any drop past it says VACUOUS rather than printing a tick.
  if (sites < MIN_CALL_SITES) {
    console.error(
      `✗ VACUOUS: found only ${sites} worklist_for() call site(s), below the floor of ` +
        `${MIN_CALL_SITES}. The matcher is broken, not the tree.`
    );
    process.exit(1);
  }

  const pins = landingPins(
    fs.readFileSync(path.join(HOOKS, 'stop', 'wl_core.py'), 'utf-8'),
    fs.readFileSync(path.join(HOOKS, 'stop', 'worklist.py'), 'utf-8')
  );
  if (pins.length > 0) {
    console.error(
      `✗ the landing tree's store mapping is incomplete (PLAN-two-track-merge-dev LT14):\n`
    );
    for (const why of pins) console.error(`  ${why}`);
    process.exit(1);
  }

  const stopFiles = pyFiles(path.join(HOOKS, 'stop')).filter(
    (p) => path.basename(p).startsWith('wl_') && isHookSource(path.join(HOOKS, 'stop'), p)
  );
  if (stopFiles.length < 10) {
    console.error(
      `✗ VACUOUS: only ${stopFiles.length} wl_*.py file(s) under .claude/hooks/stop for the cwd rule`
    );
    process.exit(1);
  }
  const usedCwd = new Set<{ file: string; text: string; why: string }>();
  const cwdFindings = scanCwd(stopFiles, CWD_ALLOW, usedCwd);
  const staleCwd = CWD_ALLOW.filter((a) => !usedCwd.has(a));
  if (staleCwd.length > 0) {
    console.error('✗ stale cwd allowlist entr(ies), the site no longer exists; remove them:');
    for (const a of staleCwd) console.error(`  ${a.file}: ${a.text}`);
    process.exit(1);
  }

  const findings = [...scan(files), ...cwdFindings];
  if (findings.length > 0) {
    console.error(
      `✗ ${findings.length} worklist path resolution(s) bypassing the shared ladder:\n`
    );
    for (const f of findings) {
      console.error(`  ${f.file}:${f.line}  ${f.text}`);
      console.error(`      ${f.why}`);
    }
    console.error(
      "\n  Use C.worklist_for(C.project_start()) -- project_start()'s ladder ENDS at cwd,\n" +
        '  so the shared form is a superset of every other spelling and never resolves\n' +
        '  worse. On 2026-09-04 the doubled form made --migrate read a fixture store while\n' +
        "  checking liveness against the real one, so it moved a LIVE session's work."
    );
    process.exit(1);
  }
  console.log(
    `✓ worklist path resolution: ${sites} call site(s) across ${files.length} hook file(s), ` +
      'all through project_start(); the landing redirect is pinned in both resolvers'
  );
}

main();
