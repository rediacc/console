/** The controls of SOC 2 and ISO 27001 that the settings of an organization name as their evidence (security-levels.ts). */

/** SOC 2 Trust Services Criteria the registry may cite (closed; checked against legal-soc2.md by X3). */
export const SOC2_CONTROLS = [
  'CC6.1',
  'CC6.2',
  'CC6.3',
  'CC6.6',
  'CC6.7',
  'CC7.2',
  'CC7.3',
  'CC8.1',
] as const;
export type Soc2Control = (typeof SOC2_CONTROLS)[number];

/** ISO/IEC 27001:2022 Annex A controls the registry may cite (closed; checked against legal-iso27001.md by X3). */
export const ISO27001_CONTROLS = [
  'A.5.15',
  'A.5.16',
  'A.5.17',
  'A.5.18',
  'A.5.24',
  'A.8.2',
  'A.8.5',
  'A.8.15',
  'A.8.16',
] as const;
export type Iso27001Control = (typeof ISO27001_CONTROLS)[number];
