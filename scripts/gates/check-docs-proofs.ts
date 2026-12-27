#!/usr/bin/env tsx
/**
 * check:ci-docs-proofs -- every English docs section bound to code still matches that code (PLAN-ui-findings-docs-proof.md
 * D3, box B2).
 *
 * WHY. Operator rulings ASKED:2026-12-03T09:04Z (R2, R3): a docs section whose code moved fails unless a reviewer
 * confirms it is still correct with a written reason; a missing file or symbol fails outright. Nothing flagged a doc
 * whose code moved before this gate.
 *
 * WHAT IT READS:
 *   - every page under packages/www/src/content/docs/en (`.md` and `.mdx`), parsed by scripts/docs-proof/doc.ts with
 *     the Astro front-matter parser, each proof resolved against the working tree by scripts/docs-proof/resolve.ts;
 *   - .ci/config/docs-proof-approvals.jsonl, the append-only APPROVE ledger (one JSON row per line: verdict, doc,
 *     section, proof, oldHash, newHash, reason of at least 40 characters, at, by);
 *   - the same pages at the BASE revision, read from git, only when some page declares a proof (a stamp that moved since
 *     the base needs the prose beside it to have moved too, or an approval row). The base is `--base <rev>` or
 *     DOCS_PROOF_BASE, else on GitHub Actions a PR merge commit's first parent, else the merge base of HEAD with
 *     origin/main (or main). An unresolvable base is a failure with the fetch to run, never a silent skip;
 *   - .ci/config/docs-proof-coverage.json, the shrink-only baseline of unproven H2 sections (`<doc>:<heading>`). A new
 *     unproven H2 fails; a baselined one that is now proven or gone fails until drained with --write-baseline. A
 *     `portal-*` page must have every H2 proven and never enters the baseline (D3); PORTAL_PENDING below names the one
 *     page written before this gate, printed on every run.
 *
 * It writes .ci/cache/docs-proof/report.json and report.md: per finding the page, section and anchor, proof id and ref,
 * kind, old and new hash, the normalised code on both sides when the base resolves, and the triage verdict slot (B3).
 *
 * Exit 0 clean, 1 on any failing finding, 77 (CANNOT RUN) when no docs page parsed: an empty scan would judge nothing.
 *
 * Usage:
 *   npx tsx scripts/gates/check-docs-proofs.ts [--selftest] [--root <dir>] [--base <rev>] [--partial]
 *   npx tsx scripts/gates/check-docs-proofs.ts --write-baseline [--first-seed]
 *
 * `--partial` is for a run that may not hold the private submodules (quality-docs-proof.yml on a pull request, where the
 * App key is release-only). A proof whose code sits in a registered submodule that is not checked out is then NOT JUDGED:
 * it is named, counted, and kept out of the verdict, whose last line says PARTIAL and carries no tick. Everything the run
 * can see is judged as always (the stamps, the ledger and the coverage of those same pages included), and a run that
 * could judge no proof at all fails. Without the flag an absent submodule stays a failure, so ci:quick and quality-content
 * cannot turn partial unasked.
 *
 * ---- gate ----
 * step: Docs sections still match their code proofs
 * needs: node, submodules
 * lane: quality-content
 * selftest: true
 * why: docs sections are bound to code by hash, and a moved hash must fail unless a reviewer confirms the section with
 *      a written reason (operator rulings R2 and R3, 2026-12-03)
 * ---- end gate ----
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkProofDoc, type ProofFinding } from '../docs-proof/check.ts';
import { type ProofDoc, pageKind, parseProofDoc, proofCommentForm } from '../docs-proof/doc.ts';
import { judgeGenerated } from '../docs-proof/generated.ts';
import {
  type Approval,
  coverageIds,
  findApproval,
  type GateFinding,
  judgeDoc,
  MIN_REASON,
  parseApprovals,
  prose,
  unprovenH2,
} from '../docs-proof/judge.ts';
import { expandRef } from '../docs-proof/ref.ts';
import { type Reader, readerAt, resolveProof } from '../docs-proof/resolve.ts';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { commitBaselineOnDisk, sharedSelftestCases } from '../lib/shrink-only-baseline.js';
import { loadParser } from './check-docs-frontmatter.ts';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DOCS_DIR = 'packages/www/src/content/docs/en';
export const LEDGER = '.ci/config/docs-proof-approvals.jsonl';
export const COVERAGE = '.ci/config/docs-proof-coverage.json';
export const REPORT_DIR = '.ci/cache/docs-proof';
const CANNOT_RUN = 77;

/**
 * Portal pages written before this gate existed, exempt BY NAME from the every-H2-proven rule and printed on every run.
 * An entry fails once its page is fully proven or gone, so the list only shrinks.
 */
export const PORTAL_PENDING: Readonly<Record<string, string>> = {
  'portal-notifications.md':
    'BLOCKER: written before the proof gate; box A3 (695303cf) of PLAN-ui-findings-docs-proof.md rewrites it per D6 with every H2 proven, and this entry goes with that commit.',
};

/** The CLI contract and its English catalog, and the page the generated command reference lives on (D4). */
export const CONTRACT_DIR = 'packages/shared/src/cli-contract/data';
export const CLI_PAGE = `${DOCS_DIR}/cli-application.md`;

/**
 * Contract commands cli-application.md is known not to anchor, exempt BY NAME and printed on every run. An entry fails
 * once its anchor exists or the command is gone, so the list only shrinks.
 */
