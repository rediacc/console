/**
 * check:ci-worklist-event-builders -- every worklist event that RECONSTRUCTS an
 * item's state must come from the one shared builder.
 *
 * ---- gate ----
 * step: Worklist event builders
 * needs: none
 * selftest: true
 * why: a second hand-rolled snapshot builder silently reopened finished work
 * ---- end gate ----
 *
 * WHY THIS EXISTS, and it is not hypothetical. `compact()` and the store
 * importer each built their own "minimal set of events that folds back to the
 * current state". The two copies diverged in the way that mattered: both
 * re-emitted a `lease` event for any item still carrying `until`/`worker`, and
 * the fold's lease arm sets state `">"` unconditionally -- so a DONE item that
 * had once been leased came back as in-flight. Measured on this repo's own
 * store on 2026-09-04: 39 of 189 items flipped `[x]` -> `[>]`, taking the open
 * count from 5 to 44. Every compaction of the event log had been quietly
 * reopening old work.
 *
 * WHAT MADE IT INVISIBLE, which is the part worth gating. Each path produced
 * individually plausible output, and the suite checked what each operation did
 * rather than that only one path exists to do it. A gate on outputs cannot see
 * this class; a gate on the STRUCTURE can.
 *
 * THE RULE. Inside .claude/hooks/stop, an object literal whose `ev` is a
 * state-bearing kind (`lease`, `add`, `state`, `md`) may be constructed only
 * inside a function on the allowlist below. Everything else must call
 * `snapshot_events()`. The allowlist is this file's own, not the code's, which
 * is what stops the gate re-asking a question the code already answers: adding
 * a new emitter means editing THIS file and saying why.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const DIR = path.join(ROOT, '.claude', 'hooks', 'stop');

/** `ev` values that carry item STATE. A record that only reports (a brief, a
 *  request, a report) cannot resurrect an item, so it is out of scope. */
const STATEFUL = new Set(['lease', 'add', 'state', 'md']);

/**
 * The only functions permitted to construct a stateful event, keyed
 * `<repo path>::<function>`, each with the reason it is not a rebuild. A bare
 * function name is not a key: `plant_dated_lease` in any other file has
 * earned nothing (review be9c5171.1). A rebuild -- reconstructing an item's state from
 * a fold -- belongs in snapshot_events and nowhere else.
 */
const W = '.claude/hooks/stop/wl_store.py';
const QU = '.claude/hooks/stop/test-lease-quoted-until.py';
const ALLOWED: Record<string, string> = {
  [`${W}::snapshot_events`]: 'THE shared builder: the one place a fold becomes events again',
  [`${W}::load`]:
    'the markdown mirror: its `md` event describes the FILE on disk, diffed against the store, never a fold rebuild',
  [`${W}::add_item`]: 'the --add verb: a genuinely new item, with a fresh id',
  [`${W}::add_items`]:
    'add_item and the --add-many verb: genuinely new items with fresh ids, one append; no fold is rebuilt',
  [`${W}::set_state`]: 'the --tick/--defer verbs: one real state change to one named item',
  [`${W}::lease_item`]: 'the --lease verb: a real, newly created lease, not a re-emitted one',
  [`${W}::migrate_items`]:
    'the --migrate verb: its `add` is a NEW item and its `state` closes the original; both are real changes, not a reconstruction',
  [`${QU}::plant_dated_lease`]:
    'test fixture: a raw `lease` with a caller-chosen `at` and `until` (past or future) in a scratch store, so the quoted-until misfire and its renewals can be replayed; no fold is rebuilt, and lease_item would stamp now',
  ['.claude/hooks/stop/test-red-unrouted.py::_note']:
    'test fixture: a raw `lease` note shaped like the spawn-track resume event, planted in a scratch store to test routing; no fold is rebuilt',
  [`${QU}::plant_dated_add`]:
    'test fixture: a raw `add` dated four hours back in a scratch store, beside the dated leases above; no fold is rebuilt',
};

/** The ALLOWED key for a function in a file: `<repo path>::<function>`. Both
 *  halves must match, so an allowed name defined in any other file is refused. */
function allowKey(relFile: string, fn: string): string {
  return `${relFile.split(path.sep).join('/')}::${fn}`;
}

/** Floor for the corpus: see the VACUOUS refusal in main(). */
const MIN_EMISSIONS = 10;

interface Finding {
  file: string;
  line: number;
  fn: string;
  ev: string;
}

/** The enclosing `def name(` for a line, or "<module>". Python indentation makes
 *  this a backward scan for the nearest def at a lower indent. */
