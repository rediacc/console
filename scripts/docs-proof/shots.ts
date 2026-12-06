/**
 * Screenshot proofs (PLAN-ui-findings-docs-proof.md D5, box S3): the components a docs-shots spec captures are proofs of
 * the portal page it illustrates.
 *
 * A spec under private/account/e2e/docs-shots/ declares them in one block the docs-proof tooling reads without running
 * the spec:
 *
 *   export const DOCS_SHOT = { page: 'portal-runs', components: ['<repo path>'], images: ['portal-runs/list'] } as const;
 *
 * Each component is hashed whole (sha256-12 of the file, line ends and trailing blanks normalised) and compared with
 * the stamp in .ci/config/docs-shots-state.json. A moved hash flags `<page>.md` and its images and names the spec to
 * regenerate; an unchanged tree flags and regenerates nothing. The capture harness's report (shoot.ts) then carries the
 * pixel diff of each regenerated image, and `attachDiffs` puts the changed ones into the triage input of the page's
 * stale sections.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ProofFinding } from './check.ts';
import { hash12 } from './normalize.ts';
import type { Reader } from './resolve.ts';
import type { StaleSection } from './triage.ts';

export const SHOTS_STATE_PATH = '.ci/config/docs-shots-state.json';

export interface ShotSpec {
  file: string;
  source: string;
}
export interface ShotDeclaration {
  page: string;
  components: string[];
  images: string[];
}
/** `<page>` -> component path -> stamped hash. */
export interface ShotState {
  [page: string]: Record<string, string>;
}

export interface ShotEntry extends ShotDeclaration {
  spec: string;
  /** component path -> hash now; undefined when the file is gone. */
  hashes: Record<string, string | undefined>;
}
export interface FlaggedPage {
  page: string;
  doc: string;
  spec: string;
  components: string[];
  images: string[];
}
export interface ShotPlan {
  entries: ShotEntry[];
  flagged: FlaggedPage[];
  /** Spec files whose images need regenerating. */
  regenerate: string[];
  /** Declarations that could not be read. */
  errors: { spec: string; error: string }[];
  state: ShotState;
}

