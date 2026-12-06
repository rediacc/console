#!/usr/bin/env tsx
/**
 * Every field a stored chat message can carry, and every way a reply-step call can end, is either shown by the
 * scenario replay or named in .ci/config/scenario-replay-not-shown.json with a reason.
 *
 * WHY THIS EXISTS (PLAN-sma-content-translation CT4, Design 4). The scenario pages replay a recorded chat
 * transcript with a www-native component. The chat's message model keeps growing; a field the replay never learned
 * about is a field a published page silently drops, and the page then shows a run that differs from the recorded one.
 * This gate reads the schema's OWN shape (`AiMessageBodySchema` in packages/shared/src/ai/seal.ts and
 * `AI_REPLY_CALL_OUTCOMES` in packages/shared/src/ai/reply-steps.ts), so it cannot drift from it: a new field turns the
 * gate red until www decides.
 *
 * THE DECISION FILE is `{ "rendered": [row], "notShown": [row] }`, a row being `{ kind: "field" | "outcome", name,
 * reason }`. Every schema name must be in exactly one list. A row naming something the schema no longer has is STALE
 * and fails; a name in both lists fails; a row without a reason of at least 12 characters fails.
 *
 * THE RENDERED SIDE IS CHECKED AGAINST THE MODULE once it exists: when packages/www/src/components/scenario-replay
 * holds files, every `rendered` name must appear as a word in their text (or in packages/www/src/lib/scenario-transcript.ts),
 * so a field declared rendered that the component never mentions fails. Until the component lands the check prints that
 * it did not run and the decision file alone judges coverage.
 *
 * Usage:
 *   npx tsx scripts/gates/check-scenario-replay-coverage.ts [--selftest]
 *   SCENARIO_REPLAY_DECISIONS=<file>  read another decision file (the control seam)
 *   SCENARIO_REPLAY_DIR=<dir>         read the replay module from another directory (the control seam)
 *
 * ---- gate ----
 * step: Scenario replay covers every chat message field
 * needs: node
 * lane: quality-packages
 * selftest: true
 * why: a chat field the scenario replay never learned about is dropped from a published page without any check failing
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { AI_REPLY_CALL_OUTCOMES } from '../../packages/shared/src/ai/reply-steps.js';
import { AiMessageBodySchema } from '../../packages/shared/src/ai/seal.js';
import { GREEN, NC, RED } from '../lib/console.js';
import { type ControlCase, dispatchSelftest, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { REPO_ROOT } from '../lib/repo-root.js';

type Kind = 'field' | 'outcome';
interface Row {
  kind: Kind;
  name: string;
  reason: string;
}
interface Decisions {
  rendered: Row[];
  notShown: Row[];
}

const MIN_REASON = 12;

/** The top-level keys of a zod object schema, through the refine wrapper a zod 3 or zod 4 object may carry. */
export function schemaFields(schema: unknown): string[] {
  let s = schema as {
    shape?: Record<string, unknown>;
    def?: { in?: unknown; schema?: unknown };
    _def?: { schema?: unknown };
  };
  for (let i = 0; i < 6 && s && !s.shape; i++)
    s = (s.def?.in ?? s.def?.schema ?? s._def?.schema) as typeof s;
  return s?.shape ? Object.keys(s.shape) : [];
}

/** Every problem with the decisions against the live names; `moduleText` is null while no replay module exists. */
export function judge(
  fields: string[],
  outcomes: string[],
  decisions: Decisions,
  moduleText: string | null
): string[] {
  const problems: string[] = [];
  if (fields.length === 0) return ['VACUOUS: the message schema yielded no fields'];
  if (outcomes.length === 0) return ['VACUOUS: the reply-step outcome list is empty'];
  const live = new Map<string, Set<string>>([
    ['field', new Set(fields)],
    ['outcome', new Set(outcomes)],
  ]);
  const seen = new Map<string, 'rendered' | 'notShown'>();
  for (const list of ['rendered', 'notShown'] as const) {
    for (const row of decisions[list]) {
      const key = `${row.kind}:${row.name}`;
      if (!live.get(row.kind)) problems.push(`${list} row ${key}: kind must be field or outcome`);
      else if (!live.get(row.kind)?.has(row.name))
        problems.push(`STALE ${list} row ${key}: the schema no longer has it`);
      if (!row.reason || row.reason.trim().length < MIN_REASON)
        problems.push(`${list} row ${key} has no reason (at least ${MIN_REASON} characters)`);
      const prior = seen.get(key);
      if (prior)
        problems.push(
          prior === list
            ? `${key} is listed twice in ${list}`
            : `${key} is in both rendered and notShown`
        );
      else seen.set(key, list);
    }
  }
  for (const [kind, names] of live)
    for (const name of names)
      if (!seen.has(`${kind}:${name}`))
        problems.push(
          `UNDECIDED ${kind} ${name}: the chat schema has it and the replay neither renders it nor names it in notShown`
        );
  if (moduleText !== null)
    for (const row of decisions.rendered)
      if (!new RegExp(`\\b${row.name}\\b`).test(moduleText))
        problems.push(
          `rendered ${row.kind} ${row.name} never appears in the replay module, so it is not rendered`
        );
  return problems;
}