function enclosingFn(lines: string[], idx: number): string {
  const indentOf = (s: string): number => s.length - s.trimStart().length;
  let want = indentOf(lines[idx] ?? '');
  for (let i = idx; i >= 0; i -= 1) {
    const line = lines[i] ?? '';
    if (!line.trim()) continue;
    const ind = indentOf(line);
    if (ind < want) {
      const m = /^\s*def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(line);
      if (m) return m[1] as string;
      want = ind;
    }
  }
  return '<module>';
}

function scan(
  files: string[],
  root: string = ROOT,
  allowed: Record<string, string> = ALLOWED
): Finding[] {
  const out: Finding[] = [];
  for (const f of files) {
    const lines = fs.readFileSync(f, 'utf-8').split('\n');
    lines.forEach((line, i) => {
      // `"ev": "lease"` and `"ev":"lease"`, the two spellings this tree uses.
      const m = /["']ev["']\s*:\s*["']([a-z_]+)["']/.exec(line);
      if (!m) return;
      const ev = m[1] as string;
      if (!STATEFUL.has(ev)) return;
      const fn = enclosingFn(lines, i);
      const rel = path.relative(root, f);
      if (Object.hasOwn(allowed, allowKey(rel, fn))) return;
      out.push({ file: rel, line: i + 1, fn, ev });
    });
  }
  return out;
}

/** ALLOWED keys that name no live `def`: a bare name, a missing file, or a
 *  function the file no longer defines. */
function staleAllowances(allowed: Record<string, string>, root: string): string[] {
  return Object.keys(allowed).filter((key) => {
    const cut = key.lastIndexOf('::');
    if (cut <= 0) return true;
    const abs = path.join(root, key.slice(0, cut));
    if (!fs.existsSync(abs)) return true;
    const fn = key.slice(cut + 2);
    return !new RegExp(`^\\s*def\\s+${fn}\\s*\\(`, 'm').test(fs.readFileSync(abs, 'utf-8'));
  });
}

function selftest(): void {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'wleb-'));
  const clean = path.join(tmp, 'clean.py');
  fs.writeFileSync(
    clean,
    [
      'def snapshot_events(fold):',
      '    out = []',
      '    out.append({"ev": "lease", "id": 1})',
      '    return out',
      '',
    ].join('\n')
  );
  if (scan([clean], tmp, { 'clean.py::snapshot_events': 'selftest' }).length !== 0) {
    console.error('  FAIL  CONTROL: the shared builder itself was reported');
    process.exit(1);
  }
  console.log('  PASS  CONTROL: an emission inside the shared builder is allowed');

  // EVERY DECLARED VARIANT, not a sample. The plant is the exact defect -- a
  // second rebuild path of its own -- but running it for `lease` alone leaves
  // the rest of STATEFUL untested, and a kind added to that set later would
  // arrive with no control. The set is the test plan.
  for (const kind of STATEFUL) {
    const planted = path.join(tmp, `planted-${kind}.py`);
    fs.writeFileSync(
      planted,
      [
        'def some_other_rebuild(fold):',
        '    out = []',
        '    for r in fold.items:',
        `        out.append({"ev": "${kind}", "id": r["id"]})`,
        '    return out',
        '',
      ].join('\n')
    );
    const found = scan([planted]);
    if (found.length !== 1 || found[0]?.fn !== 'some_other_rebuild' || found[0].ev !== kind) {
      console.error(
        `  FAIL  the planted "${kind}" builder was NOT caught: ${JSON.stringify(found)}`
      );
      process.exit(1);
    }
  }
  console.log(
    `  PASS  a second hand-rolled builder is caught for all ${STATEFUL.size} stateful kind(s)`
  );

  // AN ALLOWED NAME IN A FOREIGN FILE IS STILL REFUSED. Each allowance names
  // one function in one file; the same name defined anywhere else has earned
  // nothing, so every allowed function name is planted in a file the
  // allowlist does not name and must be caught (review be9c5171.1).
  for (const key of Object.keys(ALLOWED)) {
    const fn = key.slice(key.lastIndexOf('::') + 2);
    const foreign = path.join(tmp, `foreign-${fn}.py`);
    fs.writeFileSync(
      foreign,
      [`def ${fn}(fold):`, '    return [{"ev": "lease", "id": r} for r in fold]', ''].join('\n')
    );
    const found = scan([foreign]);
    if (found.length !== 1 || found[0]?.fn !== fn) {
      console.error(
        `  FAIL  "${fn}" in a file the allowlist does not name was NOT caught: ${JSON.stringify(found)}`
      );
      process.exit(1);
    }
  }
  console.log(
    `  PASS  each of the ${Object.keys(ALLOWED).length} allowed function name(s) is refused outside its own file`
  );

  // A non-stateful event must not be policed: over-blocking teaches people to
  // route around the gate, which is how a guard dies.
  const brief = path.join(tmp, 'brief.py');
  fs.writeFileSync(
    brief,
    ['def anything(x):', '    return {"ev": "brief", "by": x}', ''].join('\n')
  );
  if (scan([brief]).length !== 0) {
    console.error('  FAIL  CONTROL: a non-stateful event was policed');
    process.exit(1);
  }
  console.log('  PASS  CONTROL: a report-only event is out of scope');

  // The stale-allowance check, both directions: the live key passes, and a
  // bare name, a missing file and a vanished function are each reported.
  const staleProbe = {
    'clean.py::snapshot_events': 'live',
    snapshot_events: 'bare name',
    'gone.py::snapshot_events': 'missing file',
    'clean.py::vanished_fn': 'missing function',
  };
  const stale = staleAllowances(staleProbe, tmp);
  if (stale.join(',') !== 'snapshot_events,gone.py::snapshot_events,clean.py::vanished_fn') {
    console.error(`  FAIL  stale-allowance check misjudged: ${JSON.stringify(stale)}`);
    process.exit(1);
  }
  console.log('  PASS  a stale or bare ALLOWED key is reported, a live one is not');
  fs.rmSync(tmp, { recursive: true, force: true });
}

