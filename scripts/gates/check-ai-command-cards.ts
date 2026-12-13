#!/usr/bin/env tsx
/**
 * check:ci-ai-command-cards -- every proxy-capable command has a reviewed knowledge card
 * (agent/plans/PLAN-sma-command-knowledge.md CK3).
 *
 * WHY THIS EXISTS. The chat model picks a command from the card text packages/ai-knowledge holds, one card per
 * proxy-capable leaf of the CLI contract. A leaf with no card is a command the small model cannot find, a card with
 * four questions or an over-long `aiDescription` retrieves badly, a card whose source code moved is a claim nobody
 * re-read, and a hand-written `descriptionOverride` beside a card is a second description that drifts from it.
 *
 * WHAT IT CHECKS, each a red on its own:
 *   1. COVERAGE. Every leaf of packages/shared/src/cli-contract/data/contract.json with `proxyCapable` and no
 *      subcommands has a card under packages/ai-knowledge/cards/<domain>.json, or sits in the shrink-only baseline
 *      .ci/config/ai-command-cards-baseline.json (`missing`).
 *   2. SHAPE. Every card parses under the card schema (5 to 8 questions, `aiDescription` under the cap, a review
 *      stamp with a non-empty `sourceHash`, no em dash), is filed under the domain of its first path word and names
 *      a proxy-capable leaf.
 *   3. NO OVERRIDE. A command with a card has no `mcp.descriptionOverride` in packages/cli/src/config/command-metadata.ts.
 *   4. SOURCES. `review.sourceHash` equals the hash of the card's source files (sha256 over `file`, NUL, content,
 *      NUL, the files sorted and unique; a stored value of at least 12 hex characters may be the prefix). The content
 *      is packages/ai-knowledge/src/source-hash.ts `normalizeSource`: the order of the leading import block does not
 *      count (an import sort changes no command), the import set and every other byte do. A moved
 *      source is stale until the card is re-reviewed, or listed in .ci/config/ai-command-cards-stale.json
 *      (`stale`, shrink-only).
 *   5. REVERSIBILITY. A `notFor.use` may not point from a command of a lower class to a higher one (severity
 *      none < caution < destructive, until PLAN-sma-guardrails GR7 supplies the reversibility class) unless the
 *      card's `review.human` is true, and it must name a leaf of the contract.
 *   6. NOT VACUOUS. No card file, or a contract with no proxy-capable leaf, is a red, so a mis-set root never
 *      reads as a pass.
 *
 * BASELINES. Both are SHRINK-ONLY: a listed key that now has a card (missing) or a matching hash (stale), or that no
 * longer names a leaf, is STALE and red until `--write-baseline` drops it. `--write-baseline` removes entries only
 * and refuses to add one: a new gap is fixed (write the card, re-stamp the hash), never listed.
 *
 * Usage:
 *   npx tsx scripts/gates/check-ai-command-cards.ts [--selftest] [--write-baseline]
 *   AI_COMMAND_CARDS_ROOT=<dir>   read the repository's files from a mirror (the control harness's seam)
 *
 * ---- gate ----
 * step: AI command cards cover every proxy-capable command
 * needs: node
 * lane: quality-code
 * selftest: true
 * why: the chat model finds a command through its card; a missing card, a thin question list, a moved source hash or a
 *      duplicate description override is a command the small model cannot pick or picks on a stale claim
 * ---- end gate ----
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { normalizeSource } from '../../packages/ai-knowledge/src/source-hash.js';
import { verdictRc } from '../lib/controls.js';
import {
  baselineAdditions,
  renderRefusal,
  writeBaselineVerdict,
} from '../lib/shrink-only-baseline.js';

type Severity = 'none' | 'caution' | 'destructive';
const RANK: Record<Severity, number> = { none: 0, caution: 1, destructive: 2 };

interface Leaf {
  pathKey: string;
  severity: Severity;
}
interface CardLike {
  notFor: { use: string; when: string }[];
  sources: { file: string; symbol: string }[];
  review: { sourceHash: string; human?: boolean };
}
interface Input {
  leaves: Leaf[];
  /** Every pathKey of the contract, leaf or not, for the `notFor` target check. */
  allKeys: Set<string>;
  /** Every LEAF of the contract (proxy-capable or not) with its severity, the only valid `notFor` targets. */
  contractLeaves: Map<string, Severity>;
  cards: Map<string, CardLike>;
  /** Filing and schema problems found while loading, already worded. */
  loadProblems: string[];
  cardFileCount: number;
  overrides: Set<string>;
  /** Commands excused from NO OVERRIDE until CK9 (defaults to OVERRIDE_EXEMPT_UNTIL_CK9). */
  overrideExempt?: readonly string[];
  hashOf: (card: CardLike) => string | null;
  missingBaseline: string[];
  staleBaseline: string[];
}
interface Verdict {
  problems: string[];
  /** Baseline entries that no longer excuse anything. */
  drainMissing: string[];
  drainStale: string[];
}

