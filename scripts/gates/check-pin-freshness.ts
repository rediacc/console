#!/usr/bin/env tsx
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
/**
 * check:ci-pin-freshness -- every registry leaf that has an upstream source and no
 * freshness gate of its own is compared with that upstream, and a stale one is red
 * (agent/plans/PLAN-pins-command.md Design 5, box T10).
 *
 * WHY. Before this gate the toolchain pins (Go, npm, ruff, mypy, uv, shfmt, shellcheck,
 * actionlint, nfpm, wrangler, the Python test tools) and the devcontainer ARGs outside
 * the old devcontainer freshness gate's list (staticcheck, goimports, codex, gemini-cli, bottom,
 * agent-browser, openvscode-server) had agreement gates and nothing else: every copy of a
 * pin could agree with every other copy for a year while upstream moved on. The last Go
 * patch move surfaced only through govulncheck reds, and its sha256 lines were copied by hand.
 * The registry already knows each of these pins, its sites and its source, and the pins
 * drivers already know how to read the source; this gate asks them.
 *
 * WHICH LEAVES. A leaf of .ci/config/pins.json whose `source` is not `none` and whose
 * `gates` name none of FAMILY_GATES below. Those gates compare their own pins with upstream
 * (or, for breakpoint, own the vendored copy the pins live in), so judging their leaves here
 * too would be two verdicts for one pin. The devcontainer and real-provider leaves had such
 * gates until PLAN-tooling-code-reduction.md CR4c retired both into this one; their drivers'
 * own rules (the devcontainer go.mod judgement, the real-provider "no hold list") ride the
 * drivers. A leaf with `source: none` carries a BLOCKER reason
 * in the registry, and check:ci-pin-registry validates it; it is counted here, by name.
 *
 * THE VERDICT, per leaf, is `npm run pins -- status <id>`'s (scripts/lib/pins/status.ts viewOf,
 * the code the CLI calls, run in this process):
 *   bumpable      STALE, red. A release past the release-age window is waiting, and the
 *                 failure line is `npm run pins -- bump <id>` (scripts/lib/pins/remedy.ts).
 *   not-compared  red. The upstream did not answer, answered unusably, or no driver serves
 *                 the leaf. Unknown is unchecked, never fine (operator answer: fail closed).
 *                 Two classes, told apart by the error the driver threw (`NotCompared.unreachable`,
 *                 scripts/lib/upstream.ts), never by its words. An OUTAGE (no response, a timeout,
 *                 408, 429, a 5xx, a rate limit) is asked MAX_ATTEMPTS times with backoff first, and
 *                 an exhausted retry prints the UPSTREAM REACHABILITY FAILURE verdict
 *                 (`unreachableLines`) that ci_diagnose.py reads as an outage. Anything else (a
 *                 404, an unusable answer, no driver) is a definite answer about the pin's source,
 *                 printed as one, never as an outage: re-running does not fix a moved repository.
 *
 * FINDING KEYS. Every red finding prints one `::finding::pin-freshness:<class>:<pin id>` line
 * (classes outage, not-compared, stale, major, hold, lines, setup). The runner's RED line and
 * the ci:quick event log name a red by its first finding key, else by the first stderr line that
 * looks like an error (scripts/ci-runner/report.ts firstError). Before the keys that line was the
 * retry note `? OpenTofu: attempt 1 of 3 failed (HTTP 502)` of a request that went on to
 * succeed, so 8 preflight stops whose reds were stale pins were read as HTTP 502s
 * (PLAN-local-load-github-feed.md LG10; the 2026-12-06 run's red was 6 stale pins after a 502
 * that the third attempt cleared).
 *   deferred      reported. The newest release is inside the window, or the driver's own
 *                 rule holds it; `pins when <id>`
 *                 names the instant.
 *   major-only    reported, with its `--major --reason` line, unless the major is past its
 *                 grace (below).
 *   held          reported, with the hold file and its reason.
 *   current       counted.
 * Every non-current line is printed on every run, green or red.
 *
 * NEWER MAJORS (operator ruling 2026-10-14T20:56Z, "Red after a grace period (40 days)").
 * Whatever the state, every version line above a judged pin is aged from the first release on
 * that line (status.ts newerMajors, dated by the driver: a docker line by the instant its tags
 * prove it had begun by, see scripts/lib/pins/drivers/docker.ts). A LINE is the first `depth`
 * parts of a version (scripts/lib/pins/lines.ts): the `lines` table of .ci/config/pins.json
 * names the depth per source (python 2, so 3.9 sits below the 3.10 line; node 1), a 0.x version
 * reads at least depth 2, and a source with no row reads 1 (plan #ef324e18; keyed by the first
 * number alone, python 3.9 below 3.15 never aged). A move inside the pinned line is no line: a
 * `major only` leaf whose candidates all sit on its own line says `same line X, never aged`, and
 * the summary counts those leaves. Under the grace in
 * .ci/config/pin-major-grace.json the line is printed with the instant it turns red, and
 * passes. At or past the grace it is RED, and so is a line whose first release cannot be
 * dated (fail closed), until the pin is bumped (`bump <id> --major --reason "<why>"`) or held
 * through `npm run pins -- hold <id> --reason "<why>" --expires YYYY-MM-DD`. Only a DATED,
 * unexpired hold excuses an aged major; it is printed, naming the hold, on every run. An
 * undated hold would excuse the major forever, so it does not.
 *
 * HOLD LIVENESS. Each hold file a judged leaf reads is checked here: a line whose key no leaf
 * of that file answers to holds nothing and is red, and so is a key two leaves answer to.
 *
 * A PINS TRANSACTION'S RUN (worklist #2144097d). `npm run pins -- bump|hold|unhold` runs this gate inside its transaction with
 * PINS_TXN_SCOPE set to the pins it moves or holds (scripts/lib/pins/txn.ts SCOPE_ENV). Every leaf is still compared, and
 * every finding still printed, but only a finding about a pin in the scope is red; any other finding is printed as
 * `outside this transaction:` and appended to the file PINS_TXN_OUTSIDE names, so a red the transaction did not make and does
 * not touch never refuses it, and is never silent. Without the scope two pins that aged together deadlocked: the hold of
 * one was refused on the other's red, and the bump of the other on the first's. A scope naming a pin the registry does not
 * hold is red (a typo would otherwise judge nothing). CI never sets the variable, so its run judges every pin.
 *
 * Red at once, on every cadence (operator answer): the step runs unwrapped, and the
 * no-external-quality label on a pull request is its one hold, named by the job's announcer.
 *
 * ---- gate ----
 * step: Pin upstream freshness
 * needs: node
 * lane: quality-code
 * when: inputs.external_quality != 'skip'
 * env-GITHUB_TOKEN: ${{ github.token }}
 * selftest: true
 * why: a toolchain or devcontainer pin with only agreement gates can be stale for a year
 *      with every copy agreeing; this asks the pin's own source through the pins drivers
 * slow: true
 * ---- end gate ----
 *
 * Usage:
 *   npx tsx scripts/gates/check-pin-freshness.ts             # the check, network
 *   npx tsx scripts/gates/check-pin-freshness.ts --selftest  # fixture controls and mutants, offline
 */
import { WK_GH_API_BASE } from '../../packages/shared/src/config/well-known.generated.js';
import { emitFinding } from '../ci-runner/findings.js';
import { parseBlockeredList, verifyAllBlockers } from '../lib/blocker-validator.js';
import { type ControlCase, summarizeControls } from '../lib/controls.js';
import { createHubReader, hubReader } from '../lib/docker-hub.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { driverFor, type PinDriver, registerDrivers } from '../lib/pins/driver.js';
import { createDevcontainerDriver } from '../lib/pins/drivers/devcontainer.js';
import { hubDeps } from '../lib/pins/drivers/docker.js';
import { realProviderDriver } from '../lib/pins/drivers/realprovider.js';
import { realDeps } from '../lib/pins/drivers/shared.js';
import { realDrivers } from '../lib/pins/drivers/table.js';
import { stubUpstream } from '../lib/pins/drivers/toolchain-fixture.js';
import {
  gh,
  githubReleases,
  msys2Versions,
  type Upstream,
} from '../lib/pins/drivers/toolchain-upstream.js';
import { FAMILY_GATES } from '../lib/pins/family-gates.js';
import { computerLedger, fileLedger, INDEX_LAG_MS, indexedAtMs } from '../lib/pins/first-seen.js';
import { goModUrl } from '../lib/pins/go-directive.js';
import { lineSubject } from '../lib/pins/lines.js';
import {
  lineRowProblems,
  loadRegistry,
  type PinEntry,
  type PinRegistry,
} from '../lib/pins/registry.js';
import { bumpRemedy } from '../lib/pins/remedy.js';
import { iso } from '../lib/pins/soak.js';
import {
  contextOf,
  getMajorGraceMs,
  type Hold,
  type LineDatedRelease,
  MAJOR_GRACE_CONFIG,
  type NewerMajor,
  type StatusWorld,
  viewOf,
} from '../lib/pins/status.js';
import { readTemplateFiles, scanTemplates } from '../lib/pins/templates.js';
import { OUTSIDE_ENV, SCOPE_ENV } from '../lib/pins/txn.js';
import { policyPath } from '../lib/policy-paths.js';
import { getMinReleaseAgeMs, isWithinFreshnessWindow } from '../lib/release-age.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import {
  askUpstream,
  clearsByItself,
  fixtureGithub,
  githubAsker,
  MAX_ATTEMPTS,
  NotCompared,
  readUpstreamFixture,
  type UpstreamFixture,
  unreachableLines,
} from '../lib/upstream.js';

interface Selection {
  judged: PinEntry[];
  /** A leaf left to its own freshness gate, with the gate. */
  byFamily: Array<{ id: string; gate: string }>;
  /** A leaf whose registry source is `none` (its BLOCKER reason is check:ci-pin-registry's to validate). */
  noSource: string[];
}

/** Which leaves this gate judges. Pure. */
function selectLeaves(reg: PinRegistry): Selection {
  const out: Selection = { judged: [], byFamily: [], noSource: [] };
  for (const e of reg.entries) {
    if (e.kind !== 'leaf') continue;
    const family = e.gates.find((g) => g in FAMILY_GATES);
    if (family) out.byFamily.push({ id: e.id, gate: family });
    else if (e.source.type === 'none') out.noSource.push(e.id);
    else out.judged.push(e);
  }
  return out;
}

/** One leaf's answer from `pins status <id> --json` (the fields this gate reads). */
interface LeafView {
  id: string;
  state: 'current' | 'bumpable' | 'deferred' | 'held' | 'major-only' | 'not-compared';
  current: string | null;
  detail: string;
  /** The release the window is holding back, with the instant it clears (null when the driver's own rule holds it). */
  deferred?: { clearsAt: number | null } | null;
  /** The version lines above the pin (status.ts newerMajors). */
  majors?: NewerMajor[];
  /** The line of the pinned version (status.ts currentLineOf). */
  currentLine?: string | null;
  hold?: Hold | null;
  /** Set on a not-compared leaf whose driver threw a NotCompared of the unreachable class: an outage, not a definite answer. */
  outage?: NotCompared;
}

/**
 * The selftest's mutants, each disabling one property; the selftest proves the case that
 * relies on it goes red:
 *   no-compare          every leaf reads as current (the comparison is off)
 *   unknown-is-fine     a leaf that was not compared passes
 *   outage-unnamed      an unreachable upstream prints as a definite answer, without the outage verdict
 *   empty-passes        a run that judged no leaf passes
 *   majors-never-red    the grace rule is off: an aged or undatable major only prints
 *   no-major-age        the age is not read: every newer major is red at once
 *   undatable-is-young  a major whose first release has no date passes
 *   ignore-holds        a dated hold does not excuse an aged major
 *   undated-hold-excuses an undated hold excuses an aged major
 *   expired-excuses     an expired dated hold still excuses an aged major
 *   no-hold-liveness    a hold line no leaf answers to passes
 *   first-number-only   a version line is its first number alone, so python 3.9 below 3.10 is one line
 *   zero-is-major       a 0.x version's line is its 0, so otel 0.111 below 0.166 is one line
 *                       (both are scripts/lib/pins/lines.ts LINE_MUTANTS, passed through StatusWorld)
 *   no-line-rows        a dockerhub leaf with no `lines` row passes, judged at depth 1
 *   scope-ignored       a transaction's scope is ignored: a red about a pin outside it is red
 *   scope-hides-all     a scoped run is never red, even on a finding about a pin inside the scope
 *   scope-silent        a red outside the scope is dropped instead of printed
 *   no-blocker-check    a hold line whose BLOCKER reason is missing or low-effort passes
 */
