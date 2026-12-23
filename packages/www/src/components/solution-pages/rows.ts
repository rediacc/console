/**
 * A page's showcase rows (operator direction 2026-12-14: every solution and persona page gets 3 or 4 visible
 * illustrated rows, like the /ai page): a heading, at most two plain sentences and a large picture each, rendered
 * by SolutionTemplate.astro with visual/FeatureShowcase.astro.
 *
 * - The words: `<page>.rows.<rowKey>.{heading,body}` in the catalog (pages.solutionPages.<key> or
 *   pages.personaPages.<key>), in catalog order, translated like any other copy.
 * - The pictures: ROW_PICTURES below, by the page's catalog path and the row's key. Kept in code, not in the
 *   catalog, so a translation can never point at another picture, as MECHANISM_PICTURES does (mechanism.ts).
 *   - `{ kind: 'mechanism' }`: the page's own mechanism picture (MECHANISM_PICTURES[<the same page>]).
 *   - `{ kind: 'diagram', key }`: a textless diagram, alt and legend from visual.diagrams.<key>; the file is
 *     src/assets/images/diagrams/<kebab-case key>.svg unless `slug` names it.
 *   - `{ kind: 'run', family, fixture, data }`: a family's synthetic fixture drawn at rest (live/RunStill.astro),
 *     captioned once as an illustration.
 * A row with no picture entry, or whose picture cannot resolve (no mechanism picture, a diagram without alt),
 * renders with its words only: a row never borrows another page's or another row's picture. A page with no rows
 * in the catalog renders no section.
 */

import type { Language } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import type { StillPicture } from '../live/home-acts';
import { MECHANISM_PICTURES, type MechanismPicture } from './mechanism';

export type RowPicture =
  | { kind: 'mechanism' }
  | { kind: 'diagram'; key: string; slug?: string }
  | ({ kind: 'run' } & StillPicture);

export type LegendTone =
  'muted' | 'original' | 'fork' | 'progress' | 'warning' | 'waiting' | 'done' | 'failed';

/** A legend item: its tone, its words and, for a kit scene, the line style its role is drawn with. */
export type LegendItem = {
  tone: LegendTone;
  text: string;
  line?: 'solid' | 'dashed' | 'struck';
  /** The kit legend mark the swatch draws (tick, cross, stop, key ...); a block when absent. */
  mark?: string;
  /** The EmptySlot meaning the item explains. */
  empty?: 'nothing' | 'no-access' | 'not-run';
};

/** A row's picture, ready to draw: a run at rest, or a diagram with its alt and legend. */
export type ResolvedRowPicture =
  | { kind: 'run'; still: StillPicture }
  | {
      kind: 'diagram';
      slug: string;
      diagramKey: string;
      alt: string;
      legend: LegendItem[] | undefined;
    };

export interface ShowcaseRow {
  key: string;
  heading: string;
  body: string | undefined;
  picture: ResolvedRowPicture | undefined;
}

const SP = 'pages.solutionPages.';
const PP = 'pages.personaPages.';

const MECHANISM: RowPicture = { kind: 'mechanism' };
const diagram = (key: string): RowPicture => ({ kind: 'diagram', key });

/**
 * Each page's row pictures, by its catalog path, then by row key. Filled by the lead from the copy tracks'
 * picture specs (/tmp/cyber-work/rows/<TRACK>.pictures.json). Invented names only in run data, the names the
 * page's own chat uses (as in mechanism.ts). No two rows of a page share a picture.
 */