const MIN_PREFIX = 12;

/**
 * BLOCKER: these commands carry a card AND a hand-written `mcp.descriptionOverride` in command-metadata.ts. The cards
 * landed (CK6) before the override is deleted: PLAN-sma-command-knowledge.md CK9 deletes `descriptionOverride` from
 * command-metadata.ts and the tool builder and joins the card text instead, so until CK9 the override is the live
 * tool text and removing it here would change what the model reads. Each entry is named, printed on every run, and
 * LIVENESS-checked: an entry whose override is gone is a red until it is deleted from this list. A command NOT in
 * this list that has a card and an override is still a NO OVERRIDE red. The list only shrinks.
 */
export const OVERRIDE_EXEMPT_UNTIL_CK9: readonly string[] = [
  'config reconcile',
  'legal credits',
  'machine infra show',
  'machine scan-keys',
  'machine setup',
  'machine status',
  'provider list',
  'repo admin fsck',
  'repo checkout',
  'repo commit',
  'repo down',
  'repo fork',
  'repo gc',
  'repo merge',
  'repo migrate',
  'repo push',
  'repo up',
];

export function evaluate(inp: Input): Verdict {
  const problems: string[] = [...inp.loadProblems];
  const leafKeys = new Set(inp.leaves.map((l) => l.pathKey));
  const severity = new Map(inp.leaves.map((l) => [l.pathKey, l.severity] as const));
  const missingBase = new Set(inp.missingBaseline);
  const staleBase = new Set(inp.staleBaseline);
  const exemptList = inp.overrideExempt ?? OVERRIDE_EXEMPT_UNTIL_CK9;
  const exempt = new Set(exemptList);
  for (const key of exemptList) {
    if (!inp.overrides.has(key) || !inp.cards.has(key)) {
      problems.push(
        `STALE exemption: "${key}" no longer has both a card and an override; delete it from OVERRIDE_EXEMPT_UNTIL_CK9`
      );
    }
  }

  if (inp.cardFileCount === 0)
    problems.push('NOT VACUOUS: no card file was found under packages/ai-knowledge/cards');
  if (inp.leaves.length === 0) problems.push('NOT VACUOUS: the contract has no proxy-capable leaf');

  const drainMissing: string[] = [];
  for (const key of inp.missingBaseline) {
    if (!leafKeys.has(key)) {
      problems.push(
        `STALE baseline: missing entry "${key}" is not a proxy-capable leaf; run --write-baseline`
      );
      drainMissing.push(key);
    } else if (inp.cards.has(key)) {
      problems.push(`STALE baseline: "${key}" now has a card; run --write-baseline`);
      drainMissing.push(key);
    }
  }
  for (const leaf of inp.leaves) {
    if (!inp.cards.has(leaf.pathKey) && !missingBase.has(leaf.pathKey)) {
      problems.push(
        `COVERAGE: "${leaf.pathKey}" is proxy-capable and has no card (write one; the baseline never grows)`
      );
    }
  }

  const drainStale: string[] = [];
  const staleSeen = new Set<string>();
  for (const [key, card] of inp.cards) {
    if (!leafKeys.has(key)) {
      problems.push(`SHAPE: card "${key}" does not name a proxy-capable command of the contract`);
      continue;
    }
    if (inp.overrides.has(key) && !exempt.has(key)) {
      problems.push(
        `NO OVERRIDE: "${key}" has a card and a descriptionOverride in command-metadata.ts; delete the override`
      );
    }
    const actual = inp.hashOf(card);
    const stored = card.review.sourceHash;
    const ok =
      actual !== null &&
      (stored === actual || (stored.length >= MIN_PREFIX && actual.startsWith(stored)));
    if (!ok) {
      staleSeen.add(key);
      if (!staleBase.has(key)) {
        problems.push(
          `SOURCES: card "${key}" review.sourceHash does not match its source files${actual === null ? ' (a source file is missing)' : ` (now ${actual.slice(0, 16)})`}; re-review and re-stamp`
        );
      }
    }
    const fromSev = severity.get(key);
    if (fromSev === undefined || !(fromSev in RANK)) {
      problems.push(
        `SHAPE: card "${key}" has an unknown severity in the contract; a class is never defaulted to none`
      );
      continue;
    }
    const from = RANK[fromSev];
    for (const nf of card.notFor) {
      if (!inp.allKeys.has(nf.use)) {
        problems.push(
          `SHAPE: card "${key}" notFor.use "${nf.use}" is not a command of the contract`
        );
        continue;
      }
      if (!inp.contractLeaves.has(nf.use)) {
        problems.push(
          `SHAPE: card "${key}" notFor.use "${nf.use}" is not a leaf of the contract (a group has no class; name a leaf)`
        );
        continue;
      }
      const toSev = inp.contractLeaves.get(nf.use);
      if (toSev === undefined || !(toSev in RANK)) {
        problems.push(
          `SHAPE: card "${key}" notFor.use "${nf.use}" has an unknown severity in the contract; a class is never defaulted to none`
        );
        continue;
      }
      if (RANK[toSev] > from && card.review.human !== true) {
        problems.push(
          `REVERSIBILITY: card "${key}" points to the higher-class "${nf.use}" without review.human`
        );
      }
    }
  }
  for (const key of inp.staleBaseline) {
    if (!inp.cards.has(key) || !staleSeen.has(key)) {
      problems.push(
        `STALE baseline: stale entry "${key}" no longer needs listing; run --write-baseline`
      );
      drainStale.push(key);
    }
  }
  return { problems, drainMissing, drainStale };
}

