/** Shared helpers of the plan-table tests: English templates and the cell readers. */
import { formattersFor, renderCell, type Translate } from './plan-table-render';

export const GIB = 1024 ** 3;

/** English templates for the value keys, so rendering is tested without the catalog. */
const TEMPLATES: Record<string, string> = {
  perLicense: '{{value}} per license',
  range: '{{min}} to {{max}}',
  atLeast: '{{n}} or more',
  gb: '{{n}} GB',
  tb: '{{n}} TB',
  hosted: '{{size}} Rediacc-hosted',
  unlimited: 'No limit',
  quoted: 'Set in your quote',
  quoteDefault: 'Set in your quote (default {{value}})',
  quoteDefaultPerLicense: 'Set in your quote (default {{value}} per license)',
  setupsShared:
    'Every license adds {{n}} server setups a month to one shared allowance for all your machines.',
  hostedQuoteDefault: 'Rediacc-hosted set in your quote (default {{size}})',
  included: 'Included',
  notIncluded: 'Not included',
  notApplicable: 'Not applicable',
  ownStorage: 'Your own storage',
  localOnly: 'Local storage only',
  freeMachines: 'Any machine, up to {{perMachine}} free licenses each',
  freeRepositories: 'Up to {{n}} per machine',
  freeRepositoriesTip: 'One free license per repository, {{gb}} GB each.',
  fairUse: 'Under fair use',
  noAccountNeeded: 'No account needed',
  freeProUsers: '{{n}} ({{special}} for education and open-source projects)',
  checkpointFreeLicense: 'One free license each ({{perMachine}} per machine)',
  checkpointSetup: 'One server setup each',
  notNeeded: 'Not needed',
  pass: '+{{cpus}} CPUs per pass',
  passPrice: '{{monthly}}/mo or {{annual}}/yr',
  passPriceYearly: '{{annual}}/yr',
  days: '{{days}} days',
  defaultDays: '{{days}} days by default',
  hours: '{{n}} hours',
  minutesPerDay: '{{n}} minutes a day',
  noTimeLimit: 'No time limit',
  onType: 'Starts when you type',
  container: '{{vcpu}} vCPU, {{gib}} GiB container',
  containerUpTo: 'Up to {{vcpu}} vCPU, {{gib}} GiB container',
  ownKey: 'Your own AI key',
  credits: 'Models from Rediacc: planned',
  uptime: '{{percent}}% uptime',
  serviceCredits: 'Service credits if missed',
  unpaidGrace: 'Free plan {{days}} days after an unpaid due date',
  eligibilityEnds: 'Free plan when eligibility ends',
  restoreDays: 'Rediacc-hosted backups restorable for {{days}} days',
  anyS3: 'Any S3-compatible bucket',
  keyLocal: 'Local rdc and MCP',
  keyEverywhere: 'Console, AI agents, local rdc and MCP',
  repoOwnership:
    'Stays with your organization: no free account can take it over, and a paid one only as your security level allows.',
  'retention.latest': 'latest',
  'retention.daily': 'daily',
  'retention.weekly': 'weekly',
  'retention.monthly': 'monthly',
  'retention.yearly': 'yearly',
  'retention.unlimitedLatest': 'Unlimited latest',
  'retention.keepAll': 'Or keep all, within storage',
};
export const t: Translate = (key, params = {}) => {
  const short = key.replace('pages.pricing.table.values.', '');
  const template = TEMPLATES[short];
  if (template === undefined) throw new Error(`no template for ${key}`);
  return Object.entries(params).reduce(
    (s, [k, v]) => s.replaceAll(`{{${k}}}`, String(v)),
    template
  );
};
export const en = formattersFor('en');
/** A cell that is empty, a bare zero, or a lone hyphen, en dash or em dash. */
export const BARE_ZERO_OR_DASH = new RegExp('^\\s*(0|-|\\u2014|\\u2013)?\\s*$');
export type Row = Parameters<typeof renderCell>[0];
export type Col = Parameters<typeof renderCell>[1];
export const words = (row: Row, col: Col) => renderCell(row, col, t, en).text;
export const lines = (row: Row, col: Col) => {
  const cell = renderCell(row, col, t, en);
  return cell.type === 'text' ? cell.lines.map((l) => l.text) : [cell.text];
};