function readModule(dir: string, loader: string): string | null {
  const texts: string[] = [];
  const walk = (d: string): void => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(astro|tsx?|css)$/.test(e.name) && !/\.test\./.test(e.name))
        texts.push(fs.readFileSync(p, 'utf8'));
    }
  };
  walk(dir);
  if (texts.length === 0) return null;
  if (fs.existsSync(loader)) texts.push(fs.readFileSync(loader, 'utf8'));
  return texts.join('\n');
}

function controls(): ControlCase[] {
  const f = ['role', 'text', 'steps'];
  const o = ['ok', 'failed'];
  const row = (kind: Kind, name: string, reason = 'decided for the control'): Row => ({
    kind,
    name,
    reason,
  });
  const base = (): Decisions => ({
    rendered: [row('field', 'role'), row('field', 'text'), row('outcome', 'ok')],
    notShown: [row('field', 'steps'), row('outcome', 'failed')],
  });
  const has = (p: string[], s: string): boolean => p.some((x) => x.includes(s));
  const realFields = schemaFields(AiMessageBodySchema);
  return [
    {
      name: 'CONTROL: a complete decision set is green',
      ok: judge(f, o, base(), null).length === 0,
    },
    {
      name: 'CONTROL: a field added to a copy of the schema shape turns the gate red',
      ok: has(judge([...f, 'newField'], o, base(), null), 'UNDECIDED field newField'),
    },
    {
      name: 'CONTROL: a new outcome turns the gate red',
      ok: has(judge(f, [...o, 'queued'], base(), null), 'UNDECIDED outcome queued'),
    },
    {
      name: 'CONTROL: an empty field list is refused, not passed',
      ok: has(judge([], o, base(), null), 'VACUOUS'),
    },
    {
      name: 'CONTROL: an empty outcome list is refused, not passed',
      ok: has(judge(f, [], base(), null), 'VACUOUS'),
    },
    {
      name: 'CONTROL: a row for a field the schema lost is stale',
      ok: has(
        judge(f, o, { ...base(), notShown: [...base().notShown, row('field', 'gone')] }, null),
        'STALE'
      ),
    },
    {
      name: 'CONTROL: a row with no reason fails',
      ok: has(
        judge(
          f,
          o,
          { ...base(), notShown: [row('field', 'steps', ''), row('outcome', 'failed')] },
          null
        ),
        'no reason'
      ),
    },
    {
      name: 'CONTROL: a name in both lists fails',
      ok: has(
        judge(f, o, { ...base(), notShown: [...base().notShown, row('field', 'role')] }, null),
        'both rendered and notShown'
      ),
    },
    {
      name: 'CONTROL: a rendered field the module never mentions fails once the module exists',
      ok:
        has(judge(f, o, base(), 'role text'), 'rendered field role') === false &&
        has(judge(f, o, base(), 'text only'), 'rendered field role never appears'),
    },
    {
      name: 'CONTROL: the real schema yields its fields (the reader is not blind)',
      ok: realFields.includes('role') && realFields.includes('steps') && realFields.length >= 10,
    },
  ];
}

export function main(): number {
  if (
    dispatchSelftest('check-scenario-replay-coverage', () =>
      requireControls('check-scenario-replay-coverage controls:', controls)
    )
  )
    return 0;
  requireControls('check-scenario-replay-coverage controls:', controls);
  const file =
    process.env.SCENARIO_REPLAY_DECISIONS ??
    path.join(REPO_ROOT, '.ci/config/scenario-replay-not-shown.json');
  let decisions: Decisions;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Decisions>;
    decisions = { rendered: raw.rendered ?? [], notShown: raw.notShown ?? [] };
  } catch (error) {
    console.error(
      `${RED}✗${NC} cannot read ${file}: ${error instanceof Error ? error.message : error}`
    );
    return 1;
  }
  const dir =
    process.env.SCENARIO_REPLAY_DIR ??
    path.join(REPO_ROOT, 'packages/www/src/components/scenario-replay');
  const moduleText = readModule(
    dir,
    path.join(REPO_ROOT, 'packages/www/src/lib/scenario-transcript.ts')
  );
  if (moduleText === null)
    console.log(
      'note: the replay module does not exist yet, so the rendered side is judged by the decision file alone'
    );
  const fields = schemaFields(AiMessageBodySchema);
  const problems = judge(fields, [...AI_REPLY_CALL_OUTCOMES], decisions, moduleText);
  if (problems.length > 0) {
    console.error(`${RED}✗${NC} scenario replay coverage: ${problems.length} problem(s)`);
    for (const p of problems) console.error(`  - ${p}`);
    return 1;
  }
  console.log(
    `${GREEN}✓${NC} scenario replay covers ${fields.length} message fields and ${AI_REPLY_CALL_OUTCOMES.length} call outcomes (${decisions.rendered.length} rendered, ${decisions.notShown.length} not shown)`
  );
  return 0;
}

if (isEntryPoint(import.meta.filename)) process.exit(main());