const MUTANTS = [
  'no-compare',
  'unknown-is-fine',
  'outage-unnamed',
  'empty-passes',
  'majors-never-red',
  'no-major-age',
  'undatable-is-young',
  'ignore-holds',
  'undated-hold-excuses',
  'expired-excuses',
  'no-hold-liveness',
  'first-number-only',
  'zero-is-major',
  'no-line-rows',
  'scope-ignored',
  'scope-hides-all',
  'scope-silent',
  'no-blocker-check',
] as const;
type Mutant = (typeof MUTANTS)[number];

interface Report {
  rc: number;
  out: string[];
  err: string[];
  /** One `pin-freshness:<class>:<pin id>` per red finding, printed as `::finding::` lines (FINDING KEYS above); empty on a green. */
  keys: string[];
  /** Under a transaction's scope, the findings about pins outside it: printed, never red. */
  outside?: string[];
}

const DAY_MS = 86_400_000;

/** How one major line above a pin stands against the grace. */
interface MajorAge {
  line: NewerMajor;
  kind: 'aged' | 'undatable' | 'young';
  /** Whole days since the line's first dated release; null when it has none. */
  days: number | null;
}

/** Each newer major line of a view against the grace. Pure. */
function majorAges(v: LeafView, nowMs: number, graceMs: number, mutant?: Mutant): MajorAge[] {
  return (v.majors ?? []).map((line) => {
    const days = line.firstMs === null ? null : Math.floor((nowMs - line.firstMs) / DAY_MS);
    if (mutant === 'no-major-age') return { line, kind: 'aged' as const, days };
    if (line.firstMs !== null && nowMs - line.firstMs >= graceMs)
      return { line, kind: 'aged' as const, days };
    if ((line.firstMs === null || line.partial) && mutant !== 'undatable-is-young')
      return { line, kind: 'undatable' as const, days };
    return { line, kind: 'young' as const, days };
  });
}

const describeLine = (a: MajorAge): string => {
  const what = `${a.line.newest} (line ${a.line.line})`;
  if (a.line.firstMs === null) return `${what}: no release on the line carries a date`;
  const first = `first released ${iso(a.line.firstMs)}, ${a.days} day(s) ago`;
  return a.line.partial
    ? `${what}: ${first}, and a release on it carries no date`
    : `${what}: ${first}`;
};

/** One hold-file problem, with the pins it concerns (none for a line no leaf answers to), so a transaction's scope can place it. */
interface HoldProblem {
  text: string;
  ids: string[];
  /** The finding key's subject when `ids` is empty and the text carries no `holds <key>,` to read it from. */
  subject?: string;
}

/** The hold-file problems of the judged leaves, given each claimant's hold key. Pure. */
function holdFindings(
  files: Map<string, string | null>,
  claimants: Map<string, Array<{ id: string; key: string | null }>>
): HoldProblem[] {
  const out: HoldProblem[] = [];
  for (const [file, text] of files) {
    const owners = claimants.get(file) ?? [];
    const byKey = new Map<string, string[]>();
    for (const o of owners) {
      if (o.key === null) {
        out.push({
          text: `${file}: ${o.id} names it as its hold file, but its driver gives no hold key`,
          ids: [o.id],
        });
        continue;
      }
      byKey.set(o.key, [...(byKey.get(o.key) ?? []), o.id]);
    }
    for (const [key, ids] of byKey)
      if (ids.length > 1)
        out.push({
          text: `${file}: key ${key} is answered by ${ids.join(' and ')}`,
          ids,
        });
    if (text === null) continue;
    for (const [i, line] of text.split('\n').entries()) {
      const t = line.trim();
      if (t === '' || t.startsWith('#')) continue;
      const key = t.split(/\s+/)[0];
      if (!byKey.has(key))
        out.push({
          text: `${file}:${i + 1}: holds ${key}, which no leaf naming this hold file answers to; delete the line`,
          ids: [],
        });
    }
  }
  return out;
}

/** The clock, the grace on newer majors, the hold-file findings and the missing `lines` rows a verdict is given. */
interface Judging {
  nowMs: number;
  graceMs: number;
  holdProblems: HoldProblem[];
  /** registry.ts lineRowProblems().missing: a dockerhub leaf whose line depth nobody named. */
  missingLines?: string[];
  /** A pins transaction's scope (PINS_TXN_SCOPE): only a finding about one of these pins is red; null judges every pin. */
  scope?: ReadonlySet<string> | null;
}

