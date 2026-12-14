/**
 * A page's own "See the mechanism" explainer (fact-check section C, operator direction 2026-12-14): every solution
 * and persona page keeps the disclosure, each with its own words and its own picture. The one shared copy-on-write
 * note and drawing used to show on every page, off-topic wherever nothing forks and wrong on Ceph.
 *
 * - The words: `<page>.mechanism.note` in the catalog (pages.solutionPages.<key> or pages.personaPages.<key>), one
 *   to three short sentences, translated like any other copy.
 * - The picture: MECHANISM_PICTURES below, by the page's catalog path. Kept in code, not in the catalog, so a
 *   translation can never point at another picture. A run picture is a family's synthetic fixture drawn at rest
 *   (live/RunStill.astro, captioned as an illustration); a diagram is one of the redrawn textless diagrams
 *   (visual/DiagramFigure.astro, its alt from visual.diagrams.<key>.alt).
 */

import type { Language } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import type { StillPicture } from '../live/home-acts';

export type MechanismPicture =
  | ({ kind: 'run' } & StillPicture)
  | { kind: 'diagram'; slug: string; diagramKey: string };

export interface PageMechanism {
  note: string;
  picture: MechanismPicture | undefined;
}

// Invented names only (BRIEF section 1), the names each page's own chat uses (src/data/sample-chats/solutions/,
// config/persona-pages.ts), so the picture and the chat above it name the same repo. A fixture's own names never
// reach the page (family-replay-data.ts). No two pages draw the same picture.
const fork = (parent: string, copy: string): MechanismPicture => ({
  kind: 'run',
  family: 'cow-clone',
  fixture: 'repo-fork',
  set: 'fork',
  data: { parent, fork: copy },
});
const restore = (artifact: string, as: string, machine: string): MechanismPicture => ({
  kind: 'run',
  family: 'backup-vault',
  fixture: 'backup-restore',
  data: { artifact, as, machine },
});
const diagram = (slug: string, diagramKey: string): MechanismPicture => ({
  kind: 'diagram',
  slug,
  diagramKey,
});

const SP = 'pages.solutionPages.';
const PP = 'pages.personaPages.';

/** Each page's picture, by its catalog path: what honestly shows that page's mechanism. */
export const MECHANISM_PICTURES: Readonly<Record<string, MechanismPicture>> = {
  // Copies that share the original's blocks: the fork run where the page is about the copy itself.
  [`${SP}environmentCloning`]: fork('billing-api', 'billing-api:upgrade'),
  [`${SP}aiPentesting`]: fork('shop', 'shop:pentest'),
  [`${SP}infrastructureCosts`]: {
    kind: 'run',
    family: 'destructive',
    fixture: 'frames',
    data: { repo: 'shop:loadtest' },
  },
  [`${SP}productionParity`]: diagram('production-parity', 'productionParity'),
  [`${SP}safeOsTesting`]: diagram('safe-os-testing', 'safeOsTesting'),
  [`${SP}integrations`]: diagram('integrations', 'integrations'),
  [`${PP}forDevops`]: diagram('for-devops', 'forDevops'),
  // Findings and fixes.
  [`${SP}continuousSecurityTesting`]: diagram(
    'continuous-security-testing',
    'continuousSecurityTesting'
  ),
  [`${SP}vulnerabilityManagement`]: diagram('vulnerability-management', 'vulnerabilityManagement'),
  [`${PP}forAiAgents`]: diagram('for-ai-agents', 'forAiAgents'),
  // Backups: changed cells uploaded, encrypted; a restore as a new copy; a backup checked; the rules kept.
  [`${SP}immutableBackups`]: {
    kind: 'run',
    family: 'backup-vault',
    fixture: 'frames',
    set: 'backup',
  },
  [`${SP}instantRecovery`]: restore('billing-api', 'billing-api-restored', 'ams-1'),
  [`${PP}forCeos`]: restore('shop', 'shop-clean', 'fra-1'),
  [`${PP}forCtos`]: restore('mail', 'mail-drill', 'par-1'),
  [`${SP}rapidRecovery`]: diagram('rapid-recovery', 'rapidRecovery'),
  [`${SP}cloudOutageProtection`]: diagram('cloud-outage-protection', 'cloudOutageProtection'),
  [`${SP}failoverTesting`]: diagram('failover-testing', 'failoverTesting'),
  [`${SP}backupVerification`]: diagram('backup-verification', 'backupVerification'),
  [`${SP}retentionCompliance`]: diagram('retention-compliance', 'retentionCompliance'),
  // Moves: copied while it serves, a short stop at the end.
  [`${SP}vendorLockIn`]: {
    kind: 'run',
    family: 'transfer',
    fixture: 'migrate',
    set: 'migrate',
    // The move chat's fixed pair on the server (regions.ts FIXED_PAIR).
    data: { repo: 'mail', source: 'fra-1', target: 'par-1', bytes: 2_147_483_648 },
  },
  [`${SP}migrationSafety`]: diagram('migration-safety', 'migrationSafety'),
  [`${SP}kubernetesClusterMobility`]: diagram(
    'kubernetes-cluster-mobility',
    'kubernetesClusterMobility'
  ),
  // Where the keys are, and the audit chain.
  [`${SP}auditTrail`]: diagram('audit-trail', 'auditTrail'),
  [`${SP}dataSovereignty`]: diagram('data-sovereignty', 'dataSovereignty'),
  [`${SP}encryption`]: diagram('encryption', 'encryption'),
};

/** The page's mechanism in `lang`, or undefined when the catalog has no note for it. */
export function mechanismOf(lang: Language, contentPath: string): PageMechanism | undefined {
  const { to } = createTranslator(lang);
  // Literal roots, so the dead-key gate can see which branch each page reads.
  const node = contentPath.startsWith(PP)
    ? to(`pages.personaPages.${contentPath.slice(PP.length)}.mechanism` as never)
    : to(`pages.solutionPages.${contentPath.slice(SP.length)}.mechanism` as never);
  const own = node as unknown as { note?: unknown } | undefined;
  if (typeof own?.note !== 'string' || own.note.length === 0) return undefined;
  return { note: own.note, picture: MECHANISM_PICTURES[contentPath] };
}
