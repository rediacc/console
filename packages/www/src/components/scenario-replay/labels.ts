import type { ReplayLabels } from './types';

type T = (key: string, params?: Record<string, string | number>) => string;

/** Resolves the replay's chrome strings through a translator; every key is a literal for the key-usage gate. */
export function replayLabels(t: T): ReplayLabels {
  return {
    caption: (p) => t('scenarioReplay.caption', p),
    recordedInEnglish: t('scenarioReplay.recordedInEnglish'),
    you: t('scenarioReplay.you'),
    assistant: t('scenarioReplay.assistant'),
    commandRan: t('scenarioReplay.commandRan'),
    rows: (count) => t('scenarioReplay.rows', { count }),
    outcome: {
      ok: t('scenarioReplay.outcome.ok'),
      warnings: t('scenarioReplay.outcome.warnings'),
      failed: t('scenarioReplay.outcome.failed'),
      refused: t('scenarioReplay.outcome.refused'),
      held: t('scenarioReplay.outcome.held'),
      rejected: t('scenarioReplay.outcome.rejected'),
    },
    answered: t('scenarioReplay.answered'),
    skipped: t('scenarioReplay.skipped'),
    cancelled: t('scenarioReplay.cancelled'),
    submitted: t('scenarioReplay.submitted'),
    hiddenFromAi: t('scenarioReplay.hiddenFromAi'),
    secretProvided: t('scenarioReplay.secretProvided'),
    secretEmpty: t('scenarioReplay.secretEmpty'),
    error: t('scenarioReplay.error'),
    revealNext: t('scenarioReplay.revealNext'),
    revealAll: t('scenarioReplay.revealAll'),
    stepOf: (p) => t('scenarioReplay.stepOf', p),
    duration: (seconds) => t('scenarioReplay.duration', { seconds }),
  };
}