/** Every character outside the finding-key alphabet (scripts/ci-runner/findings.ts KEY_RE). */
const KEY_UNSAFE = /[^A-Za-z0-9._:/@#-]+/g;

/** The finding key of one red: `pin-freshness:<class>:<subject>`, the subject cut to the key alphabet. Never a version, a count or a date, so the same finding keeps its key from run to run. Pure. */
export function findingKey(cls: string, subject: string): string {
  return `pin-freshness:${cls}:${subject.replace(KEY_UNSAFE, '-')}`.slice(0, 200);
}

/** The verdict over every judged leaf's view. Pure. */
function verdict(sel: Selection, views: LeafView[], majors: Judging, mutant?: Mutant): Report {
  const out: string[] = [];
  const err: string[] = [];
  const seen =
    mutant === 'no-compare' ? views.map((v) => ({ ...v, state: 'current' as const })) : views;
  const of = (s: LeafView['state']) => seen.filter((v) => v.state === s);
  // A transaction's scope: a finding about a pin outside it is printed below as outside, never red.
  const scope = mutant === 'scope-ignored' ? null : (majors.scope ?? null);
  const inScope = (id: string): boolean => scope === null || scope.has(id);
  const outside: string[] = [];
  const stale = of('bumpable').filter((v) => inScope(v.id));
  const blind = mutant === 'unknown-is-fine' ? [] : of('not-compared').filter((v) => inScope(v.id));
  for (const v of of('bumpable').filter((x) => !inScope(x.id)))
    outside.push(`${v.id}: behind a release past the release-age window: ${v.detail}`);
  if (mutant !== 'unknown-is-fine')
    for (const v of of('not-compared').filter((x) => !inScope(x.id)))
      outside.push(`${v.id}: NOT compared with upstream: ${v.detail}`);

  out.push(
    `Pin freshness: ${sel.judged.length} registry leaf(s) with a source and no freshness gate of their own`
  );
  out.push(
    `  left to their own gate: ${sel.byFamily.length} (${[...new Set(sel.byFamily.map((f) => f.gate))].join(', ') || 'none'})`
  );
  out.push(`  no upstream source (BLOCKER in the registry): ${sel.noSource.join(', ') || 'none'}`);
  for (const v of of('deferred')) {
    const at = v.deferred?.clearsAt;
    const clears =
      typeof at === 'number' && !Number.isNaN(new Date(at).getTime())
        ? `, clears the window at ${new Date(at).toISOString()}`
        : '';
    out.push(`  deferred    ${v.id}: ${v.detail}${clears} (npm run pins -- when ${v.id})`);
  }
  for (const v of of('held')) out.push(`  held        ${v.id}: ${v.detail}`);
  for (const v of of('major-only')) {
    const above = v.majors?.[0];
    const tail = above
      ? `; the newest line above is ${above.line}`
      : `; same line ${v.currentLine ?? '?'}, never aged`;
    out.push(`  major only  ${v.id}: ${v.detail}${tail}`);
    out.push(bumpRemedy(v.id, { major: true }));
  }

  // The grace on newer majors: aged or undatable is red unless a dated, unexpired hold excuses it.
  const graceDays = Math.round(majors.graceMs / DAY_MS);
  const overdue: Array<{ v: LeafView; ages: MajorAge[] }> = [];
  for (const v of seen) {
    const ages = majorAges(v, majors.nowMs, majors.graceMs, mutant);
    for (const a of ages.filter((x) => x.kind === 'young'))
      out.push(
        `  new major   ${v.id}: ${describeLine(a)}; red from ${iso((a.line.firstMs as number) + majors.graceMs)} (grace ${graceDays} days)`
      );
    const due = ages.filter((a) => a.kind !== 'young');
    if (due.length === 0) continue;
    const h = v.hold;
    const expiredPasses = mutant === 'expired-excuses';
    const live = (v.state === 'held' || expiredPasses) && h && (!h.expired || expiredPasses);
    if (
      live &&
      mutant !== 'ignore-holds' &&
      (h.expires !== null || mutant === 'undated-hold-excuses')
    ) {
      for (const a of due)
        out.push(
          `  held major  ${v.id}: ${describeLine(a)}; excused by the hold in ${h.file} until ${h.expires ?? '(no date)'}: ${h.reason}`
        );
      continue;
    }
    if (inScope(v.id)) overdue.push({ v, ages: due });
    else
      for (const a of due)
        outside.push(
          `${v.id}: ${a.kind === 'aged' ? 'aged' : 'undatable'} newer line, ${describeLine(a)}`
        );
  }

  if (sel.judged.length === 0 && mutant !== 'empty-passes') {
    err.push(
      '✗ no registry leaf was selected: the gate is not seeing .ci/config/pins.json, so its green would mean nothing'
    );
    return { rc: 1, out, err, keys: [findingKey('setup', 'no-leaf-selected')] };
  }
  const keys: string[] = [];
  // An exhausted retry against an upstream that never answered is an OUTAGE verdict; a definite answer is not (module docstring, not-compared).
  const down = mutant === 'outage-unnamed' ? [] : blind.filter((v) => v.outage !== undefined);
  const definite = blind.filter((v) => !down.includes(v));
  err.push(
    ...unreachableLines(
      'pin(s)',
      down.map((v) => ({
        who: `${v.id} (pinned ${v.current ?? '?'})`,
        err: v.outage as NotCompared,
      }))
    )
  );
  keys.push(...down.map((v) => findingKey('outage', v.id)));
  if (definite.length > 0) {
    err.push(
      `✗ ${definite.length} pin(s) could not be compared: the source gave a definite answer that is no release list, or no driver serves the pin; unknown is unchecked, not fine, and a re-run does not change a definite answer:`
    );
    for (const v of definite) err.push(`  ${v.id} (pinned ${v.current ?? '?'}): ${v.detail}`);
    keys.push(...definite.map((v) => findingKey('not-compared', v.id)));
  }
  if (stale.length > 0) {
    err.push(`✗ ${stale.length} pin(s) are behind a release past the release-age window:`);
    for (const v of stale) {
      err.push(`  ${v.id}: ${v.detail}`);
      err.push(bumpRemedy(v.id));
    }
    keys.push(...stale.map((v) => findingKey('stale', v.id)));
  }
  const majorRed = mutant === 'majors-never-red' ? [] : overdue;
  if (majorRed.length > 0) {
    err.push(
      `✗ ${majorRed.length} pin(s) sit below a newer major past the ${graceDays}-day grace (${MAJOR_GRACE_CONFIG}), or one whose first release cannot be dated:`
    );
    for (const { v, ages } of majorRed) {
      for (const a of ages)
        err.push(
          `  ${v.id} (pinned ${v.current ?? '?'}): ${a.kind === 'aged' ? 'aged' : 'undatable'}, ${describeLine(a)}`
        );
      const h = v.hold;
      if (h && !h.expired && h.expires === null)
        err.push(
          `  the hold in ${h.file}:${h.line} carries no expiry, and an undated hold does not excuse an aged major`
        );
      else if (h?.expired) err.push(`  the hold in ${h.file}:${h.line} expired on ${h.expires}`);
      err.push(bumpRemedy(v.id, { major: true }));
      err.push(
        `  or hold it: npm run pins -- hold ${v.id} --reason "<why>" --expires YYYY-MM-DD${h && !h.expired ? ` (after deleting line ${h.line} of ${h.file})` : ''}`
      );
    }
    keys.push(...majorRed.map(({ v }) => findingKey('major', v.id)));
  }
  const holdAll = mutant === 'no-hold-liveness' ? [] : majors.holdProblems;
  const holdHit = holdAll.filter((p) => scope === null || p.ids.some(inScope));
  const holdRed = holdHit.map((p) => p.text);
  // A hold line no leaf answers to names no pin, so its key is its file and held key (the text before the line number's colon would move with the line).
  keys.push(
    ...holdHit.map((p) =>
      findingKey(
        'hold',
        p.ids.length > 0
          ? p.ids.join('+')
          : (p.subject ?? p.text.replace(/:\d+: holds (\S+),.*$/, ':$1'))
      )
    )
  );
  for (const p of holdAll.filter((x) => scope !== null && !x.ids.some(inScope)))
    outside.push(`hold file: ${p.text}`);
  if (holdRed.length > 0) {
    err.push(`✗ ${holdRed.length} hold line(s) or hold key(s) are wrong:`);
    for (const p of holdRed) err.push(`  ${p}`);
  }
  // A dockerhub leaf with no `lines` row is judged at depth 1, the reading that kept python 3.9 below 3.15 un-aged: unchecked, so red.
  const lineAll = mutant === 'no-line-rows' ? [] : (majors.missingLines ?? []);
  const lineOf = (p: string): string => p.slice(0, p.indexOf(': '));
  const lineRed = lineAll.filter((p) => inScope(lineOf(p)));
  for (const p of lineAll.filter((x) => !inScope(lineOf(x)))) outside.push(`lines table: ${p}`);
  if (scope !== null && mutant !== 'scope-silent') {
    out.push(
      `  transaction scope (PINS_TXN_SCOPE): ${scope.size} pin(s)${scope.size > 0 ? ` (${[...scope].join(', ')})` : ''}; only a finding about one of them is red`
    );
    for (const o of outside) out.push(`  outside this transaction: ${o}`);
  }
  if (lineRed.length > 0) {
    err.push(
      `✗ ${lineRed.length} docker leaf(s) have no version-line row, so their newer lines cannot be aged at the right depth:`
    );
    for (const p of lineRed) err.push(`  ${p}`);
    keys.push(...lineRed.map((p) => findingKey('lines', lineOf(p))));
  }
  if (
    mutant !== 'scope-hides-all' || scope === null
      ? stale.length > 0 ||
        blind.length > 0 ||
        majorRed.length > 0 ||
        holdRed.length > 0 ||
        lineRed.length > 0
      : false
  )
    return { rc: 1, out, err, outside, keys: [...new Set(keys)] };
  const newer = seen.reduce((n, v) => n + (v.majors?.length ?? 0), 0);
  const sameLine = of('major-only').filter((v) => (v.majors?.length ?? 0) === 0).length;
  out.push(
    `✓ ${seen.length} of ${sel.judged.length} leaf(s) compared with upstream: ${of('current').length} current, ${of('deferred').length} deferred, ${of('major-only').length} major only (${sameLine} on their own line, never aged), ${of('held').length} held; ${newer} newer version line(s), none past the ${graceDays}-day grace unexcused${scope === null ? '' : ` among the ${scope.size} pin(s) of the transaction; ${outside.length} red finding(s) outside it printed above and not judged here`}`
  );
  return { rc: 0, out, err, outside, keys: [] };
}

/**
 * The NotCompared each driver threw during the run in hand, by pin id. viewOf (status.ts) keeps only a driver's message, and
 * the outage verdict must be read from the error's class (`NotCompared.unreachable`), never from its words, so every driver
 * this gate registers goes through `recording` first. `check` clears it before it asks and reads it after.
 */
const THROWN = new Map<string, NotCompared>();

/** `table` with every driver's `inspect` recording the NotCompared it throws into THROWN; nothing else changes. */
export function recording(
  table: Parameters<typeof registerDrivers>[0]
): Parameters<typeof registerDrivers>[0] {
  const out: Parameters<typeof registerDrivers>[0] = {};
  for (const [name, d] of Object.entries(table) as [keyof typeof table, PinDriver][]) {
    out[name] = {
      name: d.name,
      inspect: (entry, ctx) =>
        Promise.resolve()
          .then(() => d.inspect(entry, ctx))
          .catch((err: unknown) => {
            if (err instanceof NotCompared) THROWN.set(entry.id, err);
            throw err;
          }),
      plan: (entry, to, ctx, also) => d.plan(entry, to, ctx, also),
      holdKey: (entry) => d.holdKey(entry),
    };
  }
  return out;
}

/**
 * `pins status`'s answer for each judged leaf, concurrently, through the same viewOf the CLI
 * calls (scripts/lib/pins/status.ts). A view that throws is a leaf nobody compared.
 */
async function viewsOf(world: StatusWorld, entries: PinEntry[]): Promise<LeafView[]> {
  const ctx = contextOf(world);
  return Promise.all(
    entries.map(async (e) => {
      try {
        return await viewOf(world, ctx, e);
      } catch (err) {
        return {
          id: e.id,
          state: 'not-compared' as const,
          current: null,
          detail: `the status of the pin could not be computed: ${(err as Error).message}`,
        };
      }
    })
  );
}

/**
 * The hold files the judged leaves read, with every leaf (judged or not) that names the same
 * file first and the key its driver writes there. A file absent from the tree reads as null
 * (check:ci-pin-registry owns a hold file's existence).
 *
 * EVERY HOLD LINE CARRIES A BLOCKER REASON (the shared rule, scripts/lib/blocker-validator.ts). A hold
 * excuses a pin from this gate, so a line with no reason, or a low-effort one, is red here, by file and
 * line, in the same run that reads it: the family gates validated their own blocklists this way, and a
 * pin they hand over keeps that rule (PLAN-tooling-code-reduction.md CR4b).
 */
function holdProblemsOf(world: StatusWorld, sel: Selection, mutant?: Mutant): HoldProblem[] {
  const ctx = contextOf(world);
  const files = new Map<string, string | null>();
  for (const e of sel.judged) {
    const f = e.holds[0];
    if (!f || files.has(f)) continue;
    const abs = path.join(world.root, f);
    files.set(f, fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null);
  }
  const claimants = new Map<string, Array<{ id: string; key: string | null }>>();
  for (const e of world.reg.entries) {
    const f = e.holds[0];
    if (e.kind !== 'leaf' || !f || !files.has(f)) continue;
    const key = driverFor(e, ctx)?.holdKey(e) ?? null;
    claimants.set(f, [...(claimants.get(f) ?? []), { id: e.id, key }]);
  }
  const reasons: HoldProblem[] = [];
  for (const [f, text] of files) {
    if (text === null || mutant === 'no-blocker-check') continue;
    for (const entry of parseBlockeredList(path.join(world.root, f))) {
      const bad = verifyAllBlockers([entry], f);
      if (bad.length === 0) continue;
      const ids = (claimants.get(f) ?? []).filter((c) => c.key === entry.entry).map((c) => c.id);
      reasons.push({
        text: `${f}:${entry.line}: holds ${entry.entry} without an acceptable BLOCKER reason:\n${bad.join('\n')}`,
        ids,
        subject: `${f}:${entry.entry}:blocker`,
      });
    }
  }
  return [...holdFindings(files, claimants), ...reasons];
}

/**
 * The instant a hold expiry and the release-age window are judged against: `REDIACC_GATE_CLOCK` (an ISO 8601 date or timestamp, the TypeScript twin of `rediacc_ci.core.gate_clock`) when set, else the wall clock.
 * A bad value throws rather than reading today, because a planted clock that silently fell back would pass without running.
 * A planted clock cannot turn a real run green (review finding 914b173e.3): it is honoured only with `REDIACC_GATE_CLOCK_TEST=1` and never under `CI=true`; anywhere else a set `REDIACC_GATE_CLOCK` throws a refusal.
 */
export function gateNowMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.REDIACC_GATE_CLOCK;
  if (raw === undefined || raw.trim() === '') return Date.now();
  if ((env.CI ?? '').trim().toLowerCase() === 'true')
    throw new Error(
      `REDIACC_GATE_CLOCK is set under CI=true, where no gate may run on a planted clock. Unset REDIACC_GATE_CLOCK; only a gate's --selftest or pytest may plant it.`
    );
  if ((env.REDIACC_GATE_CLOCK_TEST ?? '').trim() !== '1')
    throw new Error(
      `REDIACC_GATE_CLOCK is set outside a test harness (REDIACC_GATE_CLOCK_TEST=1 is not set), so a real gate run would be judged on a date nobody chose. Unset REDIACC_GATE_CLOCK; only a gate's --selftest or pytest may plant it.`
    );
  const text = raw.trim();
  const iso8601 =
    /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
  // A bare date is already midnight UTC to Date.parse. A naive timestamp (`T` or space separated) would be read as host-local time, so it is spelled out as UTC, as gate_clock.parse reads it.
  const spelled = text.replace(' ', 'T');
  const ms = iso8601.test(text)
    ? Date.parse(
        /(?:Z|[+-]\d{2}:?\d{2})$/.test(text) || !spelled.includes('T') ? spelled : `${spelled}Z`
      )
    : Number.NaN;
  if (Number.isNaN(ms))
    throw new Error(
      `REDIACC_GATE_CLOCK=${JSON.stringify(raw)} is not an ISO 8601 date or timestamp (for example 2027-01-01); the gate refuses to guess, because falling back to today would make a planted clock pass without running`
    );
  console.error(
    `  NOTE: REDIACC_GATE_CLOCK=${raw} moves this gate's clock; this verdict is not today's.`
  );
  return ms;
}

/** The run over `root` (the console's, or the selftest's fixture), with the root's release-age window and major grace. */
async function check(
  root: string,
  mutant?: Mutant,
  nowMs: number = gateNowMs(),
  scope: ReadonlySet<string> | null = null
): Promise<Report> {
  const reg = loadRegistry(path.join(root, '.ci/config/pins.json'));
  const unknown = [...(scope ?? [])].filter((id) => !reg.entries.some((e) => e.id === id));
  if (unknown.length > 0)
    return {
      rc: 1,
      out: [],
      err: [
        `✗ PINS_TXN_SCOPE names ${unknown.join(', ')}, which .ci/config/pins.json does not hold; a scope with a wrong id would judge nothing`,
      ],
      keys: [findingKey('setup', 'scope-names-an-unknown-pin')],
    };
  let graceMs: number;
  try {
    graceMs = getMajorGraceMs(path.join(root, MAJOR_GRACE_CONFIG));
  } catch (err) {
    return {
      rc: 1,
      out: [],
      err: [
        `✗ the grace on newer majors is unreadable: ${(err as Error).message}; without it every newer major would pass unjudged`,
      ],
      keys: [findingKey('setup', 'major-grace-unreadable')],
    };
  }
  const world: StatusWorld = {
    root,
    reg,
    fixture: null,
    mutant: null,
    nowMs,
    windowMs: getMinReleaseAgeMs(path.join(root, '.ci/config/release-age.json')),
    ...(mutant === 'first-number-only' || mutant === 'zero-is-major' ? { lineMutant: mutant } : {}),
  };
  const sel = selectLeaves(reg);
  THROWN.clear();
  const views = (await viewsOf(world, sel.judged)).map((v) => {
    const thrown = THROWN.get(v.id);
    return v.state === 'not-compared' && thrown?.unreachable === true
      ? { ...v, outage: thrown }
      : v;
  });
  return verdict(
    sel,
    views,
    {
      nowMs,
      graceMs,
      holdProblems: holdProblemsOf(world, sel, mutant),
      missingLines: lineRowProblems(reg).missing,
      scope,
    },
    mutant
  );
}

// ---- selftest -------------------------------------------------------------------------------

