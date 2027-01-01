/**
 * The poster of a page's video: its headline and its drawing (SPSolutionVideo.astro).
 *
 * The poster is not a picture. It is one sentence of the page, set as text, over a strip drawn by the visual kit
 * (src/scenes/posters/poster-<slug>.ts, built by scripts/build-scenes.ts), so it follows the theme, reads in all 13
 * languages and changes with the page's own words. The film's first frame stays the JPEG the player and the share
 * image use.
 *
 * THE HEADLINE IS THE PAGE'S OWN SENTENCE: a role or sector page's worry, a solution page's problem title. Five pages
 * have a question written for the poster instead (operator, 2026-12-23), marked `own`: such a sentence is said nowhere
 * else on the page, so it describes the play button for a screen reader, while the others stay silent there because the
 * page already says them as a heading or in its sample chat. The keys are written out, not put together from the slug,
 * so the key gates see each one in use.
 */
export interface VideoPoster {
  /** The translation key of the headline. */
  headline: string;
  /** The sentence is the poster's alone. */
  own?: true;
}

export const VIDEO_POSTERS: Record<string, VideoPoster> = {
  home: { headline: 'home.video.poster', own: true },
  'ai-pentesting': { headline: 'pages.solutionPages.aiPentesting.video.poster', own: true },
  'audit-trail': { headline: 'pages.solutionPages.auditTrail.problem.title' },
  'backup-verification': { headline: 'pages.solutionPages.backupVerification.problem.title' },
  'cloud-outage-protection': {
    headline: 'pages.solutionPages.cloudOutageProtection.problem.title',
  },
  'continuous-security-testing': {
    headline: 'pages.solutionPages.continuousSecurityTesting.problem.title',
  },
  'data-sovereignty': { headline: 'pages.solutionPages.dataSovereignty.problem.title' },
  encryption: { headline: 'pages.solutionPages.encryption.problem.title' },
  'environment-cloning': { headline: 'pages.solutionPages.environmentCloning.problem.title' },
  'failover-testing': { headline: 'pages.solutionPages.failoverTesting.problem.title' },
  'immutable-backups': { headline: 'pages.solutionPages.immutableBackups.problem.title' },
  'infrastructure-costs': {
    headline: 'pages.solutionPages.infrastructureCosts.video.poster',
    own: true,
  },
  'instant-recovery': { headline: 'pages.solutionPages.instantRecovery.problem.title' },
  integrations: { headline: 'pages.solutionPages.integrations.problem.title' },
  'kubernetes-cluster-mobility': {
    headline: 'pages.solutionPages.kubernetesClusterMobility.problem.title',
  },
  'migration-safety': { headline: 'pages.solutionPages.migrationSafety.problem.title' },
  'production-parity': { headline: 'pages.solutionPages.productionParity.problem.title' },
  'rapid-recovery': { headline: 'pages.solutionPages.rapidRecovery.problem.title' },
  'retention-compliance': {
    headline: 'pages.solutionPages.retentionCompliance.video.poster',
    own: true,
  },
  'safe-os-testing': { headline: 'pages.solutionPages.safeOsTesting.video.poster', own: true },
  'vendor-lock-in': { headline: 'pages.solutionPages.vendorLockIn.problem.title' },
  'vulnerability-management': {
    headline: 'pages.solutionPages.vulnerabilityManagement.problem.title',
  },
  'for-ai-agents': { headline: 'pages.personaPages.forAiAgents.worry' },
  'for-ceos': { headline: 'pages.personaPages.forCeos.worry' },
  'for-ctos': { headline: 'pages.personaPages.forCtos.worry' },
  'for-devops': { headline: 'pages.personaPages.forDevops.worry' },
  'financial-services': { headline: 'pages.sectorPages.financialServices.worry' },
  healthcare: { headline: 'pages.sectorPages.healthcare.worry' },
  'public-sector': { headline: 'pages.sectorPages.publicSector.worry' },
};

/**
 * The strip as the poster shows it: the kit's SVG file with its fixed size taken off and its box trimmed to the drawn
 * part (the kit keeps 16 units of padding, the poster has its own), held to the bottom of its row.
 */
export function posterArt(svg: string): string {
  return svg
    .replace(/ width="\d+" height="\d+"/, '')
    .replace(/ style="[^"]*"/, '')
    .replace(/viewBox="[^"]*"/, 'viewBox="10 10 380 92" preserveAspectRatio="xMidYMax meet"')
    .trim();
}
