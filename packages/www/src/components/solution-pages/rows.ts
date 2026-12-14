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

export type LegendTone = 'muted' | 'original' | 'fork' | 'progress' | 'warning' | 'done' | 'failed';

/** A row's picture, ready to draw: a run at rest, or a diagram with its alt and legend. */
export type ResolvedRowPicture =
  | { kind: 'run'; still: StillPicture }
  | {
      kind: 'diagram';
      slug: string;
      diagramKey: string;
      alt: string;
      legend: { tone: LegendTone; text: string }[] | undefined;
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
const run = (
  family: StillPicture['family'],
  fixture: string,
  data?: StillPicture['data']
): RowPicture => ({
  kind: 'run',
  family,
  fixture,
  data,
});
const fork = (parent: string, copy: string): RowPicture => ({
  kind: 'run',
  family: 'cow-clone',
  fixture: 'repo-fork',
  set: 'fork',
  data: { parent, fork: copy },
});
const restore = (artifact: string, as: string, machine: string): RowPicture =>
  run('backup-vault', 'backup-restore', { artifact, as, machine });

/**
 * Each page's row pictures, by its catalog path, then by row key. Filled by the lead from the copy tracks'
 * picture specs (/tmp/cyber-work/rows/<TRACK>.pictures.json). Invented names only in run data, the names the
 * page's own chat uses (as in mechanism.ts). No two rows of a page share a picture.
 */
export const ROW_PICTURES: Readonly<Record<string, Readonly<Record<string, RowPicture>>>> = {
  // Copies that share the original's blocks.
  [`${SP}environmentCloning`]: {
    fork: MECHANISM,
    perTask: diagram('forDevops'),
    // A copy not yet started: it takes only its own changes on disk (the lifecycle family is not drawn on the site).
    startLater: diagram('infrastructureCosts'),
  },
  [`${SP}productionParity`]: {
    data: MECHANISM,
    running: run('inspect', 'synthetic', {
      repo: 'billing-api',
      machine: 'fra-1',
    }),
    ready: fork('billing-api', 'billing-api:debug'),
  },
  [`${SP}infrastructureCosts`]: {
    changes: MECHANISM,
    delete: run('destructive', 'frames', { repo: 'shop:loadtest' }),
    find: run('inspect', 'synthetic', {
      repo: 'shop:loadtest',
      machine: 'fra-1',
    }),
  },
  [`${SP}aiPentesting`]: {
    copy: MECHANISM,
    reach: diagram('pentestReach'),
    delete: run('destructive', 'frames', { repo: 'shop:pentest' }),
  },
  [`${SP}safeOsTesting`]: {
    copyFirst: MECHANISM,
    wholeApp: fork('mail', 'mail:patch-test'),
    // The chat deletes mail:patch-test@par-1 when the test ends.
    smallCopy: run('destructive', 'frames', { repo: 'mail:patch-test' }),
  },
  [`${SP}integrations`]: {
    // The pipeline's own fork (the chat forks shop --tag pr-482); the mechanism shows the whole lane.
    pipeline: fork('shop', 'shop:pr-482'),
    cleanup: diagram('pipelineAlwaysCleanup'),
    health: run('health-check', 'synthetic', {
      repo: 'shop:pr-482',
      machine: 'fra-1',
    }),
  },
  [`${PP}forDevops`]: {
    sharedBlocks: MECHANISM,
    copyServes: fork('billing-api', 'billing-api:upgrade'),
    goBack: diagram('devopsCheckout'),
    clusterCopy: diagram('clusterFork'),
  },
  // Findings and fixes.
  [`${SP}continuousSecurityTesting`]: {
    schedule: MECHANISM,
    signed: diagram('advisoryProbe'),
    scanner: diagram('watchOver'),
  },
  [`${SP}vulnerabilityManagement`]: {
    // The fix on a copy, as the chat makes it (billing-api --tag fix).
    copy: fork('billing-api', 'billing-api:fix'),
    verdict: diagram('exposureVerdicts'),
    promote: diagram('approvals'),
  },
  [`${PP}forAiAgents`]: {
    oneShape: MECHANISM,
    listsTools: diagram('agentMcpTools'),
    checkOnCopy: run('health-check', 'synthetic', {
      repo: 'billing-api:fix',
      machine: 'fra-1',
    }),
    passkeyOnce: diagram('approvals'),
  },
  // Backups.
  [`${SP}immutableBackups`]: {
    delayedDelete: MECHANISM,
    changedCells: {
      kind: 'run',
      family: 'backup-vault',
      fixture: 'frames',
      set: 'backup',
    },
    restoreWhole: diagram('instantRecovery'),
  },
  [`${SP}rapidRecovery`]: {
    lastClean: MECHANISM,
    sixtyThreeSeconds: restore('shop', 'shop-clean', 'fra-1'),
    evidenceKept: diagram('rapidRecoveryEvidence'),
    deleteWaits: diagram('immutableBackups'),
  },
  [`${SP}instantRecovery`]: {
    wholeBack: MECHANISM,
    healthChecked: restore('billing-api', 'billing-api-restored', 'ams-1'),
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
    // The chat's restore: shop back on par-1.
    restore: restore('shop', 'shop', 'par-1'),
    offsite: diagram('changedCellsOffsite'),
    monitor: diagram('backupSiteStatus'),
  },
  [`${SP}failoverTesting`]: {
    // The chat's drill: shop restored on hel-1 as shop-drill.
    drill: restore('shop', 'shop-drill', 'hel-1'),
    checks: run('health-check', 'synthetic', {
      repo: 'shop-drill',
      machine: 'hel-1',
    }),
    cleanup: run('destructive', 'frames', { repo: 'shop-drill' }),
  },
  [`${PP}forCtos`]: {
    // The drill as a diagram; the run picture is the page's mechanism.
    drill: diagram('failoverTesting'),
    encryptedStore: diagram('encryption'),
    exitIsCopy: run('transfer', 'migrate', {
      repo: 'shop',
      source: 'fra-1',
      target: 'hel-1',
      bytes: 2_147_483_648,
    }),
    clusterMove: diagram('kubernetesClusterMobility'),
  },
  [`${PP}forCeos`]: {
    // The page plays the rapid-recovery chat: the last clean snapshot back as a new copy.
    cleanRestore: diagram('rapidRecovery'),
    keysStayHome: diagram('dataSovereignty'),
    freeToLeave: diagram('vendorLockIn'),
    deleteWaits: diagram('immutableBackups'),
  },
  // Moves.
  [`${SP}kubernetesClusterMobility`]: {
    move: MECHANISM,
    fork: diagram('clusterFork'),
  },
  [`${SP}vendorLockIn`]: {
    move: MECHANISM,
    formats: diagram('openFormats'),
    // Any Linux machine reached over SSH (the machine-lifecycle family is not drawn on the site).
    anyLinux: diagram('serverChoice'),
  },
  [`${SP}migrationSafety`]: {
    encrypted: MECHANISM,
    failsafe: run('transfer', 'migrate', {
      repo: 'billing-api',
      source: 'fra-1',
      target: 'hel-1',
      bytes: 2_147_483_648,
    }),
    status: run('inspect', 'synthetic', {
      repo: 'billing-api',
      machine: 'fra-1',
      size: '2 GB',
    }),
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
    // The values the page's chat shows (rdc config show).
    prove: run('inspect', 'synthetic', {
      name: 'acme',
      encrypted: 'master-password',
      dataRegion: 'eu',
    }),
  },
  [`${SP}encryption`]: {
    key: MECHANISM,
    perRepo: diagram('repoKeys'),
    backups: diagram('changedCellsOffsite'),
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
  const legend = Array.isArray(node.legend)
    ? (node.legend as { tone: LegendTone; text: string }[])
    : undefined;
  return { kind: 'diagram', slug, diagramKey, alt: node.alt, legend };
}

function fromMechanism(picture: MechanismPicture | undefined, lookup: Lookup) {
  if (!picture) return undefined;
  if (picture.kind === 'diagram') return diagramOf(picture.slug, picture.diagramKey, lookup);
  const { kind: _kind, ...still } = picture;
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
  const { kind: _kind, ...still } = picture;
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