/** Real registry ids, so the fix lines the fixture produces are lines remedy.ts accepts. */
const STALE = 'toolchain:ruff';
const DEFERRED = 'toolchain:mypy';
const DOWN = 'toolchain:uv';
const FAMILY = 'breakpoint:cloudflared';
/** The family gate FAMILY's registry entry names (scripts/lib/pins/family-gates.ts). */
const FAMILY_GATE = 'check:ci-breakpoint-drift';
const NO_SOURCE = 'toolchain:node';
/** The grace controls: a major line one day under and one day past the grace, a held one, an undatable one, and an undated hold. */
const YOUNG = 'toolchain:pyyaml';
const AGED = 'toolchain:pytest';
const HELD = 'toolchain:pytest-xdist';
const UNDATED = 'toolchain:shfmt';
const LAZY_HOLD = 'toolchain:shellcheck';
/**
 * The version-line controls (plan #ef324e18), real docker leaves whose `lines` rows the fixture
 * carries: python (depth 2) one line below 3.10 past the grace, alpine (depth 2) one line below
 * 3.24 under it, and node (depth 1) moving 26.1 to 26.2, a plain bump inside its own line (no line, never aged). ZERO is
 * a toolchain leaf with no `lines` row answering otel-shaped labels: the 0.x rule alone makes
 * 0.166 a line above 0.111. Its labels carry the `<image>:` prefix so the core reads their
 * version after the colon, as it reads every docker candidate.
 */
const LINE_AGED = 'image:cloud-switch-python';
const LINE_YOUNG = 'image:cli-alpine';
const SAME_LINE = 'image:node-alpine';
const ZERO = 'toolchain:actionlint';
/** The planted-5xx controls (PLAN-local-load-github-feed.md LG10), asked through the real askUpstream against a local HTTP stub: a 502 that clears on the last attempt, a 502 on every attempt, and a 404. */
const FLAKY = 'toolchain:cosign';
const OUT = 'toolchain:nfpm';
const GONE = 'toolchain:agg';
const HOLDS = policyPath('.pins-upgrade-blocklist', '.');
/** The key the toolchain driver writes for a leaf: its id after the colon, as registry.ts names it. */
const holdKeyOf = (id: string): string => id.slice(id.indexOf(':') + 1);

