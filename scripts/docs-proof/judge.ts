/**
 * The gate's verdict over one docs page (PLAN-ui-findings-docs-proof.md D3), layered on `checkProofDoc`'s findings.
 *
 * Three rules sit on top of the resolver:
 *   - A `changed` proof (the stamped hash differs from what the code hashes now) fails unless the approvals ledger holds
 *     an APPROVE row for (doc, section, proof, stamped hash, computed hash) with a reason of at least MIN_REASON
 *     characters, for EVERY section that binds the proof (R2, R3).
 *   - A stamped hash that MOVED since the base revision (a `restamped` proof) fails unless the binding section's prose
 *     changed in the same diff (the EDIT path) or an APPROVE row covers (base hash, stamped hash). So a hand re-stamp over
 *     unchanged prose is not a bypass. A proof id new at the base is matched to a base proof with the same ref, so renaming
 *     an id does not dodge the rule either, and a section is matched to the base section that bound the same proof with
 *     only its body compared, so renaming the heading does not dodge it.
 *   - `missing`, `undeclared`, `unbound`, `malformed` and `stray` fail outright; no approval row excuses them (R2).
 *
 * Coverage (unproven H2 sections) is computed here and judged by the gate, which owns the shrink-only baseline.
 */
import type { ProofFinding } from './check.ts';
import { PROOF_HASH, type ProofDoc, type Section } from './doc.ts';

/** The shortest reason an APPROVE row may carry (R3: "a written reason recorded beside the new hash"). */
export const MIN_REASON = 40;

export interface Approval {
  doc: string;
  section: string;
  proof: string;
  oldHash: string;
  newHash: string;
  reason: string;
  at?: string;
  by?: string;
  /** 1-based line in the ledger. */
  line: number;
}

/** A reason's length in characters (code points), trimmed. */
export const reasonLength = (reason: string): number => [...reason.trim()].length;

/** Parse the JSONL approvals ledger. Every non-blank line must be one well-formed APPROVE row; anything else is a problem. */
export function parseApprovals(text: string): { rows: Approval[]; problems: string[] } {
  const rows: Approval[] = [];
  const problems: string[] = [];
  text.split('\n').forEach((raw, i) => {
    const line = i + 1;
    if (raw.trim() === '') return;
    let o: unknown;
    try {
      o = JSON.parse(raw);
    } catch (e) {
      problems.push(`line ${line}: not JSON (${(e as Error).message})`);
      return;
    }
    const r = (typeof o === 'object' && o !== null ? o : {}) as Record<string, unknown>;
    if (r.verdict !== 'APPROVE') {
      problems.push(`line ${line}: \`verdict\` is ${JSON.stringify(r.verdict)}, not "APPROVE"`);
      return;
    }
    for (const k of ['doc', 'section', 'proof', 'reason'] as const)
      if (typeof r[k] !== 'string' || (r[k] as string).trim() === '') {
        problems.push(`line ${line}: \`${k}\` is missing or empty`);
        return;
      }
    for (const k of ['oldHash', 'newHash'] as const)
      if (typeof r[k] !== 'string' || !PROOF_HASH.test(r[k] as string)) {
        problems.push(`line ${line}: \`${k}\` is not 12 lower-case hex characters`);
        return;
      }
    rows.push({
      doc: r.doc as string,
      section: r.section as string,
      proof: r.proof as string,
      oldHash: r.oldHash as string,
      newHash: r.newHash as string,
      reason: r.reason as string,
      at: typeof r.at === 'string' ? r.at : undefined,
      by: typeof r.by === 'string' ? r.by : undefined,
      line,
    });
  });
  return { rows, problems };
}

export type ApprovalMatch =
  | { kind: 'approved'; row: Approval }
  | { kind: 'short'; row: Approval; length: number }
  | { kind: 'none' };

/** The ledger's answer for one transition: approved, matched only by rows whose reason is too short, or nothing. */
export function findApproval(
  rows: readonly Approval[],
  key: { doc: string; section: string; proof: string; oldHash: string; newHash: string }
): ApprovalMatch {
  const hits = rows.filter(
    (r) =>
      r.doc === key.doc &&
      r.section === key.section &&
      r.proof === key.proof &&
      r.oldHash === key.oldHash &&
      r.newHash === key.newHash
  );
  const good = hits.find((r) => reasonLength(r.reason) >= MIN_REASON);
  if (good) return { kind: 'approved', row: good };
  const best = hits.sort((a, b) => reasonLength(b.reason) - reasonLength(a.reason))[0];
  return best ? { kind: 'short', row: best, length: reasonLength(best.reason) } : { kind: 'none' };
}

const BIND_LINE = /^[ \t]*<!--[ \t]*proof:.*-->[ \t]*$/;

/** A section's prose for the EDIT path: the binding comment dropped and whitespace runs collapsed, so neither a new id in the comment nor a re-wrap counts as an edit. */
export const prose = (text: string): string =>
  text
    .split('\n')
    .filter((l) => !BIND_LINE.test(l))
    .join('\n')
    .replace(/\s+/g, ' ')
    .trim();

/** A section's prose with its heading line dropped, for the EDIT path's comparison against a renamed base section. */
export const body = (text: string): string => prose(text.split('\n').slice(1).join('\n'));

export type GateKind =
  | 'missing'
  | 'changed'
  | 'restamped'
  | 'undeclared'
  | 'unbound'
  | 'malformed'
  | 'stray'
  | 'unproven'
  | 'ledger'
  | 'generated'
  | 'base';

export interface GateFinding {
  doc: string;
  kind: GateKind;
  /** False for a `changed` or `restamped` proof the ledger or the EDIT path accepted: reported, not failed. */
  fail: boolean;
  section?: string;
  proofId?: string;
  ref?: string;
  oldHash?: string;
  newHash?: string;
  line?: number;
  fragile?: boolean;
  detail: string;
  fix?: string;
}