export const CLI_ANCHOR_PENDING: Readonly<Record<string, string>> = {};

export const isPortalPage = (doc: string): boolean => /^portal-[^/]+\.mdx?$/.test(doc);

// ---- git ----------------------------------------------------------------------------------------------------------

const git = (root: string, args: string[]): string | undefined => {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return undefined;
  }
};
/** `--depth` on a full clone would TRUNCATE it, so every depth fetch is gated on this. */
const isShallow = (root: string): boolean =>
  git(root, ['rev-parse', '--is-shallow-repository'])?.trim() === 'true';
const hasTree = (root: string, rev: string): boolean =>
  git(root, ['cat-file', '-e', `${rev}^{tree}`]) !== undefined;

export type Base = { sha: string; label: string } | { error: string; fix: string };

/** The revision the stamps are compared against; see the header for the order. */
export function resolveBase(root: string, explicit?: string): Base {
  const onActions = process.env.GITHUB_ACTIONS === 'true';
  const fetchSha = (sha: string): boolean =>
    hasTree(root, sha) ||
    (onActions &&
      isShallow(root) &&
      git(root, ['fetch', '--no-tags', '--depth=1', 'origin', sha]) !== undefined &&
      hasTree(root, sha));
  const named = explicit ?? process.env.DOCS_PROOF_BASE;
  if (named) {
    const sha = git(root, ['rev-parse', '--verify', '--quiet', `${named}^{commit}`])?.trim();
    if (!sha || !fetchSha(sha))
      return {
        error: `the base ${named} does not resolve to a commit with its tree in this clone`,
        fix: `git fetch --no-tags origin ${named}, or pass another --base`,
      };
    return { sha, label: `${named} (named)` };
  }
  const parents = (git(root, ['log', '-1', '--format=%P', 'HEAD']) ?? '').trim().split(/\s+/);
  if (onActions && parents.length >= 2 && parents[0]) {
    if (fetchSha(parents[0])) return { sha: parents[0], label: 'the PR merge commit base parent' };
    return {
      error: `the merge commit's base parent ${parents[0]} is not in this shallow clone and could not be fetched`,
      fix: `git fetch --no-tags --depth=1 origin ${parents[0]}`,
    };
  }
  for (const ref of ['origin/main', 'main']) {
    let has = git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) !== undefined;
    if (!has && onActions && ref === 'origin/main' && isShallow(root))
      has =
        git(root, [
          'fetch',
          '--no-tags',
          '--depth=1',
          'origin',
          '+refs/heads/main:refs/remotes/origin/main',
        ]) !== undefined;
    if (!has) continue;
    const mb = git(root, ['merge-base', 'HEAD', ref])?.trim();
    if (mb && hasTree(root, mb)) return { sha: mb, label: `merge base of HEAD and ${ref}` };
    const tip = git(root, ['rev-parse', `${ref}^{commit}`])?.trim();
    if (tip && hasTree(root, tip))
      return { sha: tip, label: `${ref} tip (no merge base in this shallow clone)` };
  }
  return {
    error: 'no base revision resolves (no origin/main or main, and no named base)',
    fix: 'git fetch --no-tags origin +refs/heads/main:refs/remotes/origin/main, or pass --base <rev> or DOCS_PROOF_BASE',
  };
}

/** A Reader over a commit's tree. */
export const gitReader =
  (root: string, sha: string): Reader =>
  (rel) =>
    git(root, ['cat-file', '-e', `${sha}:${rel}`]) === undefined
      ? undefined
      : git(root, ['cat-file', '-p', `${sha}:${rel}`]);

// ---- submodules a partial run cannot see --------------------------------------------------------------------------

/** One proof a `--partial` run could not judge, because its code is in a submodule that is not checked out. */
export interface Unjudged {
  doc: string;
  proofId?: string;
  ref: string;
  submodule: string;
  sections: string[];
}

export const submodulePaths = (gitmodules: string): string[] =>
  [...gitmodules.matchAll(/^\s*path\s*=\s*(\S+)\s*$/gm)].map((m) => m[1] as string);

/** The registered submodules with nothing on disk. An uninitialised one is an empty directory. */
function absentSubmodules(root: string): string[] {
  const file = path.join(root, '.gitmodules');
  if (!fs.existsSync(file)) return [];
  return submodulePaths(fs.readFileSync(file, 'utf8')).filter((sub) => {
    const dir = path.join(root, sub);
    return !fs.existsSync(dir) || fs.readdirSync(dir).length === 0;
  });
}

/** Take out of `checked` each proof whose file is unreadable only because its submodule is absent. */
export function splitUnjudged(
  doc: string,
  checked: readonly ProofFinding[],
  absent: readonly string[]
): { judged: ProofFinding[]; unjudged: Unjudged[] } {
  const judged: ProofFinding[] = [];
  const unjudged: Unjudged[] = [];
  for (const f of checked) {
    const { ref } = f;
    const submodule =
      f.kind === 'missing' && f.reason === 'file' && ref !== undefined
        ? absent.find((sub) => expandRef(ref).startsWith(`${sub}/`))
        : undefined;
    if (submodule === undefined || ref === undefined) judged.push(f);
    else unjudged.push({ doc, proofId: f.proofId, ref, submodule, sections: f.sections ?? [] });
  }
  return { judged, unjudged };
}

/** Whether a partial run left out every proof there is, so its green would mean nothing. */
export const partialIsVacuous = (proofs: number, unjudged: number): boolean =>
  unjudged > 0 && unjudged >= proofs;

