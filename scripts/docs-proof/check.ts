/**
 * Judge one parsed docs page against the code (PLAN-ui-findings-docs-proof.md D2, the input to D3's gate).
 *
 * One finding per declared proof (`ok`, `changed` with the stamped and the computed hash, or `missing` with the
 * resolver's reason), plus the page's own defects: `undeclared` (a section comment names an id the front matter does not
 * declare, or declares only in a malformed entry the parser dropped), `unbound` (a declared proof no section binds, so
 * it checks code no prose relies on), and the parser's `malformed` and `stray` problems. Every kind but `ok` is a failure; the approvals ledger, the EDIT path and the
 * coverage baseline (D3) are the gate's business, layered on top of these findings, not folded into them.
 */
import type { ProofDoc } from './doc.ts';
import { type MissingReason, type Reader, resolveProof } from './resolve.ts';

export type FindingKind =
  | 'ok'
  | 'changed'
  | 'missing'
  | 'undeclared'
  | 'unbound'
  | 'malformed'
  | 'stray';

export interface ProofFinding {
  kind: FindingKind;
  proofId?: string;
  ref?: string;
  /** Headings of the sections that bind this proof (for `undeclared`, the one section naming it). */
  section?: string;
  sections?: string[];
  line?: number;
  oldHash?: string;
  newHash?: string;
  fragile?: boolean;
  reason?: MissingReason;
  detail: string;
}

export function checkProofDoc(doc: ProofDoc, read: Reader): ProofFinding[] {
  const out: ProofFinding[] = doc.problems.map((p) => ({ ...p }));
  const declared = new Set(doc.proofs.map((p) => p.id));
  // A declaration the parser refused (bad hash, bad ref, a duplicate) is dropped from doc.proofs but still names its id
  // in a `malformed` problem, so a section binding it is told the declaration is broken, not that it is absent.
  const refused = new Set(
    doc.problems.filter((p) => p.kind === 'malformed' && p.proofId).map((p) => p.proofId)
  );
  for (const s of doc.sections)
    for (const id of s.proofIds)
      if (!declared.has(id))
        out.push({
          kind: 'undeclared',
          proofId: id,
          section: s.heading,
          line: s.bindLine,
          detail: refused.has(id)
            ? `section "${s.heading}" binds proof ${id}, whose front-matter declaration is malformed and was dropped (see its malformed finding)`
            : `section "${s.heading}" binds proof ${id}, which the front matter does not declare`,
        });
  for (const p of doc.proofs) {
    const sections = doc.sections.filter((s) => s.proofIds.includes(p.id)).map((s) => s.heading);
    const base = { proofId: p.id, ref: p.ref, sections, oldHash: p.hash };
    if (sections.length === 0)
      out.push({
        ...base,
        kind: 'unbound',
        detail: `proof ${p.id} is declared but no section's proof comment names it`,
      });
    const r = resolveProof(p.ref, read);
    if (r.status === 'missing') {
      out.push({ ...base, kind: 'missing', reason: r.reason, detail: r.detail });
      continue;
    }
    out.push({
      ...base,
      kind: r.hash === p.hash ? 'ok' : 'changed',
      newHash: r.hash,
      fragile: r.fragile,
      detail:
        r.hash === p.hash
          ? `${p.ref} still hashes ${p.hash}`
          : `${p.ref} hashed ${p.hash} when the section was written and hashes ${r.hash} now`,
    });
  }
  return out;
}