/** A fixture root holding a registry of the named real entries, the files their sites read, the two configs, and `extra` files. */
function fixtureRoot(
  ids: string[],
  extra: Record<string, string> = {},
  dropLines: string[] = []
): string {
  const real = loadRegistry(path.join(REPO_ROOT, '.ci/config/pins.json'));
  const pick = (id: string): PinEntry => {
    const e = real.entries.find((x) => x.id === id);
    if (!e)
      throw new Error(`the selftest's fixture names ${id}, which the registry no longer holds`);
    return e;
  };
  const entries = ids.map(pick);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-freshness-'));
  // The `lines` rows the picked leaves read, and no other: a row no leaf reads is a registry error.
  const subjects = new Set(
    entries.flatMap((e) => lineSubject(e.source) ?? []).filter((k) => !dropLines.includes(k))
  );
  const reg: PinRegistry = {
    version: 1,
    submodules: { scanned: [], unscanned: [] },
    literalExclude: [],
    entries: entries.map((e) => ({
      ...e,
      sites: e.sites.filter((s) => s.repo === '.'),
    })),
    ignores: [],
    lines: Object.fromEntries(Object.entries(real.lines).filter(([k]) => subjects.has(k))),
  };
  const files = new Set(reg.entries.flatMap((e) => e.sites.map((s) => s.file)));
  for (const rel of [...files, '.ci/config/release-age.json', MAJOR_GRACE_CONFIG]) {
    fs.mkdirSync(path.join(root, path.dirname(rel)), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, rel), path.join(root, rel));
  }
  for (const [rel, text] of Object.entries(extra)) {
    fs.mkdirSync(path.join(root, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
  fs.writeFileSync(path.join(root, '.ci/config/pins.json'), `${JSON.stringify(reg, null, 2)}\n`);
  return root;
}

/** The selftest's clock: fixed, so a line one day either side of the grace is exactly that on every run. */
const NOW = Date.parse('2026-10-14T12:00:00Z');
/** The grace, in whole days, read from the console's config: the controls sit one day either side of it, so the operator's number lives in the config alone. */
const GRACE_DAYS = getMajorGraceMs(path.join(REPO_ROOT, MAJOR_GRACE_CONFIG)) / DAY_MS;
const UNDER = GRACE_DAYS - 1;
const PAST = GRACE_DAYS + 1;

/**
 * One stub driver for the fixture's toolchain leaves: an aged release, a fresh one, an outage (a NotCompared of the unreachable class, as askUpstream throws it),
 * and, for the grace controls, a 2.0.0 major whose line began a day under or past the grace, or carries no date.
 */
function stubDriver(): PinDriver {
  const major = (firstMs: number | null) =>
    Promise.resolve({
      current: '1.0.0',
      releases: [
        {
          version: '2.1.0',
          publishedMs: firstMs === null ? null : firstMs + DAY_MS,
        },
        { version: '2.0.0', publishedMs: firstMs },
      ],
    });
  return {
    name: 'toolchain',
    inspect(entry) {
      if (entry.id === DOWN)
        return Promise.reject(
          new NotCompared(
            'network error ECONNREFUSED',
            'api.github.com',
            'GET api.github.com/repos/astral-sh/uv/releases',
            3,
            null
          )
        );
      if (entry.id === YOUNG) return major(NOW - UNDER * DAY_MS);
      if (entry.id === AGED || entry.id === HELD || entry.id === LAZY_HOLD)
        return major(NOW - PAST * DAY_MS);
      if (entry.id === UNDATED) return major(null);
      if (entry.id === ZERO)
        return Promise.resolve({
          current: 'otel/opentelemetry-collector-contrib:0.111.0',
          releases: [
            {
              version: 'otel/opentelemetry-collector-contrib:0.166.0',
              publishedMs: NOW - PAST * DAY_MS,
            },
          ],
        });
      const published = entry.id === STALE ? NOW - 30 * DAY_MS : NOW - 3_600_000;
      return Promise.resolve({
        current: '1.0.0',
        releases: [{ version: '1.0.1', publishedMs: published }],
      });
    },
    plan() {
      return Promise.reject(new Error('the selftest never plans'));
    },
    holdKey: (e) => holdKeyOf(e.id),
  };
}

/**
 * A docker stub for the version-line controls: each leaf answers one candidate whose line the
 * driver dated `ageDays` ago (as the real driver dates a line, by `lineFirstMs`), with the real
 * driver's verdict, so the core reads it as major only. `ageDays` overrides per leaf.
 */
function lineStub(ageDays: Partial<Record<string, number>> = {}): PinDriver {
  const answer: Record<
    string,
    { current: string; next: string; days: number; publishedAgoMs?: number }
  > = {
    [LINE_AGED]: {
      current: 'python:3.9-slim',
      next: 'python:3.10-slim',
      days: PAST,
    },
    [LINE_YOUNG]: { current: 'alpine:3.23', next: 'alpine:3.24', days: UNDER },
    // A move inside the pinned line is a plain bump (status.ts isMajor), so it is judged by the release-age window like any stale pin: published an hour ago it is young, deferred.
    [SAME_LINE]: {
      current: 'node:26.1-alpine',
      next: 'node:26.2-alpine',
      days: 400,
      publishedAgoMs: 3_600_000,
    },
  };
  return {
    name: 'docker',
    inspect(entry) {
      const a = answer[entry.id];
      if (!a) return Promise.reject(new Error(`the line stub has no answer for ${entry.id}`));
      const next: LineDatedRelease = {
        version: a.next,
        publishedMs: NOW - (a.publishedAgoMs ?? DAY_MS * 2),
        lineFirstMs: NOW - (ageDays[entry.id] ?? a.days) * DAY_MS,
      };
      // A release inside the pinned line carries no driver verdict here: the core judges it by the window, as it judges a docker patch.
      if (entry.id !== SAME_LINE)
        next.verdict = {
          eligible: true,
          why: 'a series move, taken only with --major --reason',
        };
      return Promise.resolve({ current: a.current, releases: [next] });
    },
    plan() {
      return Promise.reject(new Error('the selftest never plans'));
    },
    holdKey: (e) => holdKeyOf(e.id),
  };
}

const NO_HOLDS: Judging = {
  nowMs: NOW,
  graceMs: GRACE_DAYS * DAY_MS,
  holdProblems: [],
};

async function selftest(): Promise<number> {
  const cases: ControlCase[] = [];
  const add = (name: string, ok: boolean, detail?: string) => cases.push({ name, ok, detail });
  registerDrivers(recording({ toolchain: stubDriver() }));
  const root = fixtureRoot([STALE, DEFERRED, DOWN, FAMILY, NO_SOURCE]);
  const holdLines = [
    `${holdKeyOf(HELD)}  # BLOCKER: the 2.x line drops the plugin API the suite loads (expires 2026-12-01)`,
    `${holdKeyOf(LAZY_HOLD)}  # BLOCKER: the 2.x line changes the exit code contract the hooks read`,
    '',
  ].join('\n');
  const majorsRoot = fixtureRoot([YOUNG, AGED, HELD, UNDATED, LAZY_HOLD], {
    [HOLDS]: holdLines,
  });
  const roots = [root, majorsRoot];
  try {
    const sel = selectLeaves(loadRegistry(path.join(root, '.ci/config/pins.json')));
    add(
      'selection: the three toolchain leaves are judged',
      sel.judged
        .map((e) => e.id)
        .sort((a, b) => Number(a > b) - Number(a < b))
        .join(',') ===
        [DEFERRED, STALE, DOWN].sort((a, b) => Number(a > b) - Number(a < b)).join(','),
      sel.judged.map((e) => e.id).join(',')
    );
    add(
      'selection: a leaf whose gates name a freshness gate is left to it (control)',
      sel.byFamily.some((f) => f.id === FAMILY && f.gate === FAMILY_GATE)
    );
    add(
      'selection: a leaf with source none is counted, not judged',
      sel.noSource.includes(NO_SOURCE)
    );

    const run = async (m?: Mutant, at: string = root, scope: ReadonlySet<string> | null = null) => {
      const r = await check(at, m, NOW, scope);
      return { ...r, all: [...r.out, ...r.err].join('\n') };
    };
    const base = await run();
    add('the fixture run is red (a stale and an unreachable pin)', base.rc === 1, base.all);
    add(
      'STALE: an aged release is red with its exact fix line',
      base.err.includes(`  fix: npm run pins -- bump ${STALE}`),
      base.all
    );
    add(
      'DEFERRED: a release inside the window is reported, not red',
      base.out.some((l) => l.startsWith(`  deferred    ${DEFERRED}:`)) &&
        !base.err.some((l) => l.includes(DEFERRED)),
      base.all
    );
    add(
      'UNREACHABLE: an upstream that did not answer is red as not compared, naming the host',
      base.err.some((l) => l.startsWith(`  ${DOWN} `) && l.includes('ECONNREFUSED')),
      base.all
    );
    add(
      'UNREACHABLE: and it is not given a bump line',
      !base.err.includes(`  fix: npm run pins -- bump ${DOWN}`),
      base.all
    );
    add(
      'OUTAGE: an unreachable upstream prints the outage verdict ci_diagnose.py reads, keyed as an outage',
      base.err.some((l) =>
        l.startsWith('  UPSTREAM REACHABILITY FAILURE (api.github.com), not a stale pin')
      ) &&
        base.keys.includes(findingKey('outage', DOWN)) &&
        !base.keys.includes(findingKey('not-compared', DOWN)),
      base.all
    );
    add(
      'KEYS: every red of the fixture run is keyed by class and pin, and nothing else is',
      base.keys.join(',') === [findingKey('outage', DOWN), findingKey('stale', STALE)].join(','),
      base.keys.join(',')
    );

    // ---- a planted 5xx through the REAL retry loop (scripts/lib/upstream.ts askUpstream), against a local HTTP stub ----
    // The stub counts the requests per route, so the retry itself is observed, not inferred from the message.
    const hits: Record<string, number> = {};
    const server = http.createServer((req, res) => {
      const route = req.url ?? '';
      hits[route] = (hits[route] ?? 0) + 1;
      const status =
        route === '/gone' ? 404 : route === '/down' || hits[route] < MAX_ATTEMPTS ? 502 : 200;
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(status === 200 ? '{}' : '');
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const stubAt = `127.0.0.1:${(server.address() as AddressInfo).port}`;
    const routeOf: Record<string, string> = { [FLAKY]: '/flaky', [OUT]: '/down', [GONE]: '/gone' };
    registerDrivers(
      recording({
        toolchain: {
          ...stubDriver(),
          inspect: async (e) => {
            await askUpstream({ url: `http://${stubAt}${routeOf[e.id]}`, headers: {}, who: e.id });
            return { current: '1.0.0', releases: [] };
          },
        },
      })
    );
    const netRoot = fixtureRoot([FLAKY, OUT, GONE]);
    roots.push(netRoot);
    let net: Awaited<ReturnType<typeof run>>;
    try {
      net = await run(undefined, netRoot);
    } finally {
      server.close();
      registerDrivers(recording({ toolchain: stubDriver() }));
    }
    add(
      '404 OF A SEARCH: a search that always answers with a list is asked again after a 404, and any other 404 stays an answer',
      clearsByItself(404, 'https://packages.msys2.org/api/search?query=rsync&qtype=binpkg') &&
        !clearsByItself(404, 'https://packages.msys2.org/package/rsync') &&
        !clearsByItself(404, `${WK_GH_API_BASE}/repos/x/y/releases`) &&
        !clearsByItself(403, 'https://packages.msys2.org/api/search')
    );
    add(
      `502 RETRIED: a 502 is asked again, and one that clears on attempt ${MAX_ATTEMPTS} compares the pin (no finding)`,
      hits['/flaky'] === MAX_ATTEMPTS &&
        !net.keys.some((k) => k.endsWith(`:${FLAKY}`)) &&
        !net.err.some((l) => l.includes(FLAKY)),
      `${JSON.stringify(hits)}\n${net.all}`
    );
    add(
      `502 EXHAUSTED: a 502 on all ${MAX_ATTEMPTS} attempts is an OUTAGE verdict naming the host and the status, never a stale pin`,
      hits['/down'] === MAX_ATTEMPTS &&
        net.keys.includes(findingKey('outage', OUT)) &&
        net.err.some(
          (l) =>
            l.startsWith(`  ${OUT} (pinned `) &&
            l.endsWith(`-> HTTP 502, after ${MAX_ATTEMPTS} attempt(s)`)
        ) &&
        net.err.some((l) => l.startsWith(`  UPSTREAM REACHABILITY FAILURE (${stubAt})`)) &&
        !net.keys.includes(findingKey('stale', OUT)) &&
        !net.err.some((l) => l.includes(`bump ${OUT}`)),
      `${JSON.stringify(hits)}\n${net.all}`
    );
    add(
      '404 DEFINITE (control): a 404 is asked once and is red as a definite answer, without the outage verdict',
      hits['/gone'] === 1 &&
        net.keys.includes(findingKey('not-compared', GONE)) &&
        !net.keys.includes(findingKey('outage', GONE)) &&
        net.err.some((l) => l.startsWith('✗ 1 pin(s) could not be compared')) &&
        !net.err.some((l) => l.includes('UPSTREAM REACHABILITY') && l.includes(GONE)),
      `${JSON.stringify(hits)}\n${net.all}`
    );
    add('the planted-5xx run is red (the exhausted 502 and the 404)', net.rc === 1, net.all);

    // ---- a release list too heavy for one page (toolchain-upstream.ts RELEASES_PER_PAGE) ----
    // opentofu/opentofu answers per_page=100 with a 504 on every try; the stub holds no per_page=100 page, which is what that
    // 504 amounts to, so a read that still asks for it reads NOT COMPARED here. 30 releases: a full page and a short one.
    const heavy = 'opentofu/opentofu';
    const rel = (i: number) => ({
      tag_name: `v1.${30 - i}.0`,
      published_at: new Date(NOW - (i + 1) * DAY_MS).toISOString(),
      assets: [],
    });
    const pageOf = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, k) => rel(from + k));
    const heavyUp = stubUpstream({
      [gh(`/repos/${heavy}/releases?per_page=25`)]: pageOf(0, 25),
      [gh(`/repos/${heavy}/releases?per_page=25&page=2`)]: pageOf(25, 30),
    });
    const paged = await githubReleases(heavyUp, heavy, 'v', heavy, '1.0.0').then(
      (r) => r.map((x) => x.version),
      (e: Error) => [`threw: ${e.message}`]
    );
    add(
      'PAGED: a heavy release list is read in pages of 25 and never as one page of 100, and every release of both pages is seen',
      paged.length === 30 &&
        paged[0] === '1.30.0' &&
        paged[29] === '1.1.0' &&
        !heavyUp.asked.some((u) => u.includes('per_page=100')),
      `${paged.slice(0, 3).join(',')}... (${paged.length}); asked ${heavyUp.asked.join(' ')}`
    );
    // The depth the single per_page=100 read had: four full pages, then no fifth request.
    const deepUp = stubUpstream(
      Object.fromEntries(
        [1, 2, 3, 4, 5].map((n) => [
          gh(`/repos/${heavy}/releases?per_page=25${n > 1 ? `&page=${n}` : ''}`),
          pageOf(0, 25),
        ])
      )
    );
    await githubReleases(deepUp, heavy, 'v', heavy, '1.0.0').catch(() => []);
    add(
      'PAGED (control): the depth stays 100 releases, four pages, so a repository with more costs no fifth request',
      deepUp.asked.length === 4,
      deepUp.asked.join(' ')
    );

    // The green control: the same fixture with the two red leaves bumped out of the picture by a driver that answers current.
    registerDrivers({
      toolchain: {
        ...stubDriver(),
        inspect: () => Promise.resolve({ current: '1.0.0', releases: [] }),
      },
    });
    const green = await run();
    add(
      'CONTROL: every judged leaf current is green, with the count',
      green.rc === 0 && green.out.some((l) => l.startsWith('✓ 3 of 3')),
      green.all
    );
    registerDrivers(recording({ toolchain: stubDriver() }));

    // ---- the grace on newer majors, end to end through viewOf, holdOf and the hold file ----
    const mj = await run(undefined, majorsRoot);
    const errOf = (id: string) => mj.err.filter((l) => l.startsWith(`  ${id} `));
    add(
      `GRACE ${UNDER} days: a newer major under the grace is printed with the instant it turns red, and passes`,
      mj.out.some(
        (l) =>
          l.startsWith(`  new major   ${YOUNG}: 2.1.0 (line 2): first released`) &&
          l.includes(`${UNDER} day(s) ago`) &&
          l.includes(`red from ${iso(NOW + DAY_MS)}`)
      ) && errOf(YOUNG).length === 0,
      mj.all
    );
    add(
      `GRACE ${PAST} days: a newer major past the grace is red, with the bump and the dated hold lines`,
      errOf(AGED).some(
        (l) => l.includes('aged, 2.1.0 (line 2)') && l.includes(`${PAST} day(s) ago`)
      ) &&
        mj.err.includes(`  fix: npm run pins -- bump ${AGED} --major --reason "<why>"`) &&
        mj.err.some((l) =>
          l.startsWith(
            `  or hold it: npm run pins -- hold ${AGED} --reason "<why>" --expires YYYY-MM-DD`
          )
        ),
      mj.all
    );
    add(
      'GRACE held: a dated hold excuses the aged major, and the run names the hold',
      mj.out.some(
        (l) =>
          l.startsWith(`  held major  ${HELD}:`) &&
          l.includes(`excused by the hold in ${HOLDS} until 2026-12-01`) &&
          l.includes('plugin API')
      ) && errOf(HELD).length === 0,
      mj.all
    );
    add(
      'GRACE undatable: a newer major whose first release carries no date is red (fail closed)',
      errOf(UNDATED).some(
        (l) => l.includes('undatable') && l.includes('no release on the line carries a date')
      ),
      mj.all
    );
    add(
      'GRACE undated hold: a hold with no expiry does not excuse an aged major, and says why',
      errOf(LAZY_HOLD).some((l) => l.includes('aged')) &&
        mj.err.some((l) => l.includes(`${HOLDS}:2 carries no expiry`)),
      mj.all
    );
    add('GRACE: the run with aged, undatable and undated-hold majors is red', mj.rc === 1, mj.all);

    // The same majors with the aged, undatable and lazily held leaves bumped: green, and the count names the lines.
    registerDrivers({
      toolchain: {
        ...stubDriver(),
        inspect: (e, c) =>
          [AGED, UNDATED, LAZY_HOLD].includes(e.id)
            ? Promise.resolve({ current: '2.1.0', releases: [] })
            : stubDriver().inspect(e, c),
      },
    });
    const mjGreen = await run(undefined, majorsRoot);
    add(
      'CONTROL: a young major and a dated hold alone are green, counting the newer lines',
      mjGreen.rc === 0 && mjGreen.out.some((l) => l.includes('2 newer version line(s)')),
      mjGreen.all
    );
    registerDrivers(recording({ toolchain: stubDriver() }));

    // An expired hold excuses nothing, and is named.
    const expired = fixtureRoot([HELD], {
      [HOLDS]: `${holdKeyOf(HELD)}  # BLOCKER: the 2.x line drops the plugin API the suite loads (expires 2026-10-01)\n`,
    });
    roots.push(expired);
    const ex = await run(undefined, expired);
    add(
      'GRACE expired hold: an expired hold does not excuse the aged major, and the line says so',
      ex.rc === 1 && ex.err.some((l) => l.includes(`${HOLDS}:1 expired on 2026-10-01`)),
      ex.all
    );

    // The expiry date is what ends a hold: a hold dated tomorrow still excuses its aged pin, one dated today (midnight UTC, already past at NOW) does not. The mutant 'expired-excuses' keeps an expired hold excusing, and the pair below must then disagree with the gate.
    const dayAfterNow = new Date(NOW + DAY_MS).toISOString().slice(0, 10);
    const dayOfNow = new Date(NOW).toISOString().slice(0, 10);
    const holdDated = (day: string): string =>
      fixtureRoot([HELD], {
        [HOLDS]: `${holdKeyOf(HELD)}  # BLOCKER: the 2.x line drops the plugin API the suite loads (expires ${day})\n`,
      });
    const futureRoot = holdDated(dayAfterNow);
    const todayRoot = holdDated(dayOfNow);
    roots.push(futureRoot, todayRoot);
    const future = await run(undefined, futureRoot);
    add(
      `EXPIRY future: a hold dated ${dayAfterNow} keeps its aged pin excused, and green`,
      future.rc === 0 &&
        future.out.some(
          (l) => l.startsWith(`  held major  ${HELD}:`) && l.includes(`until ${dayAfterNow}`)
        ),
      future.all
    );
    const today = await run(undefined, todayRoot);
    add(
      `EXPIRY today: a hold dated ${dayOfNow} is expired at NOW, so its aged pin is red and the line names the date`,
      today.rc === 1 &&
        today.err.some((l) => l.startsWith(`  ${HELD} `) && l.includes('aged')) &&
        today.err.some((l) => l.includes(`${HOLDS}:1 expired on ${dayOfNow}`)),
      today.all
    );
    add(
      'EXPIRY: the already-expired fixture (2026-10-01) is red on its aged pin too, not only a printed line',
      ex.err.some((l) => l.startsWith(`  ${HELD} `) && l.includes('aged')),
      ex.all
    );

    // THE CLOCK SEAM (REDIACC_GATE_CLOCK, nightly-green F1): the same fixture and the same hold, judged at a planted instant. The hold dated tomorrow is green at NOW (above) and red once the clock is planted past that date; planting NOW itself must give today's verdict back. A gate that ignored the seam, or read it as an excuse, fails one of the two.
    const clockAt = (iso: string) =>
      gateNowMs({ REDIACC_GATE_CLOCK: iso, REDIACC_GATE_CLOCK_TEST: '1' });
    const planted = await check(futureRoot, undefined, clockAt(`${dayAfterNow}T12:00:00Z`));
    add(
      'CLOCK past the deadline: the hold dated tomorrow, judged at tomorrow noon, is expired and its aged pin is red',
      planted.rc === 1 &&
        planted.err.some((l) => l.includes(`${HOLDS}:1 expired on ${dayAfterNow}`)),
      [...planted.out, ...planted.err].join('\n')
    );
    const plantedNow = await check(futureRoot, undefined, clockAt(new Date(NOW).toISOString()));
    add(
      'CLOCK at NOW: planting the fixture clock itself gives the unplanted verdict (green, hold in force)',
      plantedNow.rc === 0,
      [...plantedNow.out, ...plantedNow.err].join('\n')
    );
    add(
      'CLOCK unset or blank reads the wall clock; a bad value throws instead of reading today',
      Math.abs(gateNowMs({}) - Date.now()) < 60_000 &&
        Math.abs(gateNowMs({ REDIACC_GATE_CLOCK: '  ' }) - Date.now()) < 60_000 &&
        (() => {
          try {
            gateNowMs({
              REDIACC_GATE_CLOCK: 'next tuesday',
              REDIACC_GATE_CLOCK_TEST: '1',
            });
            return false;
          } catch (e) {
            return (e as Error).message.includes('not an ISO 8601');
          }
        })()
    );
    // A naive timestamp is UTC whatever the host zone, the same reading as rediacc_ci.core.gate_clock.parse (review finding 914b173e.1): T and space separators agree, and a date-only value is midnight UTC.
    const savedTz = process.env.TZ;
    process.env.TZ = 'Asia/Kolkata';
    const naive = ['2027-01-01 06:30', '2027-01-01T06:30', '2027-01-01 06:30:00', '2027-01-01'].map(
      clockAt
    );
    if (savedTz === undefined) delete process.env.TZ;
    else process.env.TZ = savedTz;
    add(
      'CLOCK naive: a space or T separated timestamp without a zone reads as UTC on a non-UTC host, as gate_clock.parse does',
      naive[0] === Date.UTC(2027, 0, 1, 6, 30) &&
        naive[1] === naive[0] &&
        naive[2] === naive[0] &&
        naive[3] === Date.UTC(2027, 0, 1)
    );
    // A planted clock outside the harness, or under CI=true even with the marker, is a refusal and never a verdict.
    const clockRefusal = (env: NodeJS.ProcessEnv): string => {
      try {
        gateNowMs(env);
        return '';
      } catch (e) {
        return (e as Error).message;
      }
    };
    add(
      'CLOCK refused: a planted clock with no test marker, or under CI=true, throws and is never honoured',
      clockRefusal({ REDIACC_GATE_CLOCK: '2020-01-01' }).includes('outside a test harness') &&
        clockRefusal({
          REDIACC_GATE_CLOCK: '2020-01-01',
          REDIACC_GATE_CLOCK_TEST: '1',
          CI: 'true',
        }).includes('CI=true')
    );

    // Hold liveness: a line no leaf answers to is red, naming the line.
    const dead = fixtureRoot([YOUNG], {
      [HOLDS]:
        '# a comment line is not a hold\nnot-a-pin  # BLOCKER: held for a pin this registry does not carry\n',
    });
    roots.push(dead);
    const dd = await run(undefined, dead);
    add(
      'HOLD LIVENESS: a hold line whose key no leaf answers to is red, naming file and line',
      dd.rc === 1 && dd.err.some((l) => l.includes(`${HOLDS}:2: holds not-a-pin`)),
      dd.all
    );
    add(
      'HOLD LIVENESS: two leaves answering to one key is red (pure)',
      holdFindings(
        new Map([[HOLDS, '']]),
        new Map([
          [
            HOLDS,
            [
              { id: 'a:x', key: 'x' },
              { id: 'b:x', key: 'x' },
            ],
          ],
        ])
      ).some((p) => p.text.includes('key x is answered by a:x and b:x'))
    );

    // Hold reasons (CR4b): a hold line with no BLOCKER reason is red, naming file and line; the majors fixture's reasoned holds are the control (green in mjGreen above).
    const reasonless = fixtureRoot([YOUNG], { [HOLDS]: `${holdKeyOf(YOUNG)}\n` });
    roots.push(reasonless);
    const rs = await run(undefined, reasonless);
    add(
      'HOLD BLOCKER: a hold line with no BLOCKER reason is red, naming file, line and key, keyed as a hold finding',
      rs.rc === 1 &&
        rs.err.some((l) =>
          l.includes(`${HOLDS}:1: holds ${holdKeyOf(YOUNG)} without an acceptable BLOCKER reason`)
        ) &&
        rs.keys.includes(findingKey('hold', YOUNG)),
      rs.all
    );
    add(
      'HOLD BLOCKER (control): the reasoned holds of the majors fixture raise no BLOCKER finding',
      !mj.err.some((l) => l.includes('without an acceptable BLOCKER reason')),
      mj.all
    );

    // The seams (CR4b): honoured only with the test marker, and a seamed run needs an upstream.
    const seamRefusal = (env: NodeJS.ProcessEnv): string => {
      try {
        return seamsOf(env, () => '{}') === null ? 'none' : 'honoured';
      } catch (e) {
        return (e as Error).message;
      }
    };
    add(
      'SEAMS: unset is no seam; set without PIN_FRESHNESS_TEST=1 is a refusal; a root with no upstream is a refusal; marked is honoured',
      seamRefusal({}) === 'none' &&
        seamRefusal({ [SEAM_ENV.root]: '/tmp/x', [SEAM_ENV.fixture]: 'f.json' }).includes(
          'outside a test harness'
        ) &&
        seamRefusal({ [SEAM_ENV.root]: '/tmp/x', [SEAM_ENV.marker]: '1' }).includes(
          'ask the real network'
        ) &&
        seamRefusal({
          [SEAM_ENV.root]: '/tmp/x',
          [SEAM_ENV.fixture]: 'f.json',
          [SEAM_ENV.marker]: '1',
        }) === 'honoured'
    );
    const fx = fixtureGithub({ releases: { 'o/r': [{ tag_name: 'v1.0.0' }] }, tags: {} });
    const fxAnswers = await Promise.all(
      [
        '/repos/o/r/releases?per_page=25',
        '/repos/o/r/releases?per_page=25&page=2',
        '/repos/o/x/releases',
      ].map((p) =>
        fx(p, 'selftest').then(
          (v) => JSON.stringify(v),
          (e: unknown) => (e instanceof NotCompared ? 'not-compared' : String(e))
        )
      )
    );
    add(
      'SEAMS: the fixture asker answers page 1 with the list, a later page empty, and a repository it lacks as not compared',
      fxAnswers.join('|') === '[{"tag_name":"v1.0.0"}]|[]|not-compared',
      fxAnswers.join('|')
    );

    // The grace is read from its config, and an unreadable one is red, not zero.
    const noGrace = fixtureRoot([YOUNG]);
    roots.push(noGrace);
    fs.rmSync(path.join(noGrace, MAJOR_GRACE_CONFIG));
    const ng = await run(undefined, noGrace);
    add(
      'GRACE config: a missing grace config is red, naming the file',
      ng.rc === 1 && ng.err.some((l) => l.includes(MAJOR_GRACE_CONFIG)),
      ng.all
    );

    // A deferred leaf whose detail carries no particular wording still names its instant and its `when` line.
    const when = verdict(
      { judged: [], byFamily: [], noSource: [] },
      [
        {
          id: DEFERRED,
          state: 'deferred',
          current: '1.0.0',
          detail: '1.0.0 -> 1.0.1 deferred: held by the driver',
          deferred: { clearsAt: Date.UTC(2030, 0, 2, 3, 4, 5) },
        },
      ],
      NO_HOLDS,
      'empty-passes'
    );
    add(
      'DEFERRED: whatever the detail says, the instant and the `pins when` line are printed',
      when.out.some(
        (l) =>
          l.startsWith(`  deferred    ${DEFERRED}:`) &&
          l.includes('2030-01-02T03:04:05.000Z') &&
          l.includes(`npm run pins -- when ${DEFERRED}`)
      ),
      when.out.join('\n')
    );

    // An unrenderable instant (NaN, or past the Date range) must not make the report itself throw.
    const bad = (at: number): string[] | null => {
      try {
        return verdict(
          { judged: [], byFamily: [], noSource: [] },
          [
            {
              id: DEFERRED,
              state: 'deferred',
              current: '1.0.0',
              detail: '1.0.0 -> 1.0.1 deferred: held by the driver',
              deferred: { clearsAt: at },
            },
          ],
          NO_HOLDS,
          'empty-passes'
        ).out;
      } catch {
        return null;
      }
    };
    const badOut = [Number.NaN, 8.64e15 + 1].map(bad);
    add(
      'DEFERRED: an unrenderable instant still prints the leaf and its `pins when` line',
      badOut.every(
        (o) =>
          o?.some(
            (l) =>
              l.includes(`npm run pins -- when ${DEFERRED}`) && !l.includes('clears the window')
          ) === true
      ),
      JSON.stringify(badOut)
    );

    const empty = verdict({ judged: [], byFamily: [], noSource: [] }, [], NO_HOLDS);
    add('VACUITY: a run that judged no leaf is red', empty.rc === 1);

    // ---- version lines (plan #ef324e18): a line is the first `depth` parts, end to end through viewOf and the fixture's `lines` rows ----
    registerDrivers({ docker: lineStub() });
    const linesRoot = fixtureRoot([LINE_AGED, LINE_YOUNG, SAME_LINE, ZERO]);
    roots.push(linesRoot);
    const fixtureLines = loadRegistry(path.join(linesRoot, '.ci/config/pins.json')).lines;
    const rowDepth = (k: string): number | undefined =>
      Object.hasOwn(fixtureLines, k) ? fixtureLines[k].depth : undefined;
    add(
      'LINES fixture: the docker leaves carry their real rows (python 2, alpine 2, node 1) and the toolchain leaf none',
      rowDepth('dockerhub:python') === 2 &&
        rowDepth('dockerhub:alpine') === 2 &&
        rowDepth('dockerhub:node') === 1 &&
        Object.keys(fixtureLines).length === 3,
      JSON.stringify(fixtureLines)
    );
    const ln = await run(undefined, linesRoot);
    const lnErr = (id: string) => ln.err.filter((l) => l.startsWith(`  ${id} `));
    add(
      `LINES red: python 3.9 below a 3.10 line first seen ${PAST} days ago is aged, naming the line`,
      lnErr(LINE_AGED).some(
        (l) => l.includes('aged, python:3.10-slim (line 3.10)') && l.includes(`${PAST} day(s) ago`)
      ),
      ln.all
    );
    add(
      'LINES red: otel 0.111 below 0.166 with no `lines` row is aged by the 0.x rule, naming the line',
      lnErr(ZERO).some((l) => l.includes('(line 0.166)') && l.includes('aged')),
      ln.all
    );
    add(
      `LINES control: alpine 3.23 below a 3.24 line ${UNDER} days old is printed as young and passes`,
      ln.out.some(
        (l) =>
          l.startsWith(`  new major   ${LINE_YOUNG}: alpine:3.24 (line 3.24)`) &&
          l.includes('red from')
      ) && lnErr(LINE_YOUNG).length === 0,
      ln.all
    );
    add(
      'LINES control: node 26.1 to 26.2 (depth 1) dated 400 days ago is a plain bump inside line 26: no line, no major only, never aged, deferred by the window',
      ln.out.some((l) => l.startsWith(`  deferred    ${SAME_LINE}:`)) &&
        !ln.all.includes(`major only  ${SAME_LINE}`) &&
        !ln.all.includes(`new major   ${SAME_LINE}`) &&
        lnErr(SAME_LINE).length === 0,
      ln.all
    );
    add('LINES: the run with an aged 3.10 and an aged 0.166 line is red', ln.rc === 1, ln.all);
    registerDrivers({ docker: lineStub({ [LINE_AGED]: UNDER }) });
    registerDrivers({
      toolchain: {
        ...stubDriver(),
        inspect: (e, c) =>
          e.id === ZERO
            ? Promise.resolve({
                current: 'otel/opentelemetry-collector-contrib:0.166.0',
                releases: [],
              })
            : stubDriver().inspect(e, c),
      },
    });
    const lnGreen = await run(undefined, linesRoot);
    add(
      `LINES control: the same python line at ${UNDER} days and otel bumped is green, counting the never-aged leaf`,
      lnGreen.rc === 0 &&
        lnGreen.out.some((l) => l.includes('2 major only (0 on their own line, never aged)')) &&
        lnGreen.out.some((l) =>
          l.startsWith(`  new major   ${LINE_AGED}: python:3.10-slim (line 3.10)`)
        ),
      lnGreen.all
    );
    registerDrivers({ docker: lineStub(), toolchain: stubDriver() });

    // A dockerhub leaf with no `lines` row is red, naming the row to add (registry.ts lineRowProblems).
    const rowless = fixtureRoot([LINE_YOUNG], {}, ['dockerhub:alpine']);
    roots.push(rowless);
    const rl = await run(undefined, rowless);
    add(
      'LINES: a docker leaf with no `lines` row is red, naming the row "dockerhub:alpine"',
      rl.rc === 1 &&
        rl.err.some((l) =>
          l.includes(`${LINE_YOUNG}: a dockerhub leaf needs a row "dockerhub:alpine"`)
        ),
      rl.all
    );

    // ---- a pins transaction's scope (worklist #2144097d): only a finding about a pin the transaction moves or holds is red ----
    const outsideOf = (r: { out: string[] }, id: string) =>
      r.out.some((l) => l.startsWith(`  outside this transaction: ${id}: `));
    const scopedGreen = await run(undefined, root, new Set([DEFERRED]));
    add(
      'SCOPE: a stale and an unreachable pin outside the transaction do not refuse it, and both are printed as outside',
      scopedGreen.rc === 0 &&
        outsideOf(scopedGreen, STALE) &&
        outsideOf(scopedGreen, DOWN) &&
        scopedGreen.err.length === 0 &&
        scopedGreen.outside?.length === 2,
      scopedGreen.all
    );
    const scopedRed = await run(undefined, root, new Set([STALE]));
    add(
      'SCOPE (control): a stale pin inside the transaction is still red with its fix line, the unreachable one outside it printed',
      scopedRed.rc === 1 &&
        scopedRed.err.includes(`  fix: npm run pins -- bump ${STALE}`) &&
        !scopedRed.err.some((l) => l.includes(DOWN)) &&
        outsideOf(scopedRed, DOWN),
      scopedRed.all
    );
    const scopedMajor = await run(undefined, majorsRoot, new Set([HELD, YOUNG]));
    add(
      'SCOPE: aged and undatable majors outside the transaction are printed as outside, and a held one inside it passes',
      scopedMajor.rc === 0 &&
        outsideOf(scopedMajor, AGED) &&
        outsideOf(scopedMajor, UNDATED) &&
        outsideOf(scopedMajor, LAZY_HOLD),
      scopedMajor.all
    );
    const scopedMajorRed = await run(undefined, majorsRoot, new Set([AGED]));
    add(
      'SCOPE (control): an aged major inside the transaction is red',
      scopedMajorRed.rc === 1 && scopedMajorRed.err.some((l) => l.startsWith(`  ${AGED} `)),
      scopedMajorRed.all
    );
    const scopedDead = await run(undefined, dead, new Set([YOUNG]));
    add(
      'SCOPE: a dead hold line no pin of the transaction answers to is printed as outside, not red',
      scopedDead.rc === 0 &&
        scopedDead.out.some(
          (l) => l.startsWith('  outside this transaction: hold file: ') && l.includes('not-a-pin')
        ),
      scopedDead.all
    );
    const scopedTypo = await run(undefined, root, new Set(['toolchain:no-such-pin']));
    add(
      'SCOPE: a scope naming a pin the registry does not hold is red, naming it',
      scopedTypo.rc === 1 && scopedTypo.err.some((l) => l.includes('toolchain:no-such-pin')),
      scopedTypo.all
    );
    add(
      'SCOPE: the variable unset judges every pin; set and empty judges none of them red, comma list split and trimmed',
      scopeOf({}) === null &&
        scopeOf({ [SCOPE_ENV]: '' })?.size === 0 &&
        [...(scopeOf({ [SCOPE_ENV]: ' a:x, b:y ,' }) ?? [])].join('|') === 'a:x|b:y'
    );

    // Each mutant disables one property; the case that relies on it must then fail.
    const mjRun = async (m: Mutant) => run(m, majorsRoot);
    const caseFor: Record<Mutant, () => Promise<boolean>> = {
      'no-compare': async () =>
        (await run('no-compare')).err.some((l) => l.includes(`bump ${STALE}`)),
      'unknown-is-fine': async () =>
        (await run('unknown-is-fine')).err.some((l) => l.startsWith(`  ${DOWN} `)),
      'outage-unnamed': async () =>
        (await run('outage-unnamed')).keys.includes(findingKey('outage', DOWN)),
      'empty-passes': async () =>
        verdict({ judged: [], byFamily: [], noSource: [] }, [], NO_HOLDS, 'empty-passes').rc === 1,
      'majors-never-red': async () =>
        (await mjRun('majors-never-red')).err.some((l) => l.startsWith(`  ${AGED} `)),
      'no-major-age': async () =>
        !(await mjRun('no-major-age')).err.some((l) => l.startsWith(`  ${YOUNG} `)),
      'undatable-is-young': async () =>
        (await mjRun('undatable-is-young')).err.some((l) => l.startsWith(`  ${UNDATED} `)),
      'ignore-holds': async () =>
        !(await mjRun('ignore-holds')).err.some((l) => l.startsWith(`  ${HELD} `)),
      'undated-hold-excuses': async () =>
        (await mjRun('undated-hold-excuses')).err.some((l) => l.startsWith(`  ${LAZY_HOLD} `)),
      'expired-excuses': async () =>
        (await run('expired-excuses', todayRoot)).err.some((l) => l.startsWith(`  ${HELD} `)),
      'no-hold-liveness': async () =>
        (await run('no-hold-liveness', dead)).err.some((l) => l.includes('holds not-a-pin')),
      'first-number-only': async () =>
        (await run('first-number-only', linesRoot)).err.some((l) =>
          l.startsWith(`  ${LINE_AGED} `)
        ),
      'zero-is-major': async () =>
        (await run('zero-is-major', linesRoot)).err.some((l) => l.startsWith(`  ${ZERO} `)),
      'no-line-rows': async () =>
        (await run('no-line-rows', rowless)).err.some((l) =>
          l.includes('needs a row "dockerhub:alpine"')
        ),
      'scope-ignored': async () => (await run('scope-ignored', root, new Set([DEFERRED]))).rc === 0,
      'scope-hides-all': async () =>
        (await run('scope-hides-all', root, new Set([STALE]))).rc === 1,
      'scope-silent': async () =>
        outsideOf(await run('scope-silent', root, new Set([DEFERRED])), STALE),
      'no-blocker-check': async () =>
        (await run('no-blocker-check', reasonless)).err.some((l) =>
          l.includes('without an acceptable BLOCKER reason')
        ),
    };
    for (const m of MUTANTS)
      add(
        `MUTANT ${m}: the case relying on it goes green, so the control tests that property`,
        !(await caseFor[m]()),
        'the case still caught the defect with its property disabled'
      );
    // THE MSYS2 INDEX DATE (plan K5, #b4dcee99). packages.msys2.org dates a package by its BUILD; the package reaches the index days later. The window runs from first sight in the index, so a late-indexed package is deferred, never aged by its build day.
    const msysWindow = getMinReleaseAgeMs(path.join(root, '.ci/config/release-age.json'));
    const msysAt = (build: string, pkg: string, ledgerRoot: string, now: string) =>
      msys2Versions(
        stubUpstream({
          [`https://packages.msys2.org/api/search?query=${pkg}&qtype=binpkg`]: {
            results: {
              exact: {
                name: pkg,
                version: '1.6.0-1',
                build_date: Date.parse(build) / 1000,
                repos: ['msys'],
              },
            },
          },
        }),
        pkg,
        pkg,
        { ledger: fileLedger(ledgerRoot), nowMs: Date.parse(now) }
      ).then((l) => l[0]?.publishedMs ?? null);
    const NOW_MSYS = '2026-11-28T12:00:00Z';
    // A machine with history: the ledger file exists (empty), so a version it never saw is first seen now.
    const ledgerA = fs.mkdtempSync(path.join(os.tmpdir(), 'msys2-seen-'));
    roots.push(ledgerA);
    fs.mkdirSync(path.join(ledgerA, '.ci/cache/pins'), { recursive: true });
    fs.writeFileSync(path.join(ledgerA, '.ci/cache/pins/first-seen.json'), '{}\n');
    const late = await msysAt('2026-11-24T11:57:05Z', 'libzstd', ledgerA, NOW_MSYS);
    add(
      'msys2: a package built 2026-11-24 and first seen in the index 2026-11-28 is still inside the window (deferred, not stale)',
      late !== null &&
        isWithinFreshnessWindow(late, Date.parse(NOW_MSYS), msysWindow) &&
        !isWithinFreshnessWindow(
          Date.parse('2026-11-24T11:57:05Z'),
          Date.parse(NOW_MSYS),
          msysWindow
        ),
      `publishedMs ${late === null ? 'null' : new Date(late).toISOString()}`
    );
    const sameDay = await msysAt(
      '2026-11-24T11:57:05Z',
      'libzstd',
      ledgerA,
      '2026-11-30T12:00:00Z'
    );
    add(
      'msys2: the first sight is recorded once and ages from that day two days on (stale past the window)',
      sameDay === late &&
        sameDay !== null &&
        !isWithinFreshnessWindow(sameDay, Date.parse('2026-11-30T12:00:00Z'), msysWindow),
      `publishedMs ${sameDay === null ? 'null' : new Date(sameDay).toISOString()}`
    );
    // Review 10b1d669.1: a fresh checkout (no ledger file, every CI run) has no history, so the version ages from its build date plus the lag of the index, and a stale msys2 pin still fails there.
    const ledgerFresh = fs.mkdtempSync(path.join(os.tmpdir(), 'msys2-seen-'));
    roots.push(ledgerFresh);
    const freshNow = Date.parse('2026-11-30T12:00:00Z');
    const fresh = await msysAt('2026-11-24T11:57:05Z', 'libzstd', ledgerFresh, NOW_MSYS);
    add(
      'msys2 (control): with no ledger file (a fresh CI checkout) a version ages from its build date plus the lag, so a package built past both is stale',
      fresh === Date.parse('2026-11-24T11:57:05Z') + INDEX_LAG_MS &&
        !isWithinFreshnessWindow(fresh, freshNow, msysWindow),
      `publishedMs ${fresh === null ? 'null' : new Date(fresh).toISOString()}`
    );
    add(
      'msys2 (control): a fresh checkout demands no version that a checkout with history still defers',
      fresh !== null &&
        isWithinFreshnessWindow(fresh, Date.parse(NOW_MSYS), msysWindow) &&
        late !== null &&
        fresh <= late,
      `fresh ${fresh}, with history ${late}`
    );
    // Review 003fe02e.1: two unseen versions in ONE fresh run both age by their build date and the lag; the first record() creating the file must not hand the second a history.
    const ledgerTwo = fs.mkdtempSync(path.join(os.tmpdir(), 'msys2-seen-'));
    roots.push(ledgerTwo);
    const shared = fileLedger(ledgerTwo);
    const firstKey = indexedAtMs(
      shared,
      'msys2:a@1',
      Date.parse('2026-11-20T00:00:00Z'),
      Date.parse(NOW_MSYS)
    );
    const secondKey = indexedAtMs(
      shared,
      'msys2:b@1',
      Date.parse('2026-11-21T00:00:00Z'),
      Date.parse(NOW_MSYS)
    );
    add(
      'msys2 (control): in one fresh run every unseen version ages by its build date, not only the first',
      firstKey === Date.parse('2026-11-20T00:00:00Z') + INDEX_LAG_MS &&
        secondKey === Date.parse('2026-11-21T00:00:00Z') + INDEX_LAG_MS,
      `first ${firstKey}, second ${secondKey}`
    );
    // One package, one publish date: the first run on a fresh checkout ages by the build date and records its sight; a second run on the same checkout must read the same date, not the day of the first run (the old code recorded `now`, so the second run dated libopenssl 2026-12-06 where the first said 2026-12-04).
    const ledgerRerun = fs.mkdtempSync(path.join(os.tmpdir(), 'msys2-seen-'));
    roots.push(ledgerRerun);
    const rerunBuild = '2026-11-24T11:57:05Z';
    const firstRun = await msysAt(rerunBuild, 'libzstd', ledgerRerun, '2026-11-28T12:00:00Z');
    const secondRun = await msysAt(rerunBuild, 'libzstd', ledgerRerun, '2026-11-29T12:00:00Z');
    add(
      'msys2 (control): a rerun on the same checkout dates the package as the first run did (one package, one publish date)',
      firstRun === Date.parse(rerunBuild) + INDEX_LAG_MS && secondRun === firstRun,
      `first ${firstRun}, second ${secondRun}`
    );
    // An entry of before the lag held the build date.
    const ledgerOld = fs.mkdtempSync(path.join(os.tmpdir(), 'msys2-seen-'));
    roots.push(ledgerOld);
    fileLedger(ledgerOld).record('msys2:libzstd@1.6.0-1', Date.parse(rerunBuild));
    const converted = await msysAt(rerunBuild, 'libzstd', ledgerOld, NOW_MSYS);
    add(
      'msys2 (control): a recorded sight that is the build date counts the lag as well',
      converted === Date.parse(rerunBuild) + INDEX_LAG_MS,
      `publishedMs ${converted}`
    );
    const ledgerB = fs.mkdtempSync(path.join(os.tmpdir(), 'msys2-seen-'));
    roots.push(ledgerB);
    fs.mkdirSync(path.join(ledgerB, '.ci/cache/pins'), { recursive: true });
    fs.writeFileSync(
      path.join(ledgerB, '.ci/cache/pins/first-seen.json'),
      JSON.stringify({ 'msys2:libzstd@1.6.0-1': '2026-11-20T00:00:00.000Z' })
    );
    const old = await msysAt('2026-11-24T11:57:05Z', 'libzstd', ledgerB, NOW_MSYS);
    add(
      'msys2 (control): a package first seen in the index before the window and built after it ages from its build day, so it is stale',
      old === Date.parse('2026-11-24T11:57:05Z') &&
        !isWithinFreshnessWindow(old, Date.parse(NOW_MSYS), msysWindow),
      `publishedMs ${old === null ? 'null' : new Date(old).toISOString()}`
    );
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'msys2-seen-'));
    roots.push(home);
    computerLedger({ HOME: home }).record('msys2:x@1', 1000);
    add(
      'the ledger of the computer lies in the home folder, so a second checkout reads what the first has seen',
      computerLedger({ HOME: home }).get('msys2:x@1') === 1000 &&
        fs.existsSync(path.join(home, '.cache/rediacc/pins/first-seen.json')),
      home
    );
    // THE DOCKER HUB READ PATH. Production docker pins read through the shared reader (scripts/lib/docker-hub.ts, whose own controls run in check:ci-docker-image-freshness). Both directions: an answer reaches the driver, and a 429 reaches it as NotCompared.
    const hubUrl = 'https://hub.test/v2/repositories/library/node/tags/26-slim';
    const fakeFetch =
      (status: number, sent: string[]): typeof fetch =>
      async (input) => {
        sent.push(String(input));
        return new Response(status === 200 ? '{"digest":"x"}' : '', { status });
      };
    const okSent: string[] = [];
    const okDeps = hubDeps(root, () =>
      createHubReader({
        origin: 'https://hub.test',
        fetch: fakeFetch(200, okSent),
        cacheDir: null,
        credentials: null,
      })
    );
    const answered = (await okDeps.json(hubUrl, 'node')) as { digest?: string };
    add(
      'read path: a docker pin reads Docker Hub through the shared reader, and its answer reaches the driver',
      answered.digest === 'x' && okSent.join() === hubUrl,
      okSent.join()
    );
    const limitedDeps = hubDeps(root, () =>
      createHubReader({
        origin: 'https://hub.test',
        fetch: fakeFetch(429, []),
        cacheDir: null,
        credentials: null,
        waitBudgetMs: 0,
      })
    );
    const refused = await limitedDeps.json(hubUrl, 'node').then(
      () => 'answered',
      (e: Error) => `${e.name}: ${e.message}`
    );
    add(
      'read path (control): a 429 reaches the driver as NotCompared naming the 429, so the pin reads not compared, never current',
      refused.includes('HTTP 429') && refused !== 'answered',
      refused
    );
    add(
      'read path: a plan reads its digest past the cache (jsonFresh is wired)',
      typeof okDeps.jsonFresh === 'function'
    );
  } finally {
    for (const r of roots) fs.rmSync(r, { recursive: true, force: true });
  }
  return summarizeControls(cases);
}

