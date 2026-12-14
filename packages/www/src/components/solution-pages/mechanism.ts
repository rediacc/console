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

// Invented names only (BRIEF section 1). A fixture's own names never reach the page (family-replay-data.ts).
const FORK: MechanismPicture = {
  kind: 'run',
  family: 'cow-clone',
  fixture: 'repo-fork',
  set: 'fork',
  data: { parent: 'billing-api', fork: 'billing-api:copy' },
};
const UPLOAD: MechanismPicture = {
  kind: 'run',
  family: 'backup-vault',
  fixture: 'frames',
  set: 'backup',
};
const RESTORE: MechanismPicture = {
  kind: 'run',
  family: 'backup-vault',
  fixture: 'backup-restore',
};
const MOVE: MechanismPicture = {
  kind: 'run',
  family: 'transfer',
  fixture: 'migrate',
  set: 'migrate',
  data: { repo: 'billing-api', source: 'fra-1', target: 'hel-1', bytes: 2_147_483_648 },
};
const CHECK: MechanismPicture = { kind: 'run', family: 'health-check', fixture: 'synthetic' };
const READ: MechanismPicture = { kind: 'run', family: 'inspect', fixture: 'synthetic' };
const diagram = (slug: string, diagramKey: string): MechanismPicture => ({
  kind: 'diagram',
  slug,
  diagramKey,
});

const SP = 'pages.solutionPages.';
const PP = 'pages.personaPages.';

/** Each page's picture, by its catalog path: what honestly shows that page's mechanism. */
export const MECHANISM_PICTURES: Readonly<Record<string, MechanismPicture>> = {
  // A copy that shares the original's blocks.
  [`${SP}environmentCloning`]: FORK,
  [`${SP}productionParity`]: FORK,
  [`${SP}infrastructureCosts`]: FORK,
  [`${SP}aiPentesting`]: FORK,
  [`${SP}safeOsTesting`]: FORK,
  [`${SP}integrations`]: FORK,
  [`${PP}forDevops`]: FORK,
  // A finding checked again and again; a fix whose production step waits for the passkey.
  [`${SP}continuousSecurityTesting`]: diagram('watch-over', 'watchOver'),
  [`${SP}vulnerabilityManagement`]: diagram('approvals', 'approvals'),
  [`${PP}forAiAgents`]: diagram('approvals', 'approvals'),
  // Backups: changed cells uploaded, encrypted; a restore as a new copy; a backup checked.
  [`${SP}immutableBackups`]: UPLOAD,
  [`${SP}cloudOutageProtection`]: RESTORE,
  [`${SP}rapidRecovery`]: RESTORE,
  [`${SP}instantRecovery`]: RESTORE,
  [`${SP}failoverTesting`]: RESTORE,
  [`${PP}forCtos`]: RESTORE,
  [`${PP}forCeos`]: RESTORE,
  [`${SP}backupVerification`]: CHECK,
  [`${SP}retentionCompliance`]: READ,
  // A move: copied while it serves, a short stop at the end.
  [`${SP}migrationSafety`]: MOVE,
  [`${SP}vendorLockIn`]: MOVE,
  [`${SP}kubernetesClusterMobility`]: {
    ...MOVE,
    data: { repo: 'prod', source: 'fra-1', target: 'ams-1' },
  },
  // Reads: the audit chain, where the keys are.
  [`${SP}auditTrail`]: READ,
  [`${SP}dataSovereignty`]: READ,
  [`${SP}encryption`]: READ,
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
