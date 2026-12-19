import { DORA_REGIME } from './dora/regime.js';
import { NIS2_REGIME } from './nis2/regime.js';
import type { RegimeDefinition } from './types.js';

export const DEFAULT_REGIME = 'nis2';

export const REGIMES: Readonly<Record<string, RegimeDefinition>> = {
  [NIS2_REGIME.id]: NIS2_REGIME,
  [DORA_REGIME.id]: DORA_REGIME,
};

/** The registered regime, or undefined for an unknown id (callers answer 400). */
export function getRegime(id: string): RegimeDefinition | undefined {
  return Object.hasOwn(REGIMES, id) ? REGIMES[id] : undefined;
}

export function regimeIds(): string[] {
  return Object.keys(REGIMES);
}

export function isRegimeStage(regimeId: string, stage: string): boolean {
  return getRegime(regimeId)?.stages.some((s) => s.id === stage) ?? false;
}

function sourceProblems(regime: RegimeDefinition): string[] {
  const problems: string[] = [];
  if (regime.sources.length === 0) problems.push('no sources');
  for (const s of regime.sources) {
    if (!s.url) problems.push(`source "${s.title}" has no url`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.retrievedAt)) problems.push(`source "${s.title}" is undated`);
  }
  return problems;
}

function stageProblems(regime: RegimeDefinition, ids: Set<string>): string[] {
  const problems: string[] = [];
  if (ids.size !== regime.stages.length) problems.push('duplicate stage id');
  if (ids.size === 0) problems.push('no stages');
  for (const st of regime.stages) {
    if (st.anchor.kind === 'submission' && !ids.has(st.anchor.stage)) {
      problems.push(`stage ${st.id} anchors on unknown stage ${st.anchor.stage}`);
    }
  }
  return problems;
}

function clockProblems(regime: RegimeDefinition, ids: Set<string>): string[] {
  const problems: string[] = [];
  const input = { awareAt: '2026-01-31T10:00:00.000Z', now: new Date('2026-02-01T00:00:00.000Z') };
  const first = regime.clocks(input);
  if (JSON.stringify(first) !== JSON.stringify(regime.clocks(input))) {
    problems.push('clocks are not deterministic');
  }
  // A stage may carry no clock (DORA's reclassification, cyber-threat and delay-notice stages start no deadline of their own), never two.
  for (const id of ids) {
    const n = first.filter((c) => c.stage === id).length;
    if (n > 1) problems.push(`${n} clocks for stage ${id}`);
  }
  for (const c of first) {
    if (!ids.has(c.stage)) problems.push(`clock for unknown stage ${c.stage}`);
    if (!c.anchor) problems.push(`clock ${c.stage} has no anchor`);
  }
  return problems;
}

/**
 * The contract every regime meets: sources dated, stages anchored, field map targets
 * known, clocks deterministic and one per known stage. Returns the problems found.
 */
export function regimeContractProblems(regime: RegimeDefinition): string[] {
  const ids = new Set(regime.stages.map((s) => s.id));
  const problems = [...sourceProblems(regime), ...stageProblems(regime, ids)];
  if (!/^[a-z][a-z0-9-]*$/.test(regime.id)) problems.push('id is not a lower-case slug');
  const unmapped = Object.values(regime.fieldMap).filter(
    (n) => n !== 'entity' && !regime.templateFields.includes(n)
  );
  if (unmapped.length > 0)
    problems.push(`field map targets unknown fields: ${unmapped.join(', ')}`);
  return [...problems, ...clockProblems(regime, ids)];
}