/** The transaction scope PINS_TXN_SCOPE names: null when the variable is unset (every pin is judged), an empty set when it names none. Pure. */
function scopeOf(env: NodeJS.ProcessEnv): ReadonlySet<string> | null {
  const raw = env[SCOPE_ENV];
  if (raw === undefined) return null;
  return new Set(
    raw
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x !== '')
  );
}

// ---- test seams -----------------------------------------------------------------------------

/**
 * THE TEST SEAMS (PLAN-tooling-code-reduction.md CR4b). The devcontainer and real-provider pins were judged by
 * two family gates of their own (retired in CR4c), each driven offline by its own seams; these three let
 * `.ci/rediacc_ci/tests/gates/test_gate_pin_freshness_families.py` drive this gate over the same cases:
 *   PIN_FRESHNESS_ROOT      a fixture tree judged INSTEAD of the console (its .ci/config/pins.json, the files its sites
 *                           read, its hold files, release-age.json and the major grace)
 *   PIN_FRESHNESS_API_BASE  another GitHub API base, a stub HTTP server, so the request, the status handling and the retry
 *                           are the real askUpstream path; the token is never sent to it (githubAsker)
 *   PIN_FRESHNESS_FIXTURE   an UpstreamFixture file (scripts/lib/upstream.ts): release and tag lists per repository and
 *                           go.mod texts per `<module>@<version>`, read INSTEAD of the network; the go.mod reads come from
 *                           it under the API base too
 * A seamed run registers the devcontainer and real-provider drivers alone, over the stub or the fixture, so no leaf of
 * the fixture reaches the network: a leaf of any other driver reads as not compared, and any host other than
 * api.github.com and a go.mod read is refused by name.
 *
 * A PLANTED SEAM CANNOT TURN A REAL RUN GREEN: the seams are honoured only with PIN_FRESHNESS_TEST=1, and set without it
 * they are a refusal (rc 1), as REDIACC_GATE_CLOCK is. A seamed run prints the seams on its first line.
 */
