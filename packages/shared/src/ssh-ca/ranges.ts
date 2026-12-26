/**
 * Source ranges per pass class (PLAN-machine-access-approvals R1). Member, job and agent passes
 * carry the organization's ranges; a console pass carries only the hosted executor's ranges; a
 * device certificate grants no login and carries none. The ranges are the org's configuration,
 * never defaults written here.
 *
 * sshd requires both the line's `from=` and the certificate's `source-address` to match, so the
 * machines' line names every range any class may come from (the organization's, then the
 * executor's), and each certificate narrows to its own class. While the organization has no ranges
 * the line names none, so every class is unrestricted by the line and a console pass is limited by
 * its certificate alone.
 */

import type { PassKind } from './certificate.js';

/** The ranges an authority holds, one list per range class; null or empty means none. */
export interface ClassSourceRanges {
  /** The organization's ranges: member, job and agent passes. */
  sourceRanges?: readonly string[] | null;
  /** The hosted executor's ranges: console passes. */
  consoleSourceRanges?: readonly string[] | null;
}

/** The ranges a pass of `kind` carries as `source-address`; empty means unrestricted (never for console). */
export function passSourceRanges(kind: PassKind, ranges: ClassSourceRanges): string[] {
  switch (kind) {
    case 'console':
      return [...(ranges.consoleSourceRanges ?? [])];
    case 'device':
      return [];
    default:
      return [...(ranges.sourceRanges ?? [])];
  }
}

/**
 * The `from=` list of the machines' line: none while the organization's ranges are empty (member
 * passes come from anywhere), otherwise the organization's ranges followed by the executor's.
 */
export function authorityLineRanges(ranges: ClassSourceRanges): string[] {
  const org = ranges.sourceRanges ?? [];
  if (org.length === 0) return [];
  return [...org, ...(ranges.consoleSourceRanges ?? [])];
}

interface ParsedRange {
  v6: boolean;
  start: bigint;
  end: bigint;
}

function parseV4(addr: string): bigint | null {
  const parts = addr.split('.');
  if (parts.length !== 4) return null;
  let out = 0n;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null;
    out = (out << 8n) | BigInt(p);
  }
  return out;
}

/** A colon-hex IPv6 address with at most one `::`; an embedded dotted IPv4 tail is not parsed. */
function parseV6(addr: string): bigint | null {
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const group = (s: string) => (s === '' ? [] : s.split(':'));
  const head = group(halves[0] ?? '');
  const rest = halves.length === 2 ? group(halves[1] ?? '') : [];
  const named = head.length + rest.length;
  if (halves.length === 1 ? named !== 8 : named > 7) return null;
  let out = 0n;
  for (const w of [...head, ...Array<string>(8 - named).fill('0'), ...rest]) {
    if (!/^[0-9A-Fa-f]{1,4}$/.test(w)) return null;
    out = (out << 16n) | BigInt(Number.parseInt(w, 16));
  }
  return out;
}

/** Parse `addr[/prefix]` into its first and last address; null for anything else. */
export function parseRange(range: string): ParsedRange | null {
  const [addr = '', prefixText, extra] = range.split('/');
  if (extra !== undefined) return null;
  const v6 = addr.includes(':');
  const bits = v6 ? 128 : 32;
  const base = v6 ? parseV6(addr) : parseV4(addr);
  if (base === null) return null;
  if (prefixText !== undefined && !/^\d{1,3}$/.test(prefixText)) return null;
  const prefix = prefixText === undefined ? bits : Number(prefixText);
  if (prefix > bits) return null;
  const host = (1n << BigInt(bits - prefix)) - 1n;
  const start = base & ~host & ((1n << BigInt(bits)) - 1n);
  return { v6, start, end: start | host };
}

/** Whether two ranges share an address. A range that does not parse here (a dotted IPv6 tail, a malformed prefix) cannot be shown disjoint, so it counts as meeting: the callers refuse an overlap, and failing closed refuses rather than admits. */
function rangesMeet(x: string, y: string): boolean {
  const px = parseRange(x);
  const py = parseRange(y);
  if (!px || !py) return true;
  return px.v6 === py.v6 && px.start <= py.end && py.start <= px.end;
}

/** The first pair of ranges, one from each list, that share an address; null when none do. */
export function overlappingRanges(
  a: readonly string[],
  b: readonly string[]
): [string, string] | null {
  for (const x of a) {
    const y = b.find((candidate) => rangesMeet(x, candidate));
    if (y !== undefined) return [x, y];
  }
  return null;
}