export const ROW_PICTURES: Readonly<Record<string, Readonly<Record<string, RowPicture>>>> = {
  // Rows review r1: no row draws a run or status card any more. Rows review r2: no picture is shared between
  // pages; forkTimeline stays environment-cloning's own.
  // Copies that share the original's blocks.
  [`${SP}environmentCloning`]: {
    // The fork run stays in the page's mechanism disclosure; the row shows the measured timing.
    fork: diagram('forkTimeline'),
    perTask: diagram('forDevops'),
    startLater: diagram('copyStartLater'),
  },
  [`${SP}productionParity`]: {
    data: MECHANISM,
    running: diagram('liveContainers'),
    // The copy is quick, the app's start is the wait.
    ready: diagram('parityReady'),
  },
  [`${SP}infrastructureCosts`]: {
    changes: MECHANISM,
    delete: diagram('spaceReturned'),
    find: diagram('copiesWithSizes'),
  },
  [`${SP}aiPentesting`]: {
    copy: MECHANISM,
    reach: diagram('pentestReach'),
    delete: diagram('secretsStripped'),
  },
  [`${SP}safeOsTesting`]: {
    copyFirst: MECHANISM,
    wholeApp: diagram('wholeAppCopy'),
    smallCopy: diagram('smallCopyDisk'),
  },
  [`${SP}integrations`]: {
    pipeline: diagram('ciJobCopy'),
    cleanup: diagram('pipelineAlwaysCleanup'),
    health: diagram('exitCodeGate'),
  },
  [`${PP}forDevops`]: {
    sharedBlocks: diagram('devopsManyCopies'),
    // The 12 s split into its steps: 8.5 s is the app's own start.
    copyServes: diagram('devopsForkSteps'),
    goBack: diagram('devopsCheckout'),
    clusterCopy: diagram('clusterNoReprovision'),
  },
  // Findings and fixes.
  [`${SP}continuousSecurityTesting`]: {
    schedule: MECHANISM,
    signed: diagram('advisoryProbe'),
    // The advisory opens a case, worked on in its chat (watchOver stays the /ai page's).
    scanner: diagram('findingCase'),
  },
  [`${SP}vulnerabilityManagement`]: {
    copy: diagram('patchTestClosed'),
    verdict: diagram('exposureVerdicts'),
    promote: diagram('promoteKeepsOld'),
  },
  [`${PP}forAiAgents`]: {
    // The six limits (agent-guardrails.ts): four drawn, two as cards; the tool list in "How it connects".
    copyFirst: diagram('agentFixOnCopy'),
    approval: diagram('agentTargetChanged'),
    // The agent's copy reaches only registries and listed hosts; the original is never restricted.
    copyReach: diagram('agentCopyReach'),
    // A remote agent's access: its tools, its expiry (7 days by default, at most 30), revoked one or all.
    scopedAccess: diagram('agentAccessGrant'),
    listsTools: diagram('agentMcpTools'),
  },
  // Backups.
  [`${SP}immutableBackups`]: {
    delayedDelete: MECHANISM,
    changedCells: diagram('backupRunsIncremental'),
    restoreWhole: diagram('storeSurvivesRestore'),
  },
  [`${SP}rapidRecovery`]: {
    lastClean: MECHANISM,
    sixtyThreeSeconds: diagram('restoreMeasured'),
    evidenceKept: diagram('rapidRecoveryEvidence'),
    // The row's claim (copy track RFC): a machine's own grant can only add backups.
    deleteWaits: diagram('createOnly'),
  },
  [`${SP}instantRecovery`]: {
    // The page's own picture: containers, data, settings and network back from one snapshot.
    wholeBack: MECHANISM,
    healthChecked: diagram('restoreHealthGate'),
    whereItLands: diagram('instantRecoveryTargets'),
  },
  [`${SP}retentionCompliance`]: {
    previewFirst: MECHANISM,
    newestKept: diagram('retentionNewestKept'),
    ruleChangeWaits: diagram('retentionRuleChange'),
  },
  [`${SP}backupVerification`]: {
    testRestore: MECHANISM,
    checkCadence: diagram('backupCheckCadence'),
    failureReaches: diagram('backupFailureAlert'),
  },
  [`${SP}cloudOutageProtection`]: {
    // The failed site, the outside store, the app restored on a healthy site.
    restore: MECHANISM,
    offsite: diagram('changedCellsOffsite'),
    monitor: diagram('backupSiteStatus'),
  },
  [`${SP}failoverTesting`]: {
    // Production serving beside the drill on the standby.
    drill: MECHANISM,
    checks: diagram('perServiceVerdicts'),
    cleanup: diagram('standbyDiskFreed'),
  },
  [`${PP}forCtos`]: {
    drill: diagram('ctoDrillCycle'),
    exitIsCopy: diagram('ctoProviderCopy'),
    // The row's claim (copy track RFC): agents get fewer rights, and every decision is logged.
    clusterMove: diagram('agentRightsLog'),
    // One server, several servers, shared storage, clusters, in plain words.
    beyondOneServer: diagram('ctoBeyondOneServer'),
  },
  [`${PP}forCeos`]: {
    // One flow each, three legend lines at most.
    cleanRestore: diagram('ceoRecover'),
    keysStayHome: diagram('ceoKeys'),
    freeToLeave: diagram('ceoLeave'),
    deleteWaits: diagram('ceoDeleteUndo'),
  },
  // Moves.
  [`${SP}kubernetesClusterMobility`]: {
    move: MECHANISM,
    fork: diagram('clusterFork'),
  },
  [`${SP}vendorLockIn`]: {
    move: MECHANISM,
    formats: diagram('openFormats'),
    anyLinux: diagram('plainLinuxBox'),
  },
  [`${SP}migrationSafety`]: {
    encrypted: MECHANISM,
    failsafe: diagram('failedMove'),
    status: diagram('moveStatusFirst'),
  },
  // Keys and the audit chain.
  [`${SP}auditTrail`]: {
    chain: MECHANISM,
    events: diagram('auditEvents'),
    portal: diagram('portalRecord'),
  },
  [`${SP}dataSovereignty`]: {
    keys: MECHANISM,
    host: diagram('serverChoice'),
    prove: diagram('configWhereLives'),
    account: diagram('accountOnYourServer'),
  },
  [`${SP}encryption`]: {
    key: MECHANISM,
    perRepo: diagram('repoKeys'),
    backups: diagram('cellsLockedBeforeLeave'),
  },
};