export const SEAM_ENV = {
  root: 'PIN_FRESHNESS_ROOT',
  apiBase: 'PIN_FRESHNESS_API_BASE',
  fixture: 'PIN_FRESHNESS_FIXTURE',
  marker: 'PIN_FRESHNESS_TEST',
} as const;

interface Seams {
  root: string;
  apiBase: string | null;
  fixture: UpstreamFixture | null;
  /** The NOTE line a seamed run prints first. */
  note: string;
}

/** The seams `env` sets: null when none is set; throws a refusal when they are set without the marker or without an upstream. */
export function seamsOf(
  env: NodeJS.ProcessEnv,
  readFile: (p: string) => string = (p) => fs.readFileSync(p, 'utf8')
): Seams | null {
  const val = (k: string): string => (env[k] ?? '').trim();
  const set = [SEAM_ENV.root, SEAM_ENV.apiBase, SEAM_ENV.fixture].filter((k) => val(k) !== '');
  if (set.length === 0) return null;
  if (val(SEAM_ENV.marker) !== '1')
    throw new Error(
      `${set.join(', ')} set outside a test harness (${SEAM_ENV.marker}=1 is not set), so this run would judge a fixture or a stub and its green would say nothing about the tree. Unset ${set.length > 1 ? 'them' : 'it'}; only the gate's pytest plants the seams.`
    );
  if (val(SEAM_ENV.apiBase) === '' && val(SEAM_ENV.fixture) === '')
    throw new Error(
      `${SEAM_ENV.root} is set with neither ${SEAM_ENV.apiBase} nor ${SEAM_ENV.fixture}, so the drivers would ask the real network about a fixture tree. Set one of them.`
    );
  const fixtureFile = val(SEAM_ENV.fixture);
  return {
    root: val(SEAM_ENV.root) === '' ? REPO_ROOT : path.resolve(val(SEAM_ENV.root)),
    apiBase: val(SEAM_ENV.apiBase) || null,
    fixture: fixtureFile === '' ? null : readUpstreamFixture(readFile(fixtureFile), fixtureFile),
    note: `  NOTE: test seams set (${set.map((k) => `${k}=${val(k)}`).join(', ')}); this verdict is about the fixture, not the tree.`,
  };
}