// ---------------------------------------------------------------- real inputs

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.AI_COMMAND_CARDS_ROOT ?? path.resolve(HERE, '..', '..');
const CONTRACT = 'packages/shared/src/cli-contract/data/contract.json';
const CARDS_DIR = 'packages/ai-knowledge/cards';
const METADATA = 'packages/cli/src/config/command-metadata.ts';
const MISSING_FILE = '.ci/config/ai-command-cards-baseline.json';
const STALE_FILE = '.ci/config/ai-command-cards-stale.json';

export function sourceHash(root: string, card: CardLike): string | null {
  const files = [...new Set(card.sources.map((s) => s.file))].sort();
  const h = createHash('sha256');
  for (const f of files) {
    const p = path.join(root, f);
    if (!fs.existsSync(p)) return null;
    h.update(f)
      .update('\0')
      .update(normalizeSource(f, fs.readFileSync(p, 'utf8')))
      .update('\0');
  }
  return h.digest('hex');
}

function readList(root: string, rel: string, key: string): string[] {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) return [];
  const v = JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, unknown>;
  const list = v[key];
  if (!Array.isArray(list) || list.some((x) => typeof x !== 'string')) {
    throw new Error(`${rel}: "${key}" must be an array of strings`);
  }
  return list as string[];
}

async function loadReal(root: string): Promise<Input> {
  const contract = JSON.parse(fs.readFileSync(path.join(root, CONTRACT), 'utf8')) as {
    commands: {
      pathKey: string;
      severity: Severity;
      proxyCapable: boolean;
      hasSubcommands: boolean;
    }[];
  };
  const leaves = contract.commands
    .filter((c) => c.proxyCapable && !c.hasSubcommands)
    .map((c) => ({ pathKey: c.pathKey, severity: c.severity }));
  const allKeys = new Set(contract.commands.map((c) => c.pathKey));
  const contractLeaves = new Map(
    contract.commands.filter((c) => !c.hasSubcommands).map((c) => [c.pathKey, c.severity] as const)
  );

  const { cardSchema } = (await import(
    pathToFileURL(path.join(root, 'packages/ai-knowledge/src/schema.ts')).href
  )) as typeof import('../../packages/ai-knowledge/src/schema.js');
  const dir = path.join(root, CARDS_DIR);
  const files = fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort()
    : [];
  const cards = new Map<string, CardLike>();
  const loadProblems: string[] = [];
  for (const file of files) {
    const domain = file.replace(/\.json$/, '');
    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Record<string, unknown>;
    } catch (e) {
      loadProblems.push(`SHAPE: ${file} is not valid JSON (${(e as Error).message})`);
      continue;
    }
    for (const [key, value] of Object.entries(raw)) {
      if (key.split(' ')[0] !== domain) {
        loadProblems.push(`SHAPE: card "${key}" belongs in ${key.split(' ')[0]}.json, not ${file}`);
      }
      const parsed = cardSchema.safeParse(value);
      if (!parsed.success) {
        const i = parsed.error.issues[0];
        loadProblems.push(`SHAPE: card "${key}": ${i.path.join('.') || '(card)'} ${i.message}`);
        continue;
      }
      cards.set(key, parsed.data);
    }
  }

  const overrides = new Set<string>();
  const src = fs.readFileSync(path.join(root, METADATA), 'utf8');
  const re = /^ {2}'([^']+)': \{/gm;
  const starts: { key: string; at: number }[] = [];
  for (let m = re.exec(src); m; m = re.exec(src)) starts.push({ key: m[1], at: m.index });
  starts.forEach((s, i) => {
    const body = src.slice(s.at, starts[i + 1]?.at ?? src.length);
    if (/\bdescriptionOverride\s*:/.test(body)) overrides.add(s.key);
  });

  return {
    leaves,
    allKeys,
    contractLeaves,
    cards,
    loadProblems,
    cardFileCount: files.length,
    overrides,
    hashOf: (card) => sourceHash(root, card),
    missingBaseline: readList(root, MISSING_FILE, 'missing'),
    staleBaseline: readList(root, STALE_FILE, 'stale'),
  };
}