// ---- the scan -----------------------------------------------------------------------------------------------------

function listDocs(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const abs = path.join(d, e.name);
      if (e.isDirectory()) walk(abs);
      else if (/\.mdx?$/.test(e.name)) out.push(path.relative(dir, abs).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

type Slugger = { slug: (s: string) => string };
async function loadSlugger(): Promise<() => Slugger> {
  const www = createRequire(path.join(REPO, 'packages/www/package.json'));
  const m = (await import(pathToFileURL(www.resolve('github-slugger')).href)) as {
    default: new () => Slugger;
  };
  return () => new m.default();
}

export interface Scan {
  docs: number;
  mdx: number;
  docsWithProofs: number;
  proofs: number;
  h2: number;
  unprovenIds: string[];
  portalUnproven: Map<string, string[]>;
  findings: (GateFinding & { anchor?: string; code?: { old?: string; new?: string } })[];
  approvals: number;
  base?: string;
  /** What the generated-content check read, for the report's shape line. */
  generated?: string;
  /** Proofs in an absent submodule, filled only for a `--partial` run. */
  unjudged: Unjudged[];
}

export async function scan(root: string, baseArg?: string, partial = false): Promise<Scan> {
  const parse = await loadParser();
  const newSlugger = await loadSlugger();
  const docsDir = path.join(root, DOCS_DIR);
  const names = listDocs(docsDir);
  const result: Scan = {
    docs: 0,
    mdx: 0,
    docsWithProofs: 0,
    proofs: 0,
    h2: 0,
    unprovenIds: [],
    portalUnproven: new Map(),
    findings: [],
    approvals: 0,
    unjudged: [],
  };
  const absent = partial ? absentSubmodules(root) : [];

  const ledgerPath = path.join(root, LEDGER);
  let approvals: Approval[] = [];
  if (!fs.existsSync(ledgerPath))
    result.findings.push({
      doc: LEDGER,
      kind: 'ledger',
      fail: true,
      detail: 'the approvals ledger does not exist, so no approval could be read',
      fix: `create it empty: touch ${LEDGER}`,
    });
  else {
    const parsed = parseApprovals(fs.readFileSync(ledgerPath, 'utf8'));
    approvals = parsed.rows;
    for (const p of parsed.problems)
      result.findings.push({
        doc: LEDGER,
        kind: 'ledger',
        fail: true,
        detail: p,
        fix: 'repair the row; the ledger is append-only and every row is read',
      });
  }
  result.approvals = approvals.length;

  const parsedDocs: { name: string; doc: ProofDoc; text: string }[] = [];
  for (const name of names) {
    const text = fs.readFileSync(path.join(docsDir, name), 'utf8');
    try {
      parsedDocs.push({ name, doc: parseProofDoc(text, parse, pageKind(name)), text });
    } catch (e) {
      result.findings.push({
        doc: name,
        kind: 'malformed',
        fail: true,
        detail: `the front matter does not parse: ${(e as Error).message}`,
      });
    }
  }
  result.docs = parsedDocs.length;
  result.mdx = parsedDocs.filter((d) => d.name.endsWith('.mdx')).length;
  if (result.docs === 0) return result;

  const needBase = parsedDocs.some((d) => d.doc.proofs.length > 0);
  let base: Base | undefined;
  if (needBase) {
    base = resolveBase(root, baseArg);
    if ('error' in base)
      result.findings.push({
        doc: '(base)',
        kind: 'base',
        fail: true,
        detail: `${base.error}; a moved stamp cannot be told from an edited section without it`,
        fix: base.fix,
      });
    if ('error' in base) result.base = 'UNRESOLVED (see the base finding)';
    else result.base = `${base.sha.slice(0, 12)} (${base.label})`;
  }
  const baseSha = base && 'sha' in base ? base.sha : undefined;
  const now = readerAt(root);
  const before = baseSha ? gitReader(root, baseSha) : undefined;

  for (const { name, doc } of parsedDocs) {
    const slugger = newSlugger();
    const anchors = new Map<string, string>();
    for (const s of doc.sections) {
      const a = slugger.slug(s.heading);
      if (!anchors.has(s.heading)) anchors.set(s.heading, a);
    }
    result.proofs += doc.proofs.length;
    if (doc.proofs.length > 0) result.docsWithProofs++;
    let baseDoc: ProofDoc | null = null;
    if (before && doc.proofs.length > 0) {
      const old = before(`${DOCS_DIR}/${name}`);
      if (old !== undefined) baseDoc = parseProofDoc(old, parse, pageKind(name));
    }
    const split = splitUnjudged(name, checkProofDoc(doc, now), absent);
    result.unjudged.push(...split.unjudged);
    const judged = judgeDoc({
      doc: name,
      cur: doc,
      base: baseDoc,
      checked: split.judged,
      approvals,
    });
    for (const f of judged) {
      const code: { old?: string; new?: string } = {};
      if ((f.kind === 'changed' || f.kind === 'restamped') && f.ref) {
        const n = resolveProof(f.ref, now);
        if (n.status === 'ok') code.new = n.normalized;
        if (before) {
          const o = resolveProof(f.ref, before);
          if (o.status === 'ok') code.old = o.normalized;
        }
      }
      const file = f.ref === undefined ? '' : expandRef(f.ref);
      if (f.kind === 'missing' && file.startsWith('private/')) {
        const sub = file.split('/').slice(0, 2).join('/');
        const dir = path.join(root, sub);
        if (!fs.existsSync(dir) || fs.readdirSync(dir).length === 0)
          f.fix = `${sub} is not checked out here: git submodule update --init ${sub}`;
      }
      result.findings.push({
        ...f,
        anchor: f.section ? anchors.get(f.section) : undefined,
        code: code.old || code.new ? code : undefined,
      });
    }

    const h2 = doc.sections.filter((s) => s.level === 2);
    result.h2 += h2.length;
    const unproven = unprovenH2(doc);
    if (isPortalPage(name)) {
      if (unproven.length > 0)
        result.portalUnproven.set(
          name,
          unproven.map((s) => s.heading)
        );
      if (!PORTAL_PENDING[name])
        for (const s of unproven)
          result.findings.push({
            doc: name,
            kind: 'unproven',
            fail: true,
            section: s.heading,
            anchor: anchors.get(s.heading),
            line: s.line,
            detail: `the portal page's H2 "${s.heading}" binds no proof; a portal-* page proves every H2 (D3)`,
            fix: `bind it: declare the proof in the front matter and put ${proofCommentForm(name)} right under the heading. Portal pages never enter the baseline.`,
          });
    } else
      result.unprovenIds.push(
        ...coverageIds(
          name,
          unproven.filter((s) => !isGeneratedChapter(name, s.heading))
        )
      );
  }
  checkGenerated(root, result);
  return result;
}

/**
 * A chapter of the generated CLI page, one per command group. The generated-content check below judges it against the
 * contract in both directions, so it needs no proof of its own; and its number moves with each new group.
 */
export const isGeneratedChapter = (doc: string, heading: string): boolean =>
  `${DOCS_DIR}/${doc}` === CLI_PAGE &&
  /^\d+\. \{\{t:cliReference\.sectionTitles\.[\w-]+\}\}$/.test(heading);

/**
 * D4: the CLI contract's summaries, group descriptions and anchors against cli-application.md. A root with neither the
 * contract nor the page (a fixture tree) has nothing to judge; one with only half of them is a finding, so a moved file
 * cannot turn the check into a silent skip.
 */
function checkGenerated(root: string, result: Scan): void {
  const contractPath = path.join(root, CONTRACT_DIR, 'contract.json');
  const catalogPath = path.join(root, CONTRACT_DIR, 'i18n', 'en.json');
  const pagePath = path.join(root, CLI_PAGE);
  const present = [contractPath, catalogPath, pagePath].map((p) => fs.existsSync(p));
  if (present.every((p) => !p)) {
    result.generated = 'generated-content check skipped (no CLI contract under this root)';
    return;
  }
  const missing = [contractPath, catalogPath, pagePath].filter((_, i) => !present[i]);
  if (missing.length > 0) {
    result.findings.push({
      doc: path.relative(root, missing[0]),
      kind: 'generated',
      fail: true,
      detail: `the generated-content check needs the CLI contract, its English catalog and cli-application.md, and ${missing.map((m) => path.relative(root, m)).join(', ')} is missing`,
      fix: 'npm run generate:cli-contract -w @rediacc/cli, then npm run generate:cli-docs -w @rediacc/www',
    });
    return;
  }
  const contract = JSON.parse(fs.readFileSync(contractPath, 'utf8'));
  const anchors = new Set(
    [...fs.readFileSync(pagePath, 'utf8').matchAll(/<a id="([^"]+)"><\/a>/g)].map((m) => m[1])
  );
  const findings = judgeGenerated({
    commands: contract.commands ?? [],
    groups: contract.groups ?? [],
    catalog: JSON.parse(fs.readFileSync(catalogPath, 'utf8')),
    anchors,
    pending: CLI_ANCHOR_PENDING,
  });
  result.findings.push(...findings);
  result.generated = `${contract.groups?.length ?? 0} CLI group(s) and ${contract.commands?.length ?? 0} command(s) checked against ${anchors.size} anchor(s)`;
}

export interface CoverageVerdict {
  added: string[];
  drained: string[];
  stalePending: string[];
}

/** Compare the unproven set with the baseline, and the PORTAL_PENDING names with the pages that still need them. */
export function judgeCoverage(
  current: readonly string[],
  baseline: readonly string[],
  portalUnproven: ReadonlyMap<string, readonly string[]>,
  pending: Readonly<Record<string, string>> = PORTAL_PENDING
): CoverageVerdict {
  const cur = new Set(current);
  const old = new Set(baseline);
  return {
    added: current.filter((id) => !old.has(id)),
    drained: baseline.filter((id) => !cur.has(id)),
    stalePending: Object.keys(pending).filter((doc) => !portalUnproven.has(doc)),
  };
}

// ---- report -------------------------------------------------------------------------------------------------------

function writeReport(root: string, s: Scan, cov: CoverageVerdict, shape: string): void {
  const dir = path.join(root, REPORT_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const findings = s.findings.map((f) => ({ ...f, triage: null }));
  fs.writeFileSync(
    path.join(dir, 'report.json'),
    `${JSON.stringify({ shape, base: s.base ?? null, coverage: { unproven: s.unprovenIds.length, ...cov }, notJudged: s.unjudged, findings }, null, 2)}\n`
  );
  const md: string[] = ['# Docs proof report', '', shape, ''];
  for (const f of findings) {
    md.push(
      `## ${f.fail ? 'FAIL' : 'ok'} ${f.kind}: ${f.doc}${f.anchor ? `#${f.anchor}` : ''}${f.proofId ? ` (${f.proofId})` : ''}`
    );
    md.push('', f.detail);
    if (f.ref) md.push('', `Ref: \`${f.ref}\``);
    if (f.oldHash || f.newHash) md.push('', `Hash: ${f.oldHash ?? '-'} -> ${f.newHash ?? '-'}`);
    if (f.code?.old !== undefined) md.push('', 'Code at the base:', '', '```', f.code.old, '```');
    if (f.code?.new !== undefined) md.push('', 'Code now:', '', '```', f.code.new, '```');
    if (f.fix) md.push('', `Fix: ${f.fix}`);
    md.push('');
  }
  for (const u of s.unjudged)
    md.push(
      `- NOT JUDGED ${u.doc} (${u.proofId}): \`${u.ref}\`, ${u.submodule} is not checked out`
    );
  for (const id of cov.added) md.push(`- NEW unproven H2 ${id}`);
  for (const id of cov.drained) md.push(`- DRAINED (still baselined) ${id}`);
  fs.writeFileSync(path.join(dir, 'report.md'), `${md.join('\n')}\n`);
}

// ---- selftest -----------------------------------------------------------------------------------------------------

async function selftest(): Promise<void> {
  const parse = await loadParser();
  const hex12 = (c: string) => c.repeat(12);
  const docText = (hash: string, body: string, id = 'p') =>
    `---\ntitle: T\nproofs:\n  - id: ${id}\n    ref: src/a.ts#f\n    hash: '${hash}'\n---\n\n## A\n<!-- proof: ${id} -->\n${body}\n\n## B\nUnbound prose.\n`;
  const asMdx = (text: string) => text.replace(/<!-- (proof: .*?) -->/g, '{/* $1 */}');
  /** `<ids bound by section A>|<number of problems>` */
  const bound = (text: string, kind: 'md' | 'mdx') => {
    const d = parseProofDoc(text, parse, kind);
    return `${d.sections[0]?.proofIds.join() ?? ''}|${d.problems.length}`;
  };
  const changed = (oldHash: string, newHash: string) => [
    {
      kind: 'changed' as const,
      proofId: 'p',
      ref: 'src/a.ts#f',
      sections: ['A'],
      oldHash,
      newHash,
      detail: 'moved',
    },
  ];
  const row = (reason: string, oldHash = hex12('a'), newHash = hex12('b')): Approval => ({
    doc: 'd.md',
    section: 'A',
    proof: 'p',
    oldHash,
    newHash,
    reason,
    line: 1,
  });
  const r39 = 'x'.repeat(MIN_REASON - 1);
  const r40 = 'x'.repeat(MIN_REASON);
  const cur = parseProofDoc(docText(hex12('a'), 'Text.'), parse);
  const judge = (checked: ReturnType<typeof changed>, approvals: Approval[]) =>
    judgeDoc({ doc: 'd.md', cur, base: null, checked, approvals }).filter((f) => f.fail);
  const restamp = (baseBody: string, curBody: string, approvals: Approval[] = []) =>
    judgeDoc({
      doc: 'd.md',
      cur: parseProofDoc(docText(hex12('b'), curBody), parse),
      base: parseProofDoc(docText(hex12('a'), baseBody), parse),
      checked: [],
      approvals,
    }).filter((f) => f.fail && f.kind === 'restamped');
  const ledger = parseApprovals(
    [
      JSON.stringify({ verdict: 'APPROVE', ...row(r40), line: undefined }),
      '',
      '{not json',
      JSON.stringify({ verdict: 'EDIT', ...row(r40) }),
      JSON.stringify({ verdict: 'APPROVE', ...row(r40), oldHash: 'XYZ' }),
    ].join('\n')
  );
  const cov = judgeCoverage(
    ['a.md:X', 'a.md:Y'],
    ['a.md:X', 'a.md:Z'],
    new Map([['portal-x.md', ['H']]]),
    { 'portal-x.md': 'BLOCKER: x', 'portal-y.md': 'BLOCKER: y' }
  );
  const nested = parseProofDoc(
    `---\ntitle: T\nproofs:\n  - id: p\n    ref: src/a.ts#f\n    hash: '${hex12('a')}'\n---\n\n## A\n\n### A1\n<!-- proof: p -->\nx\n\n## B\ny\n\n## B\nz\n`,
    parse
  );
  const gone = (ref: string, reason: ProofFinding['reason'] = 'file'): ProofFinding => ({
    kind: 'missing',
    proofId: 'p',
    ref,
    reason,
    detail: 'gone',
  });
  const unseen = (f: ProofFinding, absent: string[]) =>
    splitUnjudged('d.md', [f], absent).unjudged.length;
  const cases: ControlCase[] = [
    ...sharedSelftestCases(),
    {
      name: 'partial: a proof in an absent submodule is not judged and is named with its ref',
      ok: (() => {
        const r = splitUnjudged('d.md', [gone('private/a/x.ts#f')], ['private/a']);
        return r.judged.length === 0 && r.unjudged[0]?.ref === 'private/a/x.ts#f';
      })(),
    },
    {
      name: 'partial: a proof under the prefix agent: belongs to the submodule of the agent',
      ok: (() => {
        const r = splitUnjudged('d.md', [gone('agent:x.go#f')], ['private/renet']);
        return r.judged.length === 0 && r.unjudged[0]?.ref === 'agent:x.go#f';
      })(),
    },
    {
      name: 'partial CONTROL: with no absent submodule the same proof stays a missing finding',
      ok: unseen(gone('private/a/x.ts#f'), []) === 0,
    },
    {
      name: 'partial CONTROL: a missing file outside the absent submodule is still judged',
      ok:
        unseen(gone('src/a.ts#f'), ['private/a']) === 0 &&
        unseen(gone('private/ab/x.ts#f'), ['private/a']) === 0,
    },
    {
      name: 'partial CONTROL: a malformed ref is judged wherever it points',
      ok: unseen(gone('private/a/x.ts', 'ref'), ['private/a']) === 0,
    },
    {
      name: 'partial CONTROL: a run that judged no proof is vacuous, one that judged some is not',
      ok: partialIsVacuous(3, 3) && !partialIsVacuous(3, 2) && !partialIsVacuous(0, 0),
    },
    {
      name: 'partial: the submodule paths come from .gitmodules',
      ok: submodulePaths('[submodule "x"]\n\tpath = private/a\n\turl = u\n').join() === 'private/a',
    },
    {
      name: 'judge CONTROL: a changed hash with no approval row fails',
      ok: judge(changed(hex12('a'), hex12('b')), []).length === 1,
    },
    {
      name: 'judge CONTROL: an APPROVE row with a 39-character reason does not approve',
      ok: judge(changed(hex12('a'), hex12('b')), [row(r39)]).some((f) =>
        /39-character/.test(f.detail)
      ),
    },
    {
      name: 'judge: an APPROVE row with a 40-character reason approves',
      ok: judge(changed(hex12('a'), hex12('b')), [row(r40)]).length === 0,
    },
    {
      name: 'judge CONTROL: an approval of a different transition does not approve',
      ok: judge(changed(hex12('a'), hex12('b')), [row(r40, hex12('a'), hex12('c'))]).length === 1,
    },
    {
      name: 'judge CONTROL: a missing ref fails even with a matching approval row',
      ok:
        judgeDoc({
          doc: 'd.md',
          cur,
          base: null,
          checked: [{ kind: 'missing', proofId: 'p', ref: 'src/a.ts#f', detail: 'gone' }],
          approvals: [row(r40)],
        }).filter((f) => f.fail && f.kind === 'missing').length === 1,
    },
    {
      name: 'restamp CONTROL: a moved stamp over unchanged prose fails',
      ok: restamp('Text.', 'Text.').length === 1,
    },
    {
      name: 'restamp CONTROL: a re-wrap alone is not an edit',
      ok: restamp('Some text here.', 'Some text\nhere.').length === 1,
    },
    {
      name: 'restamp: a moved stamp with edited prose passes (the EDIT path)',
      ok: restamp('Text.', 'Text, revised.').length === 0,
    },
    {
      name: 'restamp: a moved stamp over unchanged prose with a 40-character approval passes',
      ok: restamp('Text.', 'Text.', [row(r40, hex12('a'), hex12('b'))]).length === 0,
    },
    {
      name: 'restamp CONTROL: renaming the proof id over the same ref is still a restamp',
      ok: judgeDoc({
        doc: 'd.md',
        cur: parseProofDoc(docText(hex12('b'), 'Text.', 'q'), parse),
        base: parseProofDoc(docText(hex12('a'), 'Text.', 'p'), parse),
        checked: [],
        approvals: [],
      }).some((f) => f.fail && f.kind === 'restamped'),
    },
    {
      name: 'prose: the binding comment is not prose',
      ok: prose('## A\n<!-- proof: p -->\nx') === prose('## A\n<!-- proof: p, q -->\nx'),
    },
    {
      name: 'prose: the binding comment of an .mdx page is not prose either',
      ok: prose('## A\n{/* proof: p */}\nx') === prose('## A\n{/* proof: p, q */}\nx'),
    },
    {
      name: 'prose CONTROL: another comment beside the text counts',
      ok: prose('## A\n{/* note: p */}\nx') !== prose('## A\n{/* note: q */}\nx'),
    },
    {
      name: 'binding: each page kind has its own comment, and the unproven fix names it',
      ok:
        bound(docText(hex12('a'), 'x'), 'md') === 'p|0' &&
        bound(asMdx(docText(hex12('a'), 'x')), 'mdx') === 'p|0' &&
        proofCommentForm('t.mdx').startsWith('{/*') &&
        proofCommentForm('t.md').startsWith('<!--'),
    },
    {
      name: 'binding CONTROL: the comment of the other page kind binds nothing and is one problem',
      ok:
        bound(docText(hex12('a'), 'x'), 'mdx') === '|1' &&
        bound(asMdx(docText(hex12('a'), 'x')), 'md') === '|1',
    },
    {
      name: 'ledger: one good row is read and every bad line is a problem',
      ok: ledger.rows.length === 1 && ledger.problems.length === 3,
      detail: JSON.stringify(ledger),
    },
    {
      name: 'findApproval: a short-only match reports its length',
      ok: (() => {
        const m = findApproval([row(r39)], {
          doc: 'd.md',
          section: 'A',
          proof: 'p',
          oldHash: hex12('a'),
          newHash: hex12('b'),
        });
        return m.kind === 'short' && m.length === MIN_REASON - 1;
      })(),
    },
    {
      name: 'coverage: an H2 proven through its H3 is proven; repeated unproven headings keep both ids',
      ok: coverageIds('n.md', unprovenH2(nested)).join('|') === 'n.md:B|n.md:B#2',
      detail: coverageIds('n.md', unprovenH2(nested)).join('|'),
    },
    {
      name: 'coverage CONTROL: a new unproven id is added, a fixed one is drained',
      ok: cov.added.join() === 'a.md:Y' && cov.drained.join() === 'a.md:Z',
    },
    {
      name: 'coverage CONTROL: a pending portal page with no unproven H2 is a stale exemption',
      ok: cov.stalePending.join() === 'portal-y.md',
    },
    {
      name: 'portal: portal-*.md pages are portal pages, admin-portal.md is not',
      ok: isPortalPage('portal-runs.md') && !isPortalPage('admin-portal.md'),
    },
    ...generatedCases(),
    {
      name: 'generated: every CLI_ANCHOR_PENDING reason is a BLOCKER',
      ok: Object.values(CLI_ANCHOR_PENDING).every((r) => r.startsWith('BLOCKER: ')),
    },
    {
      name: 'portal: every PORTAL_PENDING reason is a BLOCKER',
      ok: Object.values(PORTAL_PENDING).every((r) => r.startsWith('BLOCKER: ')),
    },
  ];
  requireControls('check-docs-proofs selftest', cases);
}

/** Planted controls for the generated-content judge: each plant turns the clean twin red by one change. */
function generatedCases(): ControlCase[] {
  const commands = [
    { path: ['grp', 'run'], pathKey: 'grp run', summaryKey: 'commands.grp.run.descriptionShort' },
  ];
  const groups = [
    {
      name: 'grp',
      groupDescriptionKey: 'commands.grp.description',
      groupDescriptionShortKey: 'commands.grp.descriptionShort',
    },
  ];
  const catalog = {
    'commands.grp.run.descriptionShort': 'Run it',
    'commands.grp.description': 'The group.',
    'commands.grp.descriptionShort': 'Group',
  };
  const anchors = new Set(['cli-local-group-grp', 'cli-local-grp-run']);
  const judge = (over: Partial<Parameters<typeof judgeGenerated>[0]> = {}) =>
    judgeGenerated({ commands, groups, catalog, anchors, ...over });
  const { 'commands.grp.description': _gone, ...noDescription } = catalog;
  const { 'commands.grp.descriptionShort': _short, ...noShort } = catalog;
  const { 'commands.grp.run.descriptionShort': _summary, ...noSummary } = catalog;
  return [
    { name: 'generated: a consistent contract has no finding', ok: judge().length === 0 },
    {
      name: 'generated CONTROL: a group with its description key removed is a finding',
      ok: judge({ catalog: noDescription }).some((f) => /groupDescription text/.test(f.detail)),
    },
    {
      name: 'generated CONTROL: a group with its short description key removed is a finding',
      ok: judge({ catalog: noShort }).some((f) => /groupDescriptionShort text/.test(f.detail)),
    },
    {
      name: 'generated CONTROL: a command with no summary key is a finding',
      ok: judge({ catalog: noSummary }).some((f) => /no summary text/.test(f.detail)),
    },
    {
      name: 'generated CONTROL: a command anchor removed is a finding',
      ok: judge({ anchors: new Set(['cli-local-group-grp']) }).some((f) =>
        /cli-local-grp-run/.test(f.detail)
      ),
    },
    {
      name: 'generated: a chapter of the CLI page needs no proof; CONTROL: any other heading, and the same one on another page, does',
      ok:
        isGeneratedChapter('cli-application.md', '7. {{t:cliReference.sectionTitles.job}}') &&
        !isGeneratedChapter('cli-application.md', '7. How a job ends') &&
        !isGeneratedChapter('other.md', '7. {{t:cliReference.sectionTitles.job}}'),
    },
    {
      name: 'generated CONTROL: a group anchor removed is a finding',
      ok: judge({ anchors: new Set(['cli-local-grp-run']) }).some((f) =>
        /cli-local-group-grp/.test(f.detail)
      ),
    },
    {
      name: 'generated: a pending command passes while unanchored and fails once anchored',
      ok:
        judge({
          anchors: new Set(['cli-local-group-grp']),
          pending: { 'grp run': 'BLOCKER: x' },
        }).length === 0 &&
        judge({ pending: { 'grp run': 'BLOCKER: x' } }).some((f) => /still exempts/.test(f.detail)),
    },
  ];
}

// ---- main ---------------------------------------------------------------------------------------------------------

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<number> {
  if (process.argv.includes('--selftest')) {
    await selftest();
    console.log('check-docs-proofs: selftest ok');
    return 0;
  }
  const root = path.resolve(argValue('--root') ?? REPO);
  const s = await scan(root, argValue('--base'), process.argv.includes('--partial'));
  if (s.docs === 0) {
    console.error(
      `${YELLOW}CANNOT RUN${NC} check-docs-proofs: no docs page parsed under ${path.join(root, DOCS_DIR)}; the gate is not seeing the tree, so a green would mean nothing`
    );
    return CANNOT_RUN;
  }

  const covPath = path.join(root, COVERAGE);
  if (process.argv.includes('--write-baseline')) {
    const ok = commitBaselineOnDisk({
      path: covPath,
      label: COVERAGE,
      noun: 'unproven H2 section',
      key: 'unproven',
      note: [
        'Shrink-only baseline of English docs H2 sections that bind no proof (check:ci-docs-proofs, PLAN-ui-findings-docs-proof.md D3).',
        'Ids are <doc>:<heading>. A new unproven H2 fails; a proven or removed one fails until drained with --write-baseline. portal-* pages never enter it.',
      ],
      current: s.unprovenIds,
    });
    return ok ? 0 : 1;
  }

  let baseline: string[] | undefined;
  if (!fs.existsSync(covPath))
    s.findings.push({
      doc: COVERAGE,
      kind: 'ledger',
      fail: true,
      detail: 'the coverage baseline does not exist, so no unproven section could be judged',
      fix: 'npx tsx scripts/gates/check-docs-proofs.ts --write-baseline --first-seed (a first seed only)',
    });
  else baseline = (JSON.parse(fs.readFileSync(covPath, 'utf8')).unproven ?? []) as string[];
  // With no baseline there is one finding, not one per section: every unproven H2 would read as new.
  const cov = judgeCoverage(s.unprovenIds, baseline ?? s.unprovenIds, s.portalUnproven);
  for (const id of cov.added)
    s.findings.push({
      doc: id.slice(0, id.indexOf(':')),
      kind: 'unproven',
      fail: true,
      section: id.slice(id.indexOf(':') + 1),
      detail: `the H2 "${id.slice(id.indexOf(':') + 1)}" binds no proof and is not in the coverage baseline`,
      fix: `bind it to the code it describes: declare the proof in the front matter and put ${proofCommentForm(id.slice(0, id.indexOf(':')))} right under the heading. Do not add it to the baseline.`,
    });
  for (const id of cov.drained)
    s.findings.push({
      doc: id.slice(0, id.indexOf(':')),
      kind: 'unproven',
      fail: true,
      section: id.slice(id.indexOf(':') + 1),
      detail: `the baselined H2 "${id.slice(id.indexOf(':') + 1)}" is proven or gone now`,
      fix: 'drain it: npx tsx scripts/gates/check-docs-proofs.ts --write-baseline',
    });
  for (const doc of cov.stalePending)
    s.findings.push({
      doc,
      kind: 'unproven',
      fail: true,
      detail: `PORTAL_PENDING still exempts ${doc}, which has no unproven H2 (or no longer exists)`,
      fix: 'delete its PORTAL_PENDING entry in scripts/gates/check-docs-proofs.ts',
    });

  if (partialIsVacuous(s.proofs, s.unjudged.length))
    s.findings.push({
      doc: '(partial)',
      kind: 'missing',
      fail: true,
      detail: `none of the ${s.proofs} proof(s) could be judged, so this run proves nothing`,
      fix: `check out ${[...new Set(s.unjudged.map((u) => u.submodule))].join(' and ')}`,
    });

  const failing = s.findings.filter((f) => f.fail);
  const accepted = s.findings.filter((f) => !f.fail);
  const shape =
    `${s.docs} docs page(s) (${s.mdx} .mdx), ${s.proofs} proof(s) in ${s.docsWithProofs} page(s), ` +
    `${s.h2} H2 section(s) with ${s.unprovenIds.length} unproven (baseline ${baseline?.length ?? 'MISSING'}), ` +
    `${s.approvals} approval row(s), base ${s.base ?? 'not needed (no page declares a proof)'}, ${s.generated ?? 'generated-content check did not run'}`;
  writeReport(root, s, cov, shape);

  for (const [doc, heads] of s.portalUnproven)
    if (PORTAL_PENDING[doc])
      console.log(
        `  ${YELLOW}EXEMPT${NC} ${doc}: ${heads.length} unproven H2 (${heads.join(', ')}); ${PORTAL_PENDING[doc]}`
      );
  for (const [cmd, why] of Object.entries(CLI_ANCHOR_PENDING))
    console.log(`  ${YELLOW}EXEMPT${NC} ${cmd}: no anchor in cli-application.md; ${why}`);
  for (const f of accepted)
    console.log(
      `  ${GREEN}ACCEPTED${NC} ${f.doc} [${f.kind}] ${f.section ?? ''} ${f.proofId ?? ''}: ${f.detail}`
    );
  for (const u of s.unjudged)
    console.log(
      `  ${YELLOW}NOT JUDGED${NC} ${u.doc} "${u.sections.join('", "')}" proof ${u.proofId}: ${u.ref} (${u.submodule} is not checked out)`
    );
  for (const f of failing)
    console.error(
      `  ${RED}FAIL${NC} ${f.doc}${f.line ? `:${f.line}` : ''} [${f.kind}]${f.section ? ` "${f.section}"` : ''}${f.proofId ? ` proof ${f.proofId}` : ''}: ${f.detail}${f.fix ? `\n        fix: ${f.fix}` : ''}`
    );
  const report =
    path.relative(process.cwd(), path.join(root, REPORT_DIR, 'report.md')) || REPORT_DIR;
  if (failing.length > 0) {
    console.error(
      `${RED}✗${NC} check-docs-proofs: ${failing.length} failing finding(s); ${shape}. Report: ${report}`
    );
    return 1;
  }
  if (s.unjudged.length > 0) {
    const line = `check-docs-proofs PARTIAL: ${s.proofs - s.unjudged.length} of ${s.proofs} proof(s) judged with no failure, ${s.unjudged.length} NOT JUDGED (named in this log); a full checkout judges them: npm run check:ci-docs-proofs`;
    if (process.env.GITHUB_ACTIONS === 'true') console.log(`::warning::${line}`);
    console.log(`${YELLOW}!${NC} ${line}; ${shape}. Report: ${report}`);
    return 0;
  }
  console.log(`${GREEN}✓${NC} check-docs-proofs: ${shape}. Report: ${report}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(`${RED}✗${NC} check-docs-proofs crashed: ${(e as Error).stack ?? e}`);
      process.exit(1);
    }
  );
