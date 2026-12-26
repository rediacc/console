/** Reports for a source tree on this computer, and the checklist for what this command cannot inspect on Windows. */

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { t } from '../../i18n/index.js';
import { changeCompose, parseCompose, structureProblems } from './compose.js';
import { engineOf, looksSecret, slug } from './names.js';
import { reason, unseen } from './notes.js';
import { buildPlan, totalSize } from './plan.js';
import { type CheckOptions, emptyReport, isPlannable, judge, sorted } from './report.js';
import { type DotnetClass, type DotnetProject, readTree, type TreeFacts } from './tree.js';
import type { AppReport, ImportReport, Note, Verdict } from './types.js';

const CHECKLIST = [
  'inventory',
  'dotnetModern',
  'dotnetFramework',
  'windowsParts',
  'sqlServer',
  'paths',
  'next',
] as const;

/** What an AI agent or a person checks on a Windows source by hand, one statement per item. */
export const windowsChecklist = (): Note[] =>
  CHECKLIST.map((code) => ({ code, message: t(`commands.repo.importCheck.checklist.${code}`) }));

const DOTNET_VERDICT: Record<DotnetClass, Verdict> = {
  modern: 'needs-container',
  framework: 'cannot-move',
  windows: 'cannot-move',
  library: 'unknown',
  unknown: 'unknown',
};

function dotnetApp(project: DotnetProject): AppReport {
  const report = emptyReport(path.basename(project.file).replace(/\.\w+proj$/i, ''), 'source-tree');
  report.verdict = DOTNET_VERDICT[project.class];
  report.reasons.push(
    reason(`dotnet.${project.class}`, {
      file: project.file,
      targets: project.targets.join(', ') || '-',
    })
  );
  if (project.windowsParts.length > 0) {
    report.reasons.push(reason('windowsParts', { parts: project.windowsParts.join(', ') }));
  }
  return report;
}

/** The images, databases and environment names a compose file declares. */
function describe(report: AppReport, doc: Record<string, unknown>): void {
  const services = Object.entries(
    doc.services as Record<string, { image?: unknown; environment?: unknown } | null>
  );
  const names: string[] = [];
  for (const [name, service] of services) {
    names.push(...environmentNames(service?.environment));
    if (typeof service?.image !== 'string') continue;
    const ref = service.image;
    report.images.push({ ref, architecture: null, sizeBytes: null, builtLocally: false });
    const engine = engineOf(ref);
    if (engine) report.databases.push({ service: name, engine: engine.name, running: null });
  }
  report.environmentNames = sorted(names);
  report.secretNames = report.environmentNames.filter(looksSecret);
}

/** One compose file of the tree: judged like a running project, with no container to ask about data. */
async function composeApp(
  file: string,
  tree: TreeFacts,
  options: CheckOptions
): Promise<AppReport> {
  const dir = path.dirname(file);
  const report = emptyReport(path.basename(dir), 'compose');
  const text = await fs.readFile(file, 'utf8').catch(() => undefined);
  const doc = text === undefined ? undefined : parseCompose(text);
  if (text === undefined || !doc) {
    report.reasons.push(reason('composeUnreadable'));
    return report;
  }
  const problems = structureProblems(doc);
  if (problems.length > 0) {
    report.reasons.push(reason('composeStructure', { what: problems.join(', ') }));
    return report;
  }
  describe(report, doc);
  const changed = await changeCompose(doc, {
    // A Windows path is not a compose path; the tree is judged as if it sat at a fixed one.
    projectDir: process.platform === 'win32' ? '/project' : dir,
    containers: [],
    sizes: new Map(),
    accept: options.accept,
  });
  report.data = changed.data;
  report.changes = changed.changes;
  if (changed.data.some((d) => !d.insideProject)) report.reasons.push(reason('dataElsewhere'));
  await judge(report, text, changed, options.accept);
  if (isPlannable(report.verdict)) {
    const total = totalSize(report, dir === tree.root ? tree.sizeBytes : null);
    report.plan = buildPlan({
      repository: slug(report.name),
      target: options.target,
      source: options.source,
      localTree: dir,
      copies: [],
      files: new Set(),
      secretFiles: changed.secretFiles,
      running: [],
      dumps: [],
      variables: [],
      compose: null,
      knownBytes: total.bytes,
      sizeComplete: total.complete,
    });
  }
  return report;
}

/** The names of a service's `environment`, in either syntax; the values are dropped here. */
function environmentNames(environment: unknown): string[] {
  if (Array.isArray(environment)) return environment.map((e) => String(e).split('=')[0]);
  return typeof environment === 'object' && environment !== null ? Object.keys(environment) : [];
}

export async function checkTree(
  root: string,
  options: CheckOptions
): Promise<Pick<ImportReport, 'apps' | 'listeners' | 'notSeen' | 'checklist'>> {
  const tree = await readTree(root);
  const apps: AppReport[] = [];
  for (const file of tree.composeFiles) apps.push(await composeApp(file, tree, options));
  for (const project of tree.dotnet) apps.push(dotnetApp(project));
  if (apps.length === 0) {
    const report = emptyReport(path.basename(tree.root), 'source-tree');
    if (tree.dockerfiles.length > 0) {
      report.verdict = 'needs-changes';
      report.reasons.push(
        reason('dockerfileOnly', { file: path.relative(tree.root, tree.dockerfiles[0]) })
      );
    } else if (tree.languages.length > 0) {
      report.verdict = 'needs-container';
      report.reasons.push(reason('noDockerfile', { languages: tree.languages.join(', ') }));
    } else {
      report.reasons.push(reason('nothingKnown'));
    }
    apps.push(report);
  }
  const notSeen = [unseen('treeOnly')];
  if (!tree.complete) notSeen.push(unseen('treeIncomplete'));
  return {
    apps,
    listeners: [],
    notSeen,
    checklist: tree.dotnet.length > 0 ? windowsChecklist() : [],
  };
}