const strings = (list: string): string[] =>
  [...list.matchAll(/(['"`])((?:(?!\1).)*)\1/g)].map((m) => m[2] as string);

export function parseShotDeclaration(source: string): ShotDeclaration | { error: string } {
  const block = /\bDOCS_SHOT\b[^=]*=\s*\{([\s\S]*?)\}\s*(?:as const)?\s*;/.exec(source)?.[1];
  if (block === undefined) return { error: 'the spec declares no DOCS_SHOT block' };
  const page = /\bpage:\s*(['"`])([a-z0-9-]+)\1/.exec(block)?.[2];
  if (!page) return { error: 'DOCS_SHOT.page is missing or not lower-case words joined by -' };
  const list = (key: string): string[] =>
    strings(new RegExp(`\\b${key}:\\s*\\[([\\s\\S]*?)\\]`).exec(block)?.[1] ?? '');
  const components = list('components');
  for (const c of components)
    if (
      c.startsWith('/') ||
      c.includes('\\') ||
      c.split('/').some((p) => p === '..' || p === '.' || p === '')
    )
      return { error: `component ${JSON.stringify(c)} is not a plain repository-relative path` };
  return { page, components, images: list('images') };
}

/** Hash a component file whole: line ends and trailing blanks do not count. */
export function componentHash(text: string): string {
  return hash12(
    text
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trimEnd())
      .join('\n')
      .trimEnd()
  );
}

export function planShots(specs: readonly ShotSpec[], read: Reader, state: ShotState): ShotPlan {
  const entries: ShotEntry[] = [];
  const errors: ShotPlan['errors'] = [];
  const flagged: FlaggedPage[] = [];
  for (const s of specs) {
    const d = parseShotDeclaration(s.source);
    if ('error' in d) {
      errors.push({ spec: s.file, error: d.error });
      continue;
    }
    const hashes: ShotEntry['hashes'] = {};
    for (const c of d.components) {
      const text = read(c);
      hashes[c] = text === undefined ? undefined : componentHash(text);
    }
    entries.push({ ...d, spec: s.file, hashes });
    const stamped = state[d.page] ?? {};
    const moved = d.components.filter((c) => hashes[c] !== undefined && hashes[c] !== stamped[c]);
    // A page with no stamp yet is not flagged by every component: recordShotState stamps it, and the first
    // capture is not a change. Only a stamped component whose hash moved flags the page.
    const changed = moved.filter((c) => stamped[c] !== undefined);
    if (changed.length > 0)
      flagged.push({
        page: d.page,
        doc: `${d.page}.md`,
        spec: s.file,
        components: changed,
        images: d.images,
      });
  }
  return { entries, flagged, regenerate: [...new Set(flagged.map((f) => f.spec))], errors, state };
}

/** The state the tree has now: write it after the images were regenerated and the triage approved them. */
export function recordShotState(root: string, plan: ShotPlan): void {
  const next: ShotState = { ...plan.state };
  for (const e of plan.entries) {
    const row: Record<string, string> = {};
    const before = plan.state[e.page] ?? {};
    for (const c of e.components) {
      const h = e.hashes[c];
      // A component whose file is gone keeps the stamp it had: erasing it would make the file's return, with other content, read as a first capture that flags nothing.
      const kept = before[c];
      if (h !== undefined) row[c] = h;
      else if (kept !== undefined) row[c] = kept;
    }
    next[e.page] = row;
  }
  const file = path.join(root, SHOTS_STATE_PATH);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
}

export function readShotState(root: string): ShotState {
  const file = path.join(root, SHOTS_STATE_PATH);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as ShotState) : {};
}

/** The plan as proof findings, one per component, so `docs:proof` reports screenshots like any other proof. */
export function shotFindings(plan: ShotPlan): ProofFinding[] {
  const out: ProofFinding[] = [];
  for (const e of plan.entries) {
    const stamped = plan.state[e.page] ?? {};
    for (const c of e.components) {
      const proofId = `shots-${e.page}-${path
        .basename(c)
        .replace(/\.[^.]+$/, '')
        .toLowerCase()}`;
      const now = e.hashes[c];
      const base = { proofId, ref: c, sections: [e.page], oldHash: stamped[c] };
      if (now === undefined)
        out.push({
          ...base,
          kind: 'missing',
          reason: 'file',
          detail: `the component ${c} is gone`,
        } as ProofFinding);
      else if (stamped[c] !== undefined && stamped[c] !== now)
        out.push({
          ...base,
          kind: 'changed',
          newHash: now,
          detail: `${c} hashed ${stamped[c]} when ${e.page}'s images were captured and hashes ${now} now`,
        });
      else out.push({ ...base, kind: 'ok', newHash: now, detail: `${c} still hashes ${now}` });
    }
  }
  return out;
}

interface ReportEntry {
  name: string;
  changedPixels: number;
  totalPixels: number;
  diffImage?: string;
}

/** Add the pixel diff of every regenerated, changed image of the stale section's page to its triage input. */
export function attachDiffs(
  stale: readonly StaleSection[],
  plan: ShotPlan,
  reportDir: string
): StaleSection[] {
  const file = path.join(reportDir, 'report.json');
  if (!fs.existsSync(file)) return [...stale];
  const report = JSON.parse(fs.readFileSync(file, 'utf8')) as ReportEntry[];
  return stale.map((s) => {
    const page = s.doc.replace(/\.md$/, '');
    const entry = plan.entries.find((e) => e.page === page);
    if (!entry) return s;
    const lines = report
      .filter((r) => r.changedPixels > 0 && entry.images.includes(r.name))
      .map(
        (r) =>
          `- ${r.name}: ${r.changedPixels} of ${r.totalPixels} pixels changed${r.diffImage ? ` (diff image ${r.diffImage})` : ''}`
      );
    return lines.length === 0
      ? s
      : {
          ...s,
          sectionText: `${s.sectionText.trimEnd()}\n\nSCREENSHOT DIFF\n${lines.join('\n')}\n`,
        };
  });
}