function writeBaselines(root: string, v: Verdict, inp: Input): void {
  const next = {
    missing: inp.missingBaseline.filter((k) => !v.drainMissing.includes(k)),
    stale: inp.staleBaseline.filter((k) => !v.drainStale.includes(k)),
  };
  // The composition trap: the written sets may only be subsets of the read ones, decided by the shared guard.
  const verdict = writeBaselineVerdict({
    baselineExists: true,
    firstSeedFlag: false,
    additions: [
      ...baselineAdditions(inp.missingBaseline, next.missing),
      ...baselineAdditions(inp.staleBaseline, next.stale),
    ],
  });
  if (verdict !== null) {
    throw new Error(
      renderRefusal(verdict, {
        baselineLabel: `${MISSING_FILE} and ${STALE_FILE}`,
        noun: 'entry',
        previousCount: inp.missingBaseline.length + inp.staleBaseline.length,
        newCount: next.missing.length + next.stale.length,
      })
    );
  }
  fs.writeFileSync(
    path.join(root, MISSING_FILE),
    `${JSON.stringify({ missing: next.missing }, null, 2)}\n`
  );
  fs.writeFileSync(
    path.join(root, STALE_FILE),
    `${JSON.stringify({ stale: next.stale }, null, 2)}\n`
  );
}

/** Seed both baselines from the current gaps. Used once, by `--seed-baseline`, and refused when a baseline exists. */
function seedBaselines(root: string, inp: Input): void {
  if (fs.existsSync(path.join(root, MISSING_FILE)))
    throw new Error(`${MISSING_FILE} exists; the baseline never grows`);
  const missing = inp.leaves
    .map((l) => l.pathKey)
    .filter((k) => !inp.cards.has(k))
    .sort();
  fs.writeFileSync(path.join(root, MISSING_FILE), `${JSON.stringify({ missing }, null, 2)}\n`);
  if (!fs.existsSync(path.join(root, STALE_FILE))) {
    fs.writeFileSync(path.join(root, STALE_FILE), `${JSON.stringify({ stale: [] }, null, 2)}\n`);
  }
}

// ---------------------------------------------------------------- selftest