const STAMP_FIX =
  'rewrite the section if the code change made it wrong and stamp the new hash in the front matter, or record an APPROVE row in .ci/config/docs-proof-approvals.jsonl with a reason of at least 40 characters';

/**
 * Judge one page. `base` is the page as the base revision holds it, or null when the page is new there (or the page
 * declares no proof, so no base was read). A page with proofs must be given its base when one exists.
 */
export function judgeDoc(input: {
  doc: string;
  cur: ProofDoc;
  base: ProofDoc | null;
  checked: readonly ProofFinding[];
  approvals: readonly Approval[];
}): GateFinding[] {
  const { doc, cur, base, checked, approvals } = input;
  const out: GateFinding[] = [];
  for (const f of checked) {
    if (f.kind === 'ok') continue;
    const at = { doc, proofId: f.proofId, ref: f.ref, line: f.line, section: f.section };
    if (f.kind !== 'changed') {
      out.push({
        ...at,
        kind: f.kind,
        fail: true,
        detail: f.detail,
        fix:
          f.kind === 'missing'
            ? 'point the ref at the code the section describes (an approval row never excuses a missing ref) and stamp its hash'
            : undefined,
      });
      continue;
    }
    // changed: every binding section needs its own approval of (stamped -> computed).
    const sections = f.sections ?? [];
    for (const section of sections) {
      const m = findApproval(approvals, {
        doc,
        section,
        proof: f.proofId ?? '',
        oldHash: f.oldHash ?? '',
        newHash: f.newHash ?? '',
      });
      out.push({
        ...at,
        section,
        kind: 'changed',
        oldHash: f.oldHash,
        newHash: f.newHash,
        fragile: f.fragile,
        fail: m.kind !== 'approved',
        detail:
          m.kind === 'approved'
            ? `${f.detail}; approved by ledger line ${m.row.line}`
            : m.kind === 'short'
              ? `${f.detail}; the APPROVE row on ledger line ${m.row.line} gives a ${m.length}-character reason, and an approval needs at least ${MIN_REASON}`
              : `${f.detail}, and no APPROVE row covers ${f.oldHash} -> ${f.newHash}`,
        fix: m.kind === 'approved' ? undefined : STAMP_FIX,
      });
    }
  }

  if (base) {
    const byId = new Map(base.proofs.map((p) => [p.id, p]));
    const byRef = new Map(base.proofs.map((p) => [p.ref, p]));
    for (const p of cur.proofs) {
      const was = byId.get(p.id) ?? byRef.get(p.ref);
      if (!was || was.hash === p.hash) continue;
      for (const s of cur.sections.filter((x) => x.proofIds.includes(p.id))) {
        // The base counterpart is the same heading or any base section that bound this proof, so renaming the heading does not make the section look new (and so edited).
        // Only the body is compared: a renamed heading is not a revision of the prose. A section with no counterpart at all is new prose, which is the EDIT path.
        const before = base.sections.filter(
          (x) => x.heading === s.heading || x.proofIds.includes(was.id)
        );
        const edited = before.length === 0 || before.every((x) => body(x.text) !== body(s.text));
        const m = edited
          ? undefined
          : findApproval(approvals, {
              doc,
              section: s.heading,
              proof: p.id,
              oldHash: was.hash,
              newHash: p.hash,
            });
        const ok = edited || m?.kind === 'approved';
        out.push({
          doc,
          kind: 'restamped',
          fail: !ok,
          section: s.heading,
          proofId: p.id,
          ref: p.ref,
          oldHash: was.hash,
          newHash: p.hash,
          line: s.bindLine,
          detail: edited
            ? `the stamp moved ${was.hash} -> ${p.hash} with the section's prose (the EDIT path)`
            : m?.kind === 'approved'
              ? `the stamp moved ${was.hash} -> ${p.hash}; approved by ledger line ${m.row.line}`
              : m?.kind === 'short'
                ? `the stamp moved ${was.hash} -> ${p.hash} over unchanged prose; the APPROVE row on ledger line ${m.row.line} gives a ${m.length}-character reason, and an approval needs at least ${MIN_REASON}`
                : `the stamp moved ${was.hash} -> ${p.hash} while the section's prose did not change, and no APPROVE row covers it (a hand re-stamp is not a review)`,
          fix: ok
            ? undefined
            : 'either revise the section to match the code, or record the APPROVE row the triage writes, with a reason of at least 40 characters',
        });
      }
    }
  }
  return out;
}

/** The H2 sections of a page that bind no proof, themselves or through a nested section. */
export function unprovenH2(doc: ProofDoc): Section[] {
  const out: Section[] = [];
  const s = doc.sections;
  for (let i = 0; i < s.length; i++) {
    const h = s[i] as Section;
    if (h.level !== 2) continue;
    let proven = h.proofIds.length > 0;
    for (let j = i + 1; j < s.length && (s[j] as Section).level > 2 && !proven; j++)
      proven = (s[j] as Section).proofIds.length > 0;
    if (!proven) out.push(h);
  }
  return out;
}

/** Baseline ids for a page's unproven H2s: `<doc>:<heading>`, a repeat heading numbered `#2`, `#3` so the set keeps both. */
export function coverageIds(doc: string, sections: readonly Section[]): string[] {
  const seen = new Map<string, number>();
  return sections.map((s) => {
    const n = (seen.get(s.heading) ?? 0) + 1;
    seen.set(s.heading, n);
    return `${doc}:${s.heading}${n > 1 ? `#${n}` : ''}`;
  });
}