function main(): void {
  if (process.argv.includes('--selftest')) {
    selftest();
    console.log('check-worklist-event-builders: selftest ok (5 controls)');
    return;
  }
  if (!fs.existsSync(DIR)) {
    console.error(`✗ ${path.relative(ROOT, DIR)} does not exist, so this gate checked NOTHING`);
    process.exit(1);
  }
  const files = fs
    .readdirSync(DIR)
    .filter((n) => n.endsWith('.py'))
    .map((n) => path.join(DIR, n));

  // ANTI-VACUITY: no inputs is a failure, not a pass. A gate that scanned an
  // empty set and said nothing is the shape this repo keeps paying for.
  if (files.length === 0) {
    console.error('✗ no python sources found under .claude/hooks/stop; refusing a verdict');
    process.exit(1);
  }
  const emissions = files.reduce((n, f) => {
    const src = fs.readFileSync(f, 'utf-8');
    return n + (src.match(/["']ev["']\s*:\s*["'][a-z_]+["']/g) ?? []).length;
  }, 0);
  // A NAMED FLOOR, not merely "> 0": the quiet collapse is a matcher that
  // still finds a handful after a rename hid the rest. The floor sits well
  // under the real count (26 at the time of writing).
  if (emissions < MIN_EMISSIONS) {
    console.error(
      `✗ VACUOUS: found only ${emissions} event emission(s), below the floor of ${MIN_EMISSIONS}. ` +
        'The matcher is broken, not the tree.'
    );
    process.exit(1);
  }

  // A STALE ALLOWANCE IS A FAILURE. An entry whose file or function is gone
  // allows nothing today and would silently allow whatever next takes the name.
  const stale = staleAllowances(ALLOWED, ROOT);
  if (stale.length > 0) {
    console.error(`✗ ${stale.length} ALLOWED entry(ies) name no live function:`);
    for (const k of stale) console.error(`  ${k}`);
    console.error(
      '\n  Each key is `<repo path>::<function>` and must name a def that exists. Delete the\n' +
        '  entry, or correct its path, in scripts/gates/check-worklist-event-builders.ts.'
    );
    process.exit(1);
  }

  const findings = scan(files);
  if (findings.length > 0) {
    console.error(`✗ ${findings.length} event emission(s) outside the shared builder:\n`);
    for (const f of findings) {
      console.error(`  ${f.file}:${f.line}  ${f.fn}() constructs an "${f.ev}" event`);
    }
    console.error(
      '\n  A function that reconstructs item state from a fold must call snapshot_events().\n' +
        '  Two copies of that shape already diverged once: both re-emitted a lease for an\n' +
        '  item carrying until/worker, and the fold reads a lease as ">", so finished work\n' +
        '  came back as in-flight (39 of 189 items, 2026-09-04).\n' +
        '  If this really is a new legitimate emitter, add `<file>::<function>` to ALLOWED in\n' +
        '  scripts/gates/check-worklist-event-builders.ts with the reason it is not a rebuild.'
    );
    process.exit(1);
  }
  console.log(
    `✓ worklist event builders: ${emissions} emission(s) across ${files.length} file(s); ` +
      `every stateful one is inside ${Object.keys(ALLOWED).length} allowed function(s)`
  );
}

main();