function selftest(): number {
  const good = (over: Partial<CardLike> = {}): CardLike => ({
    notFor: [],
    sources: [{ file: 'a.ts', symbol: 'a' }],
    review: { sourceHash: 'h'.repeat(64) },
    ...over,
  });
  const base = (over: Partial<Input> = {}): Input => ({
    leaves: [
      { pathKey: 'repo up', severity: 'caution' },
      { pathKey: 'repo list', severity: 'none' },
      { pathKey: 'repo delete', severity: 'destructive' },
    ],
    allKeys: new Set(['repo up', 'repo list', 'repo delete', 'repo']),
    contractLeaves: new Map<string, Severity>([
      ['repo up', 'caution'],
      ['repo list', 'none'],
      ['repo delete', 'destructive'],
    ]),
    cards: new Map([
      ['repo up', good()],
      ['repo list', good()],
      ['repo delete', good()],
    ]),
    loadProblems: [],
    cardFileCount: 1,
    overrides: new Set(),
    overrideExempt: [],
    hashOf: () => 'h'.repeat(64),
    missingBaseline: [],
    staleBaseline: [],
    ...over,
  });
  const controls: { name: string; input: Input; expect: string | null }[] = [
    { name: 'clean input is green', input: base(), expect: null },
    {
      name: 'a missing card outside the baseline',
      input: base({
        cards: new Map([
          ['repo up', good()],
          ['repo list', good()],
        ]),
      }),
      expect: 'COVERAGE',
    },
    {
      name: 'a missing card inside the baseline is excused',
      input: base({
        cards: new Map([
          ['repo up', good()],
          ['repo list', good()],
        ]),
        missingBaseline: ['repo delete'],
      }),
      expect: null,
    },
    {
      name: 'a baseline entry that now has a card',
      input: base({ missingBaseline: ['repo up'] }),
      expect: 'STALE baseline',
    },
    {
      name: 'a card with four questions (load problem)',
      input: base({
        loadProblems: [
          'SHAPE: card "repo up": questions Too small: expected array to have >=5 items',
        ],
      }),
      expect: 'SHAPE',
    },
    {
      name: 'a moved source hash outside the baseline',
      input: base({ hashOf: () => 'z'.repeat(64) }),
      expect: 'SOURCES',
    },
    {
      name: 'a moved source hash inside the stale baseline',
      input: base({
        hashOf: () => 'z'.repeat(64),
        staleBaseline: ['repo up', 'repo list', 'repo delete'],
      }),
      expect: null,
    },
    {
      name: 'a stale entry whose hash matches again',
      input: base({ staleBaseline: ['repo up'] }),
      expect: 'STALE baseline',
    },
    {
      name: 'a missing source file',
      input: base({ hashOf: () => null }),
      expect: 'source file is missing',
    },
    {
      name: 'a descriptionOverride beside a card',
      input: base({ overrides: new Set(['repo up']) }),
      expect: 'NO OVERRIDE',
    },
    {
      name: 'an override named in the CK9 exemption is excused',
      input: base({ overrides: new Set(['repo up']), overrideExempt: ['repo up'] }),
      expect: null,
    },
    {
      name: 'an override of a different command than the exempt one is still red',
      input: base({ overrides: new Set(['repo list']), overrideExempt: ['repo up'] }),
      expect: 'NO OVERRIDE',
    },
    {
      name: 'an exemption whose override is gone is stale',
      input: base({ overrideExempt: ['repo up'] }),
      expect: 'STALE exemption',
    },
    {
      name: 'a stored hash prefix of 12 characters is accepted',
      input: base({
        cards: new Map([
          ['repo up', good({ review: { sourceHash: 'h'.repeat(12) } })],
          ['repo list', good()],
          ['repo delete', good()],
        ]),
      }),
      expect: null,
    },
    {
      name: 'a stored hash prefix shorter than 12 characters is refused',
      input: base({
        cards: new Map([
          ['repo up', good({ review: { sourceHash: 'hhhh' } })],
          ['repo list', good()],
          ['repo delete', good()],
        ]),
      }),
      expect: 'SOURCES',
    },
    {
      name: 'notFor from a lower class to a higher one without review.human',
      input: base({
        cards: new Map([
          ['repo list', good({ notFor: [{ use: 'repo delete', when: 'x' }] })],
          ['repo up', good()],
          ['repo delete', good()],
        ]),
      }),
      expect: 'REVERSIBILITY',
    },
    {
      name: 'the same pointer with review.human is allowed',
      input: base({
        cards: new Map([
          [
            'repo list',
            good({
              notFor: [{ use: 'repo delete', when: 'x' }],
              review: { sourceHash: 'h'.repeat(64), human: true },
            }),
          ],
          ['repo up', good()],
          ['repo delete', good()],
        ]),
      }),
      expect: null,
    },
    {
      name: 'notFor from a higher class to a lower one is allowed',
      input: base({
        cards: new Map([
          ['repo delete', good({ notFor: [{ use: 'repo list', when: 'x' }] })],
          ['repo up', good()],
          ['repo list', good()],
        ]),
      }),
      expect: null,
    },
    {
      name: 'notFor naming no command',
      input: base({
        cards: new Map([
          ['repo up', good({ notFor: [{ use: 'repo nope', when: 'x' }] })],
          ['repo list', good()],
          ['repo delete', good()],
        ]),
      }),
      expect: 'not a command of the contract',
    },
    {
      name: 'notFor naming a group (non-leaf) from a lower class is red, not none-ranked',
      input: base({
        cards: new Map([
          ['repo list', good({ notFor: [{ use: 'repo', when: 'x' }] })],
          ['repo up', good()],
          ['repo delete', good()],
        ]),
      }),
      expect: 'not a leaf',
    },
    {
      name: 'notFor naming a group is red even with review.human',
      input: base({
        cards: new Map([
          [
            'repo list',
            good({
              notFor: [{ use: 'repo', when: 'x' }],
              review: { sourceHash: 'h'.repeat(64), human: true },
            }),
          ],
          ['repo up', good()],
          ['repo delete', good()],
        ]),
      }),
      expect: 'not a leaf',
    },
    {
      name: 'a leaf with no severity is red, never ranked none',
      input: base({
        contractLeaves: new Map([
          ['repo up', 'caution'],
          ['repo list', 'none'],
          ['repo delete', undefined as unknown as Severity],
        ]),
        cards: new Map([
          ['repo list', good({ notFor: [{ use: 'repo delete', when: 'x' }] })],
          ['repo up', good()],
          ['repo delete', good()],
        ]),
      }),
      expect: 'unknown severity',
    },
    {
      name: 'notFor naming a non-proxy-capable leaf of the contract is allowed',
      input: base({
        contractLeaves: new Map([
          ['repo up', 'caution'],
          ['repo list', 'none'],
          ['repo delete', 'destructive'],
          ['repo info', 'none'],
        ]),
        allKeys: new Set(['repo up', 'repo list', 'repo delete', 'repo', 'repo info']),
        cards: new Map([
          ['repo list', good({ notFor: [{ use: 'repo info', when: 'x' }] })],
          ['repo up', good()],
          ['repo delete', good()],
        ]),
      }),
      expect: null,
    },
    {
      name: 'a card for a non-leaf',
      input: base({
        cards: new Map([
          ['repo', good()],
          ['repo up', good()],
          ['repo list', good()],
          ['repo delete', good()],
        ]),
      }),
      expect: 'does not name a proxy-capable',
    },
    {
      name: 'an empty card set (no card files) is red',
      input: base({
        cards: new Map(),
        cardFileCount: 0,
        missingBaseline: ['repo up', 'repo list', 'repo delete'],
      }),
      expect: 'NOT VACUOUS',
    },
    {
      name: 'a contract with no leaf is red',
      input: base({ leaves: [], cards: new Map() }),
      expect: 'NOT VACUOUS',
    },
  ];
  let failed = 0;
  for (const c of controls) {
    const got = evaluate(c.input).problems;
    const ok =
      c.expect === null ? got.length === 0 : got.some((p) => p.includes(c.expect as string));
    if (!ok) {
      failed++;
      console.error(
        `selftest FAIL: ${c.name}: expected ${c.expect ?? 'green'}, got ${got.length ? got.join(' | ') : 'green'}`
      );
    }
  }
  console.log(`selftest: ${controls.length - failed}/${controls.length} controls behaved`);
  return failed === 0 ? 0 : 1;
}