/** `secretsRedaction` -> `secrets-redaction`, the diagram file naming (src/assets/images/diagrams/). */
export function diagramSlug(key: string): string {
  return key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

type Lookup = (key: string) => unknown;

function diagramOf(
  slug: string,
  diagramKey: string,
  lookup: Lookup
): ResolvedRowPicture | undefined {
  const node = lookup(`visual.diagrams.${diagramKey}`) as
    | { alt?: unknown; legend?: unknown }
    | undefined;
  // A diagram without its alt is not drawn: the picture's words are its only text (operator ruling L4).
  if (typeof node?.alt !== 'string' || node.alt.length === 0) return undefined;
  const legend = Array.isArray(node.legend) ? (node.legend as LegendItem[]) : undefined;
  return { kind: 'diagram', slug, diagramKey, alt: node.alt, legend };
}

function fromMechanism(picture: MechanismPicture | undefined, lookup: Lookup) {
  if (!picture) return undefined;
  if (picture.kind === 'diagram') return diagramOf(picture.slug, picture.diagramKey, lookup);
  const { kind: droppedKind, ...still } = picture;
  return { kind: 'run', still } satisfies ResolvedRowPicture;
}

/** One row's picture on the page at `contentPath`: only that page's own entries, never a fallback. */
export function resolveRowPicture(
  contentPath: string,
  rowKey: string,
  lookup: Lookup,
  pictures: Readonly<Record<string, Readonly<Record<string, RowPicture>>>> = ROW_PICTURES,
  mechanisms: Readonly<Record<string, MechanismPicture>> = MECHANISM_PICTURES
): ResolvedRowPicture | undefined {
  const own = Object.hasOwn(pictures, contentPath) ? pictures[contentPath] : undefined;
  const picture = own && Object.hasOwn(own, rowKey) ? own[rowKey] : undefined;
  if (!picture) return undefined;
  if (picture.kind === 'mechanism') {
    return fromMechanism(
      Object.hasOwn(mechanisms, contentPath) ? mechanisms[contentPath] : undefined,
      lookup
    );
  }
  if (picture.kind === 'diagram') {
    return diagramOf(picture.slug ?? diagramSlug(picture.key), picture.key, lookup);
  }
  const { kind: droppedKind, ...still } = picture;
  return { kind: 'run', still };
}

/** The rows of a page's `rows` subtree, in catalog order; rows without a heading are skipped. */
export function resolveRows(
  contentPath: string,
  rowsNode: unknown,
  lookup: Lookup,
  pictures: Readonly<Record<string, Readonly<Record<string, RowPicture>>>> = ROW_PICTURES,
  mechanisms: Readonly<Record<string, MechanismPicture>> = MECHANISM_PICTURES
): ShowcaseRow[] {
  if (!rowsNode || typeof rowsNode !== 'object' || Array.isArray(rowsNode)) return [];
  const rows: ShowcaseRow[] = [];
  for (const [key, value] of Object.entries(rowsNode as Record<string, unknown>)) {
    const row = value as { heading?: unknown; body?: unknown } | undefined;
    if (typeof row?.heading !== 'string' || row.heading.length === 0) continue;
    rows.push({
      key,
      heading: row.heading,
      body: typeof row.body === 'string' && row.body.length > 0 ? row.body : undefined,
      picture: resolveRowPicture(contentPath, key, lookup, pictures, mechanisms),
    });
  }
  return rows;
}

/** The page's showcase rows in `lang`; empty when the catalog has none for it. */
export function rowsOf(lang: Language, contentPath: string): ShowcaseRow[] {
  const { to } = createTranslator(lang);
  // Literal roots, so the dead-key gate can see which branch each page reads.
  const node = contentPath.startsWith(PP)
    ? to(`pages.personaPages.${contentPath.slice(PP.length)}.rows` as never)
    : to(`pages.solutionPages.${contentPath.slice(SP.length)}.rows` as never);
  return resolveRows(contentPath, node, (key) => to(key as never));
}
