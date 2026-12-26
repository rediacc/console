/**
 * The docs-proof triage (PLAN-ui-findings-docs-proof.md D3, box B3): one model call per stale section, judged against
 * the code diff, recorded as APPROVE or EDIT.
 *
 *   APPROVE  the section is still true. The new hash is stamped into the page's front matter and one APPROVE row per
 *            approved section goes to the approvals ledger. The stamp waits until EVERY section that binds the proof
 *            is approved in this run, so an EDIT on one section is never hidden by its sibling's APPROVE.
 *   EDIT     the section needs a rewrite. The proposal goes to the report only; no page and no ledger row changes.
 *
 * A verdict is one JSON object whose reason holds at least MIN_REASON characters (R3). Anything else is `malformed`:
 * nothing is written and nothing is cached, so the rerun asks again. Verdicts are cached by (doc, proof, oldHash,
 * newHash), the section, and a digest of the section text and of the prompt template, since two sections binding one proof are judged apart and a rewritten section or template is a new question, so a rerun over the same transition and text costs no second call. The model is injected, so the tests drive a stub.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MIN_REASON, reasonLength } from './judge.ts';

export interface StaleSection {
  doc: string;
  section: string;
  proofId: string;
  ref: string;
  oldHash: string;
  newHash: string;
  sectionText: string;
  oldCode?: string;
  newCode?: string;
}

export interface Verdict {
  verdict: 'APPROVE' | 'EDIT';
  reason: string;
  proposal?: string;
}

export interface TriageCache {
  [key: string]: Verdict;
}
export type Model = (prompt: string) => Promise<string>;

export type TriageStatus = 'approved' | 'edit' | 'malformed' | 'error';

export interface TriageResult {
  doc: string;
  section: string;
  proofId: string;
  status: TriageStatus;
  verdict?: Verdict;
  cached?: boolean;
  detail?: string;
}

export const DOCS_DIR = 'packages/www/src/content/docs/en';
export const LEDGER_PATH = '.ci/config/docs-proof-approvals.jsonl';

const digest = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 12);

/** What a cached verdict answers: the transition, the section, and the section text and prompt template the model was shown. A rewritten section or a changed template is another question, so it asks again. */
export const cacheKey = (
  s: Pick<StaleSection, 'doc' | 'section' | 'proofId' | 'oldHash' | 'newHash' | 'sectionText'>,
  template: string
): string =>
  `${s.doc}#${s.proofId}:${s.oldHash}:${s.newHash}:${s.section}:${digest(s.sectionText)}:${digest(template)}`;

/** The first JSON object in the model's answer (bare, or inside a code fence), checked against the verdict contract. */
export function parseVerdict(
  raw: string
): { ok: true; verdict: Verdict } | { ok: false; error: string } {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end < start) return { ok: false, error: 'the answer holds no JSON object' };
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch (e) {
    return { ok: false, error: `the answer's JSON does not parse (${(e as Error).message})` };
  }
  if (o.verdict !== 'APPROVE' && o.verdict !== 'EDIT')
    return { ok: false, error: `\`verdict\` is ${JSON.stringify(o.verdict)}, not APPROVE or EDIT` };
  const reason = typeof o.reason === 'string' ? o.reason : '';
  if (reasonLength(reason) < MIN_REASON)
    return {
      ok: false,
      error: `the reason holds ${reasonLength(reason)} characters and a verdict needs at least ${MIN_REASON}`,
    };
  if (o.verdict === 'EDIT') {
    const proposal = typeof o.proposal === 'string' ? o.proposal.trim() : '';
    if (proposal === '') return { ok: false, error: 'an EDIT verdict carries no `proposal`' };
    return { ok: true, verdict: { verdict: 'EDIT', reason: reason.trim(), proposal } };
  }
  return { ok: true, verdict: { verdict: 'APPROVE', reason: reason.trim() } };
}

/** A backtick fence longer than any backtick run in `text`, so no line of the text can close it. */
function fenceFor(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  return '`'.repeat(Math.max(3, longest + 1));
}

/** The text as a fenced block the text itself cannot end. */
function fenced(text: string): string {
  const fence = fenceFor(text);
  return `${fence}\n${text}\n${fence}`;
}

/** One line of a header value: a doc name or a ref with a line break in it could not start a prompt line of its own. */
const oneLine = (text: string): string => text.replace(/\s+/g, ' ');

/** The fixed prompt (scripts/docs-proof/prompts/triage.md) followed by the stale section's facts. The code on both sides and the section are data from the changed tree: each sits in a fence its own text cannot close, so nothing in them reads as a line of the prompt. */
export function buildPrompt(template: string, s: StaleSection): string {
  const code = (label: string, text: string | undefined): string =>
    `${label}\n${text === undefined ? '(not available)' : fenced(text)}\n`;
  return [
    template.trimEnd(),
    '',
    `PAGE ${oneLine(s.doc)}`,
    `PROOF ${oneLine(s.proofId)} -> ${oneLine(s.ref)}`,
    `HASH ${oneLine(s.oldHash)} -> ${oneLine(s.newHash)}`,
    '',
    code('CODE AT THE STAMPED REVISION', s.oldCode),
    code('CODE NOW', s.newCode),
    'SECTION',
    fenced(s.sectionText.trimEnd()),
    '',
  ].join('\n');
}