/**
 * The loader controls: the controls above hand `evaluate` pre-worded load problems, so they cannot see a loader that
 * stops applying the card schema. These plant bad card files in a temp mirror of the files the gate reads and drive
 * `loadReal` over it, with the real card schema (the mirror's packages/ai-knowledge/src is a link to the real one).
 */
async function selftestLoader(): Promise<number> {
  const realRoot = path.resolve(HERE, '..', '..');
  const card = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    purpose: 'Starts a repository.',
    for: ['start a repository'],
    notFor: [],
    questions: [
      'How is a repository started?',
      'What starts the app?',
      'How is a stack brought up?',
      'What runs the services?',
      'How does a repo come up?',
    ],
    heldOut: [0],
    aiDescription: 'Starts the services of a repository.',
    cliOnly: null,
    sources: [{ file: 'src/a.ts', symbol: 'a' }],
    review: { by: 'selftest', at: '2026-12-08', sourceHash: '' },
    ...over,
  });
  // A command source with an import block, so the import-order controls below have something to reorder.
  const SRC_A =
    "// header\nimport { b, a } from './x.js';\nimport type { T } from './t.js';\n\nimport { Option } from 'commander';\n" +
    "\nexport const a = new Option('--force', 'Skip the prompt') as T;\nconsole.log(a, b);\n";
  const SRC_A_SORTED =
    "// header\nimport { Option } from 'commander';\nimport type { T } from './t.js';\nimport {\n  a,\n  b,\n} from './x.js';\n" +
    "\nexport const a = new Option('--force', 'Skip the prompt') as T;\nconsole.log(a, b);\n";
  const build = (files: Record<string, string>): string => {
    const root = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'ai-cards-selftest-'));
    fs.mkdirSync(path.join(root, 'packages/ai-knowledge'), { recursive: true });
    fs.symlinkSync(
      path.join(realRoot, 'packages/ai-knowledge/src'),
      path.join(root, 'packages/ai-knowledge/src')
    );
    fs.mkdirSync(path.join(root, CARDS_DIR), { recursive: true });
    const base: Record<string, string> = {
      [CONTRACT]: JSON.stringify({
        commands: [
          { pathKey: 'repo', severity: 'none', proxyCapable: true, hasSubcommands: true },
          { pathKey: 'repo up', severity: 'caution', proxyCapable: true, hasSubcommands: false },
        ],
      }),
      [METADATA]: "export const COMMAND_METADATA = {\n  'repo up': {\n    mcp: {},\n  },\n};\n",
      'src/a.ts': SRC_A,
      [MISSING_FILE]: '{"missing":[]}\n',
      [STALE_FILE]: '{"stale":[]}\n',
    };
    for (const [rel, body] of Object.entries({ ...base, ...files })) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), body);
    }
    return root;
  };
  const hashRoot = build({});
  const goodHash = sourceHash(hashRoot, {
    notFor: [],
    sources: [{ file: 'src/a.ts', symbol: 'a' }],
    review: { sourceHash: '' },
  }) as string;
  fs.rmSync(hashRoot, { recursive: true, force: true });
  const stamped = (over: Record<string, unknown> = {}) =>
    card({ review: { by: 'selftest', at: '2026-12-08', sourceHash: goodHash }, ...over });
  const cardsFile = (cards: Record<string, unknown>) => ({
    [`${CARDS_DIR}/repo.json`]: JSON.stringify(cards),
  });
  const controls: {
    name: string;
    files: Record<string, string>;
    noCardDir?: boolean;
    expect: string | null;
  }[] = [
    {
      name: 'loader: a clean mirror is green',
      files: cardsFile({ 'repo up': stamped() }),
      expect: null,
    },
    {
      name: 'loader: a card with four questions is refused by the schema',
      files: cardsFile({ 'repo up': stamped({ questions: ['a?', 'b?', 'c?', 'd?'] }) }),
      expect: 'card "repo up": questions',
    },
    {
      name: 'loader: a card with nine questions is refused by the schema',
      files: cardsFile({
        'repo up': stamped({ questions: ['a?', 'b?', 'c?', 'd?', 'e?', 'f?', 'g?', 'h?', 'i?'] }),
      }),
      expect: 'card "repo up": questions',
    },
    {
      name: 'loader: an aiDescription over the cap is refused',
      files: cardsFile({ 'repo up': stamped({ aiDescription: 'x'.repeat(201) }) }),
      expect: 'card "repo up": aiDescription',
    },
    {
      name: 'loader: an em dash is refused',
      files: cardsFile({ 'repo up': stamped({ purpose: 'Starts \u2014 a repository.' }) }),
      expect: 'em dash',
    },
    {
      name: 'loader: a card without a review stamp is refused',
      files: cardsFile({ 'repo up': (({ review: _r, ...rest }) => rest)(stamped()) }),
      expect: 'card "repo up": review',
    },
    {
      name: 'loader: an empty review.sourceHash is refused',
      files: cardsFile({ 'repo up': card() }),
      expect: 'card "repo up": review.sourceHash',
    },
    {
      name: 'loader: a card filed under the wrong domain is refused',
      files: { [`${CARDS_DIR}/machine.json`]: JSON.stringify({ 'repo up': stamped() }) },
      expect: 'belongs in repo.json',
    },
    {
      name: 'loader: a card file that is not JSON is refused',
      files: { [`${CARDS_DIR}/repo.json`]: '{' },
      expect: 'not valid JSON',
    },
    {
      name: 'loader: a moved source file is stale',
      files: { ...cardsFile({ 'repo up': stamped() }), 'src/a.ts': 'export const a = 2;\n' },
      expect: 'SOURCES',
    },
    {
      name: 'loader: an import-only reorder (biome organizeImports) keeps the hash',
      files: { ...cardsFile({ 'repo up': stamped() }), 'src/a.ts': SRC_A_SORTED },
      expect: null,
    },
    {
      name: 'loader: a changed option description is stale',
      files: {
        ...cardsFile({ 'repo up': stamped() }),
        'src/a.ts': SRC_A.replace("'Skip the prompt'", "'Skip the confirmation prompt'"),
      },
      expect: 'SOURCES',
    },
    {
      name: 'loader: a renamed option is stale',
      files: {
        ...cardsFile({ 'repo up': stamped() }),
        'src/a.ts': SRC_A.replace("'--force'", "'--yes'"),
      },
      expect: 'SOURCES',
    },
    {
      name: 'loader: an added import is stale (the import set is hashed, only its order is not)',
      files: {
        ...cardsFile({ 'repo up': stamped() }),
        'src/a.ts': SRC_A.replace('import type', "import { z } from './z.js';\nimport type"),
      },
      expect: 'SOURCES',
    },
    {
      name: 'loader: a changed import source is stale',
      files: {
        ...cardsFile({ 'repo up': stamped() }),
        'src/a.ts': SRC_A.replace("'commander'", "'commander-lite'"),
      },
      expect: 'SOURCES',
    },
    {
      name: 'loader: a descriptionOverride beside a card is read from command-metadata.ts',
      files: {
        ...cardsFile({ 'repo up': stamped() }),
        [METADATA]:
          "export const COMMAND_METADATA = {\n  'repo up': {\n    mcp: { descriptionOverride: 'x' },\n  },\n};\n",
      },
      expect: 'NO OVERRIDE',
    },
    { name: 'loader: an empty card directory is red', files: {}, expect: 'NOT VACUOUS' },
    {
      name: 'loader: a missing card directory is red',
      files: {},
      noCardDir: true,
      expect: 'NOT VACUOUS',
    },
  ];
  let failed = 0;
  for (const c of controls) {
    const root = build(c.files);
    if (c.noCardDir) fs.rmSync(path.join(root, CARDS_DIR), { recursive: true });
    let got: string[];
    try {
      got = evaluate({ ...(await loadReal(root)), overrideExempt: [] }).problems;
    } catch (e) {
      got = [`threw: ${(e as Error).message}`];
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
    const ok =
      c.expect === null ? got.length === 0 : got.some((p) => p.includes(c.expect as string));
    if (!ok) {
      failed++;
      console.error(
        `selftest FAIL: ${c.name}: expected ${c.expect ?? 'green'}, got ${got.length ? got.join(' | ') : 'green'}`
      );
    }
  }
  console.log(`selftest: ${controls.length - failed}/${controls.length} loader controls behaved`);
  return failed === 0 ? 0 : 1;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) {
    const a = selftest();
    const b = await selftestLoader();
    return a === 0 && b === 0 ? 0 : 1;
  }
  const inp = await loadReal(ROOT);
  if (args.includes('--seed-baseline')) {
    seedBaselines(ROOT, inp);
    console.log(`seeded ${MISSING_FILE}`);
    return 0;
  }
  const verdict = evaluate(inp);
  if (args.includes('--write-baseline')) {
    writeBaselines(ROOT, verdict, inp);
    console.log(
      `baselines drained: ${verdict.drainMissing.length} missing, ${verdict.drainStale.length} stale`
    );
    return 0;
  }
  const covered = inp.leaves.filter((l) => inp.cards.has(l.pathKey)).length;
  const exempted = OVERRIDE_EXEMPT_UNTIL_CK9.filter((k) => inp.overrides.has(k));
  if (exempted.length > 0)
    console.log(`exempt until CK9 (descriptionOverride beside a card): ${exempted.join(', ')}`);
  const summary = `${inp.leaves.length} proxy-capable leaves, ${covered} with a card, ${inp.missingBaseline.length} listed missing, ${inp.staleBaseline.length} listed stale`;
  for (const p of verdict.problems) console.error(p);
  return verdictRc(
    verdict.problems.length,
    `check-ai-command-cards FAILED: ${verdict.problems.length} problem(s); ${summary}`,
    `check-ai-command-cards OK: ${summary}`
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then(
    (rc) => process.exit(rc),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : String(e));
      process.exit(2);
    }
  );
}