/** The drivers a seamed run registers: devcontainer and real-provider over the stub or the fixture, and no other. */
function seamedDrivers(seams: Seams): Parameters<typeof registerDrivers>[0] {
  const fixture = seams.fixture ?? { releases: {}, tags: {}, gomod: {} };
  const github =
    seams.apiBase !== null
      ? githubAsker('rediacc-pin-freshness', seams.apiBase)
      : fixtureGithub(fixture);
  const ghBase = gh('');
  const refused = (url: string, why: string): NotCompared => {
    const u = new URL(url);
    return NotCompared.absentFromFixture(`${u.host}${u.pathname} (${why})`);
  };
  const up: Upstream = {
    json: (url, who) =>
      url.startsWith(`${ghBase}/`)
        ? github(url.slice(ghBase.length), who)
        : Promise.reject(refused(url, 'a seamed run asks api.github.com through the seam alone')),
    text: (url) => {
      const key = Object.keys(fixture.gomod).find((k) => {
        const at = k.lastIndexOf('@');
        return at > 0 && goModUrl(k.slice(0, at), k.slice(at + 1)) === url;
      });
      return key === undefined
        ? Promise.reject(refused(url, 'no go.mod for it in the fixture'))
        : Promise.resolve(fixture.gomod[key]);
    },
    lastModified: () => Promise.resolve(null),
  };
  return {
    devcontainer: createDevcontainerDriver(up),
    'real-provider': realProviderDriver((root) => ({ ...realDeps(root), github })),
  };
}

async function main(): Promise<number> {
  if (process.argv.includes('--selftest')) return selftest();
  let seams: Seams | null;
  try {
    seams = seamsOf(process.env);
  } catch (err) {
    console.error(`✗ ${(err as Error).message}`);
    emitFinding(findingKey('setup', 'seam-refused'));
    return 1;
  }
  registerDrivers(recording(seams === null ? realDrivers() : seamedDrivers(seams)));
  if (seams !== null) console.log(seams.note);
  const r = await check(seams?.root ?? REPO_ROOT, undefined, gateNowMs(), scopeOf(process.env));
  for (const l of r.out) console.log(l);
  const outsideFile = process.env[OUTSIDE_ENV];
  if (outsideFile && r.outside && r.outside.length > 0)
    // tree-write: safe the append goes to the file PINS_TXN_OUTSIDE names, which only the pins transaction sets (txn.ts), to outside.txt in its journal under .ci/cache/pins (gitignored cache, never tracked tree); an unset variable writes nothing, and a caller that points it elsewhere owns that path
    fs.appendFileSync(outsideFile, r.outside.map((l) => `check:ci-pin-freshness: ${l}\n`).join(''));
  // The app templates' references that name no version are no leaf (scripts/lib/pins/templates.ts), so nothing above judges them; they are named on every run instead of passing in silence. A seamed run judges a fixture, which holds no template and reads no Docker Hub.
  if (seams === null) {
    const { unpinned } = scanTemplates(readTemplateFiles(REPO_ROOT));
    console.log(
      `  unpinned app template image(s), no version to compare (${unpinned.length}): ${unpinned.map(({ img, why }) => `${img.file}:${img.line} ${img.ref} (${why})`).join('; ') || 'none'}`
    );
    console.log(`  ${hubReader().summary()}`);
    const note = hubReader().credentialNote();
    if (note) console.log(`  ! ${note}`);
  }
  for (const l of r.err) console.error(l);
  for (const key of r.keys) emitFinding(key);
  return r.rc;
}

if (isEntryPoint(import.meta.filename)) {
  process.exit(await main());
}