/** Replace one proof's stamped hash in a page's front matter; undefined when the proof or the old hash is not there. */
export function stampHash(
  text: string,
  proofId: string,
  oldHash: string,
  newHash: string
): string | undefined {
  const lines = text.split('\n');
  const end =
    lines[0]?.trimEnd() === '---' ? lines.findIndex((l, i) => i > 0 && l.trimEnd() === '---') : -1;
  if (end < 0) return undefined;
  let inProof = false;
  for (let i = 1; i < end; i++) {
    const line = lines[i] as string;
    const id = /^\s*(?:-\s+)?id:\s*['"]?([^'"\s]+)['"]?\s*$/.exec(line);
    if (id) inProof = id[1] === proofId;
    if (!inProof) continue;
    const m = /^(\s*hash:\s*['"]?)([0-9a-f]{12})(['"]?\s*)$/.exec(line);
    if (!m) continue;
    if (m[2] !== oldHash) return undefined;
    lines[i] = `${m[1]}${newHash}${m[3]}`;
    return lines.join('\n');
  }
  return undefined;
}

export interface TriageDeps {
  root: string;
  model: Model;
  cache: TriageCache;
  template: string;
  now?: () => string;
  by?: string;
}

export interface TriageOptions {
  /** `<doc>#<proofId>` -> every section heading that binds the proof; the stamp waits for all of them. Defaults to the stale list. */
  bindings?: Record<string, string[]>;
}

export interface TriageRun {
  results: TriageResult[];
  /** `<doc>#<proofId>` of every proof whose hash was stamped. */
  stamped: string[];
}

type Approved = { s: StaleSection; v: Verdict };

function ledgerKeys(file: string): Set<string> {
  const keys = new Set<string>();
  if (!fs.existsSync(file)) return keys;
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
    if (l.trim() === '') continue;
    try {
      const r = JSON.parse(l) as Record<string, string>;
      keys.add(`${r.doc}|${r.section}|${r.proof}|${r.oldHash}|${r.newHash}`);
    } catch {
      // a malformed line is the gate's finding, not the triage's
    }
  }
  return keys;
}

export async function runTriage(
  deps: TriageDeps,
  stale: readonly StaleSection[],
  opts: TriageOptions = {}
): Promise<TriageRun> {
  const results: TriageResult[] = [];
  const approved: Approved[] = [];
  for (const s of stale) {
    const base = { doc: s.doc, section: s.section, proofId: s.proofId };
    const key = cacheKey(s, deps.template);
    let verdict = deps.cache[key];
    const cached = verdict !== undefined;
    if (!verdict) {
      let raw: string;
      try {
        raw = await deps.model(buildPrompt(deps.template, s));
      } catch (e) {
        results.push({
          ...base,
          status: 'error',
          detail: `the model call failed: ${(e as Error).message}`,
        });
        continue;
      }
      const parsed = parseVerdict(raw);
      if (!parsed.ok) {
        results.push({
          ...base,
          status: 'malformed',
          detail: `malformed verdict: ${parsed.error}`,
        });
        continue;
      }
      verdict = parsed.verdict;
      deps.cache[key] = verdict;
    }
    if (verdict.verdict === 'EDIT') {
      results.push({ ...base, status: 'edit', verdict, cached });
      continue;
    }
    results.push({ ...base, status: 'approved', verdict, cached });
    approved.push({ s, v: verdict });
  }

  // Stamp a proof only when every section that binds it was approved in this run.
  const stamped: string[] = [];
  const groups = new Map<string, Approved[]>();
  for (const a of approved) {
    const k = `${a.s.doc}#${a.s.proofId}`;
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }
  const ledgerPath = path.join(deps.root, LEDGER_PATH);
  const have = ledgerKeys(ledgerPath);
  for (const [k, group] of groups) {
    const first = (group[0] as Approved).s;
    const wanted =
      opts.bindings?.[k] ??
      stale.filter((x) => `${x.doc}#${x.proofId}` === k).map((x) => x.section);
    const got = new Set(group.map((g) => g.s.section));
    const whole = wanted.every((h) => got.has(h));
    const pagePath = path.join(deps.root, DOCS_DIR, first.doc);
    let text: string | undefined;
    if (whole) {
      const src = fs.existsSync(pagePath) ? fs.readFileSync(pagePath, 'utf8') : undefined;
      text =
        src === undefined ? undefined : stampHash(src, first.proofId, first.oldHash, first.newHash);
      if (text === undefined) {
        for (const g of group) {
          const r = results.find(
            (x) => x.doc === g.s.doc && x.section === g.s.section && x.proofId === g.s.proofId
          );
          if (r) {
            r.status = 'error';
            r.detail = `the page's front matter does not hold ${first.oldHash} for proof ${first.proofId}, so it could not be stamped`;
          }
        }
        continue;
      }
    }
    const rows: string[] = [];
    for (const g of group) {
      const id = `${g.s.doc}|${g.s.section}|${g.s.proofId}|${g.s.oldHash}|${g.s.newHash}`;
      if (have.has(id)) continue;
      have.add(id);
      rows.push(
        JSON.stringify({
          verdict: 'APPROVE',
          doc: g.s.doc,
          section: g.s.section,
          proof: g.s.proofId,
          oldHash: g.s.oldHash,
          newHash: g.s.newHash,
          reason: g.v.reason,
          at: (deps.now ?? (() => new Date().toISOString()))(),
          by: deps.by ?? 'docs-proof-triage',
        })
      );
    }
    if (rows.length > 0) {
      fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
      const cur = fs.existsSync(ledgerPath) ? fs.readFileSync(ledgerPath, 'utf8') : '';
      fs.writeFileSync(
        ledgerPath,
        `${cur}${cur === '' || cur.endsWith('\n') ? '' : '\n'}${rows.join('\n')}\n`
      );
    }
    if (text !== undefined) {
      fs.writeFileSync(pagePath, text);
      stamped.push(k);
    }
  }
  return { results, stamped };
}
