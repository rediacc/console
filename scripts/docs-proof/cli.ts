#!/usr/bin/env tsx
/**
 * npx tsx scripts/docs-proof/cli.ts [--triage] [--root <dir>] [--base <rev>] -- the local docs-proof command
 * (PLAN-ui-findings-docs-proof.md D3, box B3).
 *
 * With no flag it runs the gate (scripts/gates/check-docs-proofs.ts). With `--triage` it scans, then runs one Sonnet
 * call per stale section (a `changed` finding no approval covers) through scripts/docs-proof/triage.ts: an APPROVE
 * stamps the page and appends a ledger row, an EDIT writes its proposal to the report only. The model is the local
 * `claude` CLI (`claude -p --model sonnet`, the prompt on stdin); DOCS_PROOF_MODEL_CMD replaces the command line.
 * Verdicts are cached in .ci/cache/docs-proof/triage-cache.json by (doc, proof, oldHash, newHash, section, a digest of the section text and of the prompt template).
 * The report (.ci/cache/docs-proof/report.json and report.md) is rewritten with each finding's triage verdict.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadParser } from '../gates/check-docs-frontmatter.ts';
import { DOCS_DIR, REPORT_DIR, scan } from '../gates/check-docs-proofs.ts';
import { pageKind, parseProofDoc } from './doc.ts';
import {
  type Model,
  runTriage,
  type StaleSection,
  type TriageCache,
  type TriageResult,
} from './triage.ts';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (flag: string): string | undefined => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

/** The model call: the prompt on stdin, the answer on stdout. */
export function cliModel(
  cmdLine = process.env.DOCS_PROOF_MODEL_CMD ?? 'claude -p --model sonnet'
): Model {
  const [cmd, ...args] = cmdLine.split(/\s+/).filter(Boolean) as [string, ...string[]];
  return (prompt) =>
    new Promise((resolve, reject) => {
      const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => (err += d));
      p.on('error', reject);
      p.on('close', (code) =>
        code === 0
          ? resolve(out)
          : reject(new Error(`${cmd} exited ${code}: ${err.trim().slice(0, 300)}`))
      );
      p.stdin.end(prompt);
    });
}

/** Write each result into the report's `triage` slot (report.json, when a scan wrote one) and a Triage block into report.md, which is written either way so no proposal goes unrecorded. Returns where the results went. */
export function recordTriage(
  root: string,
  results: readonly TriageResult[]
): 'report.json and report.md' | 'report.md only' {
  const dir = path.join(root, REPORT_DIR);
  const jsonPath = path.join(dir, 'report.json');
  const hasJson = fs.existsSync(jsonPath);
  if (hasJson) {
    const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as {
      findings: { doc: string; section?: string; proofId?: string; triage: unknown }[];
    };
    for (const r of results) {
      const f = report.findings.find(
        (x) => x.doc === r.doc && x.section === r.section && x.proofId === r.proofId
      );
      if (f)
        f.triage = {
          status: r.status,
          verdict: r.verdict?.verdict ?? null,
          reason: r.verdict?.reason ?? null,
          proposal: r.verdict?.proposal ?? null,
          detail: r.detail ?? null,
          cached: r.cached ?? false,
        };
    }
    fs.writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
  }
  const md = ['', '## Triage', ''];
  for (const r of results) {
    md.push(
      `- ${r.status.toUpperCase()} ${r.doc} "${r.section}" (${r.proofId}): ${r.verdict?.reason ?? r.detail ?? ''}`
    );
    if (r.verdict?.proposal)
      md.push('', '  Proposed rewrite:', '', '```md', r.verdict.proposal, '```', '');
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, 'report.md'), `${md.join('\n')}\n`);
  return hasJson ? 'report.json and report.md' : 'report.md only';
}

async function triage(root: string): Promise<number> {
  const s = await scan(root, arg('--base'));
  const parse = await loadParser();
  const stale: StaleSection[] = [];
  const bindings: Record<string, string[]> = {};
  const texts = new Map<string, ReturnType<typeof parseProofDoc>>();
  for (const f of s.findings) {
    if (f.kind !== 'changed' || !f.fail || !f.section || !f.proofId || !f.ref) continue;
    let doc = texts.get(f.doc);
    if (!doc) {
      doc = parseProofDoc(
        fs.readFileSync(path.join(root, DOCS_DIR, f.doc), 'utf8'),
        parse,
        pageKind(f.doc)
      );
      texts.set(f.doc, doc);
    }
    const sec = doc.sections.find((x) => x.heading === f.section);
    stale.push({
      doc: f.doc,
      section: f.section,
      proofId: f.proofId,
      ref: f.ref,
      oldHash: f.oldHash ?? '',
      newHash: f.newHash ?? '',
      sectionText: sec?.text ?? f.section,
      oldCode: f.code?.old,
      newCode: f.code?.new,
    });
    bindings[`${f.doc}#${f.proofId}`] = doc.sections
      .filter((x) => x.proofIds.includes(f.proofId as string))
      .map((x) => x.heading);
  }
  if (stale.length === 0) {
    console.log('docs:proof --triage: no stale section (no `changed` finding without an approval)');
    return 0;
  }
  const cachePath = path.join(root, REPORT_DIR, 'triage-cache.json');
  const cache: TriageCache = fs.existsSync(cachePath)
    ? (JSON.parse(fs.readFileSync(cachePath, 'utf8')) as TriageCache)
    : {};
  const template = fs.readFileSync(path.join(REPO, 'scripts/docs-proof/prompts/triage.md'), 'utf8');
  const run = await runTriage({ root, model: cliModel(), cache, template }, stale, { bindings });
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, `${JSON.stringify(cache, null, 2)}\n`);
  const recorded = recordTriage(root, run.results);
  let bad = 0;
  for (const r of run.results) {
    if (r.status === 'malformed' || r.status === 'error') bad++;
    console.log(
      `  ${r.status.toUpperCase()} ${r.doc} "${r.section}" (${r.proofId}): ${r.verdict?.reason ?? r.detail ?? ''}`
    );
  }
  console.log(
    `docs:proof --triage: ${run.results.length} section(s), ${run.stamped.length} proof(s) stamped; rerun check:ci-docs-proofs. EDIT proposals are in ${REPORT_DIR}/report.md${recorded === 'report.md only' ? ` (no ${REPORT_DIR}/report.json to hold the verdicts: run the check first to write one)` : ''}.`
  );
  return bad > 0 || run.results.some((r) => r.status === 'edit') ? 1 : 0;
}

async function main(): Promise<number> {
  const root = path.resolve(arg('--root') ?? REPO);
  if (process.argv.includes('--triage')) return triage(root);
  const r = spawnSync(
    path.join(REPO, 'node_modules/.bin/tsx'),
    [path.join(REPO, 'scripts/gates/check-docs-proofs.ts'), ...process.argv.slice(2)],
    { stdio: 'inherit' }
  );
  return r.status ?? 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(`docs:proof crashed: ${(e as Error).stack ?? e}`);
      process.exit(1);
    }
  );
