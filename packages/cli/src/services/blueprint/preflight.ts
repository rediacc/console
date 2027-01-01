/** What stands against an install, found before anything is made and said all at once. */

import type { Blueprint } from '@rediacc/shared/blueprint';
import { say, type TextKey } from './install-texts.js';
import type { MachineFacts } from './install-types.js';

const GIB = 1024 ** 3;

export interface PreflightInput {
  blueprint: Blueprint;
  repo: string;
  machine: string;
  sizeGb: number;
  /** Undefined when the plan could not be read; the engine holds the limit itself. */
  planSizeGb?: number;
  name: 'free' | 'taken' | 'invalid';
  facts: MachineFacts;
}

export interface Finding {
  code: string;
  message: string;
}

type Code = Extract<TextKey, `finding.${string}`> extends `finding.${infer Name}` ? Name : never;

const finding = (code: Code, params?: Record<string, string | number>): Finding => ({
  code,
  message: say(`finding.${code}`, params),
});

/** A size as `repo create` takes it, in GB; undefined for anything else. */
export function parseSizeGb(text: string): number | undefined {
  const [, digits, unit] = /^([1-9]\d{0,5})([GT])B?$/i.exec(text) ?? [];
  if (!digits) return undefined;
  return Number(digits) * (unit.toUpperCase() === 'T' ? 1024 : 1);
}

/** The size an app gets when nobody names one. */
export const defaultSizeGb = ({ needs }: Blueprint): number => Math.ceil(needs.diskGb);

/** Rounded down, so a machine just below a need never reads as having it. */
const inGb = (bytes: number): number => Math.floor((bytes / GIB) * 10) / 10;

function room(
  free: number | undefined,
  need: number,
  codes: { short: Code; unknown: Code }
): Finding[] {
  if (free === undefined) return [finding(codes.unknown)];
  return free < need * GIB ? [finding(codes.short, { need, free: inGb(free) })] : [];
}

function sizeFindings({ blueprint, sizeGb, planSizeGb }: PreflightInput): Finding[] {
  const found: Finding[] = [];
  const need = blueprint.needs.diskGb;
  if (sizeGb < need) found.push(finding('SIZE_SMALL', { need, size: sizeGb }));
  if (planSizeGb !== undefined && sizeGb > planSizeGb) {
    found.push(finding('SIZE_OVER_PLAN', { limit: planSizeGb, size: sizeGb }));
  }
  return found;
}

function portFindings({ blueprint, facts }: PreflightInput): Finding[] {
  const ports = blueprint.blocks.flatMap((block) =>
    block.use === 'extra_port' && block.public ? [block] : []
  );
  if (ports.length === 0) return [];
  const { listeners } = facts;
  if (!listeners) return [finding('PORTS_UNKNOWN')];
  return ports
    .filter(({ port, protocol }) =>
      listeners.some((used) => used.port === port && used.protocol === protocol)
    )
    .map(({ port, protocol }) => finding('PORT_TAKEN', { port: `${port}/${protocol}` }));
}

export function preflightFindings(input: PreflightInput): Finding[] {
  const { blueprint, facts, name, repo } = input;
  return [
    ...(name === 'taken' ? [finding('NAME_TAKEN', { repo })] : []),
    ...(name === 'invalid' ? [finding('NAME_INVALID')] : []),
    ...sizeFindings(input),
    ...room(facts.memoryBytes, blueprint.needs.memoryGb, {
      short: 'MEMORY_SHORT',
      unknown: 'MEMORY_UNKNOWN',
    }),
    ...room(facts.diskBytes, blueprint.needs.diskGb, {
      short: 'DISK_SHORT',
      unknown: 'DISK_UNKNOWN',
    }),
    ...portFindings(input),
  ];
}
