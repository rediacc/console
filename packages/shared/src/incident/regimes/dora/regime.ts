/**
 * The DORA regime (D1 and D3 of PLAN-dora-incident-reporting): major ICT-incident reporting
 * under Regulation (EU) 2022/2554 Art. 19, with the clocks of Delegated Regulation (EU) 2025/301
 * and the templates of Implementing Regulation (EU) 2025/302. A paid add-on, never included.
 */

import type { RegimeDefinition, RegimeStage } from '../types.js';
import { assess, type DoraAssessmentInputs, doraAssessmentInputs } from './assessment.js';
import { DoraSettingsSchema, doraClocks } from './clocks.js';
import { ANNEX_I_FIELDS } from './report.js';

const STAGES: readonly RegimeStage[] = [
  {
    id: 'initial',
    labelKey: 'regimeReport.dora.stage.initial',
    repeatable: false,
    anchor: { kind: 'classification' },
  },
  {
    id: 'intermediate',
    labelKey: 'regimeReport.dora.stage.intermediate',
    repeatable: true,
    anchor: { kind: 'submission', stage: 'initial' },
  },
  {
    id: 'final',
    labelKey: 'regimeReport.dora.stage.final',
    repeatable: false,
    anchor: { kind: 'submission', stage: 'intermediate' },
  },
  {
    id: 'reclassification',
    labelKey: 'regimeReport.dora.stage.reclassification',
    repeatable: false,
    anchor: { kind: 'classification' },
  },
  {
    id: 'cyber_threat',
    labelKey: 'regimeReport.dora.stage.cyberThreat',
    repeatable: false,
    anchor: { kind: 'awareness' },
  },
  {
    id: 'delay_notice',
    labelKey: 'regimeReport.dora.stage.delayNotice',
    repeatable: true,
    anchor: { kind: 'awareness' },
  },
];

export const DORA_REGIME: RegimeDefinition = {
  id: 'dora',
  version: '2025/302 of 2024-10-23',
  name: 'DORA',
  sources: [
    {
      title: 'Regulation (EU) 2022/2554 (DORA), Article 19',
      url: 'http://data.europa.eu/eli/reg/2022/2554/oj',
      retrievedAt: '2026-12-14',
    },
    {
      title: 'Commission Delegated Regulation (EU) 2025/301, Article 5 (time limits)',
      url: 'http://data.europa.eu/eli/reg_del/2025/301/oj',
      retrievedAt: '2026-12-14',
    },
    {
      title: 'Commission Implementing Regulation (EU) 2025/302, Annexes I to III (templates)',
      url: 'http://data.europa.eu/eli/reg_impl/2025/302/oj',
      retrievedAt: '2026-12-14',
    },
  ],
  stages: STAGES,
  clocks: doraClocks,
  templateFields: ANNEX_I_FIELDS.map((f) => f.number),
  // The Annex I field map lands with DR12.
  fieldMap: {},
  orgSettings: DoraSettingsSchema,
  incidentSettings: DoraSettingsSchema,
  assessment: {
    inputs: doraAssessmentInputs,
    assess: (inputs) => assess(inputs as DoraAssessmentInputs),
  },
  access: { addOn: 'regime-dora' },
  exports: ['json', 'pdf', 'csv', 'stix'],
};
