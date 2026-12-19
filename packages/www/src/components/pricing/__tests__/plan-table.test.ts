/**
 * The plan table's cells are generated from the shared plan constants. These tests pin each
 * row to the constant (or the mirrored service term) it reads, so a change in packages/shared
 * moves the page with it, and a hand-typed number on the page has nowhere to live.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CREDIT_USD } from '@rediacc/shared/ai-credits';
import { planDisplayName } from '@rediacc/shared/subscription';
import {
  FREE_PROFESSIONAL_LIMITS,
  FREE_PROFESSIONAL_MACHINES_AT_ONCE,
  FREE_PROFESSIONAL_SPECIAL_USER_CAP,
  LARGE_MACHINE_PASS,
  PLAN_BACKUP_KEEP_WITHIN,
  PLAN_CAPS,
  PLAN_DELEGATION_CERT_DEFAULT_DAYS,
  PLAN_DELEGATION_CERT_MAX_DAYS,
  PLAN_FEATURES,
  PLAN_FLOATING_LICENCES,
  PLAN_LIMITS,
  PLAN_METADATA,
  SUBSCRIPTION_CONFIG,
} from '@rediacc/shared/subscription/constants';
import { ONPREM_FREE_TIER_LIMITS } from '@rediacc/shared/subscription/onprem-free-tier';
import { describe, expect, it } from 'vitest';
import { annualSavingsPercent, buildPlans, pricedPlans } from '../../pricing-plans';
import {
  COLUMN_DEFS,
  creditsPerUsd,
  FOLD_COLUMNS,
  FOLD_PAID_GROUP,
  FOLD_QUALIFY_GROUP,
  FOLD_SECTIONS,
  firstTier,
  formattersFor,
  freeProfessionalFacts,
  isMarkRow,
  MAIN_COLUMNS,
  MAIN_ROWS,
  mergeBand,
  mergeRun,
  renderCell,
  rowLabel,
  SERVICE_TERMS,
  type Translate,
  workedExample,
} from '../plan-table';

const GIB = 1024 ** 3;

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
  days: '{{days}} days',
  defaultDays: '{{days}} days by default',
  hours: '{{n}} hours',
  minutesPerDay: '{{n}} minutes a day',
  noTimeLimit: 'No time limit',
  container: '{{vcpu}} vCPU, {{gib}} GiB container',
  containerUpTo: 'Up to {{vcpu}} vCPU, {{gib}} GiB container',
  ownKey: 'Your own AI key',
  credits: 'Rediacc AI credits, prepaid by invoice',
  uptime: '{{percent}}% uptime',
  serviceCredits: 'Service credits if missed',
  unpaidGrace: 'Free plan {{days}} days after an unpaid due date',
  eligibilityEnds: 'Free plan when eligibility ends',
  restoreDays: 'Rediacc-hosted backups restorable for {{days}} days',
  anyS3: 'Any S3-compatible bucket',
  keyLocal: 'Local rdc and MCP',
  keyEverywhere: 'Console, AI agents, local rdc and MCP',
  'retention.latest': 'latest',
  'retention.daily': 'daily',
  'retention.weekly': 'weekly',
  'retention.monthly': 'monthly',
  'retention.yearly': 'yearly',
  'retention.unlimitedLatest': 'Unlimited latest',
  'retention.keepAll': 'Or keep all, within storage',
};
const t: Translate = (key, params = {}) => {
  const short = key.replace('pages.pricing.table.values.', '');
  const template = TEMPLATES[short];
  if (template === undefined) throw new Error(`no template for ${key}`);
  return Object.entries(params).reduce(
    (s, [k, v]) => s.replaceAll(`{{${k}}}`, String(v)),
    template
  );
};
const en = formattersFor('en');
/** A cell that is empty, a bare zero, or a lone hyphen, en dash or em dash. */
const BARE_ZERO_OR_DASH = new RegExp('^\\s*(0|-|\\u2014|\\u2013)?\\s*$');
type Row = Parameters<typeof renderCell>[0];
type Col = Parameters<typeof renderCell>[1];
const words = (row: Row, col: Col) => renderCell(row, col, t, en).text;
const lines = (row: Row, col: Col) => {
  const cell = renderCell(row, col, t, en);
  return cell.type === 'text' ? cell.lines.map((l) => l.text) : [cell.text];
};

describe('the visible rows', () => {
  it('has the six rows and the five columns of the two groups', () => {
    expect(MAIN_ROWS).toEqual([
      'machines',
      'repositories',
      'repoSize',
      'setups',
      'users',
      'backupStorage',
    ]);
    expect(MAIN_COLUMNS).toEqual(['free', 'community', 'professional', 'business', 'enterprise']);
  });

  it('reads machines in use from the floating-licence ranges', () => {
    expect(words('machines', 'professional')).toBe(
      `${PLAN_FLOATING_LICENCES.PROFESSIONAL.min} to ${PLAN_FLOATING_LICENCES.PROFESSIONAL.max}`
    );
    expect(words('machines', 'enterprise')).toBe(
      `${PLAN_FLOATING_LICENCES.ENTERPRISE.min} or more`
    );
    expect(words('machines', 'community')).toBe('1');
    expect(words('machines', 'free')).toBe(
      `Any machine, up to ${ONPREM_FREE_TIER_LIMITS.maxUnexpiredPerMachine} free licenses each`
    );
  });

  it('says "per license" exactly on the dimensions that scale per licence', () => {
    expect(words('repositories', 'professional')).toBe(
      `${PLAN_CAPS.PROFESSIONAL.maxRepositories} per license`
    );
    expect(words('setups', 'professional')).toBe(
      `${en.number(PLAN_LIMITS.PROFESSIONAL.maxRepoLicenseIssuancesPerMonth)} per license`
    );
    expect(words('repositories', 'community')).toBe(String(PLAN_CAPS.COMMUNITY.maxRepositories));
    expect(words('users', 'professional')).toBe(String(PLAN_CAPS.PROFESSIONAL.maxUsers));
  });

  it('renders the null caps as words: Enterprise repositories and Business users have no limit', () => {
    // Operator decision 2026-12-17: the account server enforces no Enterprise repository cap.
    expect(PLAN_CAPS.ENTERPRISE.maxRepositories).toBeNull();
    expect(words('repositories', 'enterprise')).toBe('No limit');
    expect(words('users', 'business')).toBe('No limit');
  });

  it('shows the repository size in GB, and whole terabytes as TB', () => {
    expect(words('repoSize', 'free')).toBe(`${PLAN_LIMITS.FREE.maxRepositorySizeGb} GB`);
    expect(words('repoSize', 'business')).toBe(`${PLAN_LIMITS.BUSINESS.maxRepositorySizeGb} GB`);
  });

  it('reads each Enterprise figure a quote may raise as its default (operator decision 2026-12-17)', () => {
    const tb = (gb: number) => `${en.number(gb / 1024)} TB`;
    expect(words('repoSize', 'enterprise')).toBe(
      `Set in your quote (default ${tb(PLAN_LIMITS.ENTERPRISE.maxRepositorySizeGb)})`
    );
    expect(words('repoSize', 'enterprise')).toBe('Set in your quote (default 1 TB)');
    expect(words('setups', 'enterprise')).toBe('Set in your quote (default 15,000)');
    expect(words('setups', 'enterprise')).toBe(
      `Set in your quote (default ${en.number(PLAN_LIMITS.ENTERPRISE.maxRepoLicenseIssuancesPerMonth)})`
    );
    expect(lines('backupStorage', 'enterprise')).toEqual([
      'Your own storage',
      'Rediacc-hosted set in your quote (default 2 TB)',
    ]);
    expect(words('backupStorage', 'enterprise')).toBe(
      'Your own storage; Rediacc-hosted set in your quote (default 2 TB)'
    );
    expect(words('forensics', 'enterprise')).toBe('Set in your quote (default 512 GB)');
    // The fixed Enterprise figures keep their plain values (control).
    expect(words('machines', 'enterprise')).toBe('40 or more');
    expect(words('destinations', 'enterprise')).toBe(String(SERVICE_TERMS.backupStores.ENTERPRISE));
    expect(words('offline', 'enterprise')).not.toMatch(/quote/);
    expect(words('retention', 'enterprise')).not.toMatch(/quote/);
    expect(words('window', 'enterprise')).not.toMatch(/quote/);
    expect(words('console', 'enterprise')).not.toMatch(/quote/);
    // No other plan reads a quote default (control).
    for (const col of FOLD_COLUMNS.filter((c) => c !== 'enterprise')) {
      for (const row of ['repoSize', 'setups', 'backupStorage', 'forensics'] as const) {
        expect(words(row, col), `${row}/${col}`).not.toMatch(/quote/);
      }
    }
  });

  it('gives the no-account column words: three repositories a machine, no account for users', () => {
    expect(words('repositories', 'free')).toBe(
      `Up to ${ONPREM_FREE_TIER_LIMITS.maxUnexpiredPerMachine} per machine`
    );
    const repos = renderCell('repositories', 'free', t, en);
    expect(repos.type === 'text' && repos.tip).toBe(
      `One free license per repository, ${ONPREM_FREE_TIER_LIMITS.maxRepositorySizeGb} GB each.`
    );
    const users = renderCell('users', 'free', t, en);
    expect(users.type === 'text' && users.lines).toEqual([
      { text: 'No account needed', muted: true },
    ]);
  });

  it('shows backup storage as own storage plus the hosted quota, one line each', () => {
    expect(lines('backupStorage', 'free')).toEqual(['Local storage only']);
    expect(PLAN_LIMITS.COMMUNITY.storageQuotaBytes).toBe(0);
    expect(lines('backupStorage', 'community')).toEqual(['Your own storage']);
    expect(lines('backupStorage', 'professional')).toEqual([
      'Your own storage',
      `${PLAN_LIMITS.PROFESSIONAL.storageQuotaBytes / GIB} GB Rediacc-hosted per license`,
    ]);
    expect(lines('backupStorage', 'professionalFree')).toEqual([
      'Your own storage',
      `${FREE_PROFESSIONAL_LIMITS.storageQuotaBytes / GIB} GB Rediacc-hosted`,
    ]);
  });

  it('never renders a bare 0 or a dash as text: a missing thing is a mark with a word for screen readers', () => {
    const markWord: Record<string, string> = { yes: 'Included', no: 'Not included' };
    const allRows = Object.values(FOLD_SECTIONS).flat();
    const cellsOf = (col: Col) =>
      allRows.map((row) => ({ where: `${row}/${col}`, cell: renderCell(row, col, t, en) }));
    const cells = FOLD_COLUMNS.flatMap(cellsOf);
    for (const { where, cell } of cells) {
      expect(cell.text, where).not.toMatch(BARE_ZERO_OR_DASH);
      expect(cell.text, where).toBe(markWord[cell.type] ?? cell.text);
    }
  });
});

describe("the calculator's Enterprise limits (operator decision 2026-12-17)", () => {
  const calculator = readFileSync(
    fileURLToPath(new URL('../PricingCalculator.astro', import.meta.url)),
    'utf8'
  );

  it('reads every Enterprise limit from the table cells, so both say the same words', () => {
    expect(calculator).toContain(
      "renderCell(row, 'enterprise', tableText, formattersFor(lang)).text"
    );
    for (const [key, row] of [
      ['maxUsers', 'users'],
      ['maxRepositories', 'repositories'],
      ['maxRepositorySizeGb', 'repoSize'],
      ['maxCpusPerMachine', 'cpus'],
      ['maxRepoLicenseIssuancesPerMonth', 'setups'],
    ] as const) {
      expect(calculator, key).toContain(`${key}: '${row}'`);
    }
    expect(calculator).toContain(
      "resolution.tier === 'ENTERPRISE' && labels.enterpriseLimits[key]"
    );
  });

  it('no longer says "quoted" for the Enterprise repository size (control)', () => {
    expect(calculator).not.toContain('sizeQuoted');
  });
});

describe('the fold', () => {
  it('lists checkpoints in the usage section: a free license each without an account, one setup each with one', () => {
    expect(FOLD_SECTIONS.usage).toContain('checkpoints');
    expect(FOLD_SECTIONS.usage.indexOf('checkpoints')).toBe(
      FOLD_SECTIONS.usage.indexOf('setups') + 1
    );
    expect(words('checkpoints', 'free')).toBe(
      `One free license each (${ONPREM_FREE_TIER_LIMITS.maxUnexpiredPerMachine} per machine)`
    );
    for (const col of FOLD_COLUMNS.filter((c) => c !== 'free')) {
      expect(words('checkpoints', col), col).toBe('One server setup each');
    }
  });

  it('gives free Professional its own column with the free-eligible limits', () => {
    // Operator decision 2026-12-17: 2 users, education and open-source projects 10.
    expect(words('users', 'professionalFree')).toBe(
      `${FREE_PROFESSIONAL_LIMITS.maxUsers} (${FREE_PROFESSIONAL_SPECIAL_USER_CAP} for education and open-source projects)`
    );
    expect(words('users', 'professionalFree')).toBe(
      '2 (10 for education and open-source projects)'
    );
    expect(words('repositories', 'professionalFree')).toBe(
      String(FREE_PROFESSIONAL_LIMITS.maxRepositories)
    );
    expect(words('cpus', 'professionalFree')).toBe(
      String(FREE_PROFESSIONAL_LIMITS.maxCpusPerMachine)
    );
    expect(words('forensics', 'professionalFree')).toBe('6.25 GB');
    // Operator decision 2026-12-17: 3 machines active at once (was 1); the repositories above stay 25, unscaled.
    expect(words('machines', 'professionalFree')).toBe(String(FREE_PROFESSIONAL_MACHINES_AT_ONCE));
    expect(words('machines', 'professionalFree')).toBe('3');
    expect(renderCell('passes', 'professionalFree', t, en).type).toBe('no');
  });

  it('gives free Professional its own group between Free and Paid, next to Professional', () => {
    expect(FOLD_QUALIFY_GROUP).toEqual(['professionalFree']);
    expect(FOLD_PAID_GROUP).not.toContain('professionalFree');
    expect(FOLD_COLUMNS.indexOf('professionalFree') + 1).toBe(FOLD_COLUMNS.indexOf('professional'));
  });

  it('reads the identity rows from PLAN_FEATURES and the audit row from PLAN_METADATA.paid, a merged row only where all its flags hold', () => {
    const yes = (ok: boolean) => (ok ? 'Included' : 'Not included');
    for (const [col, code] of [
      ['community', 'COMMUNITY'],
      ['professional', 'PROFESSIONAL'],
      ['business', 'BUSINESS'],
      ['enterprise', 'ENTERPRISE'],
    ] as const) {
      const f = PLAN_FEATURES[code];
      expect(words('auditLog', col)).toBe(yes(PLAN_METADATA[code].paid));
      expect(words('orgSso', col)).toBe(yes(f.orgSso));
      expect(words('ssoDirectory', col)).toBe(yes(f.ssoEnforcement && f.scim && f.groupMapping));
      expect(words('domainsJit', col)).toBe(yes(f.verifiedDomains && f.jitProvisioning));
      // The merges lose nothing today: the merged flags agree on every plan.
      expect(f.ssoEnforcement).toBe(f.scim);
      expect(f.scim).toBe(f.groupMapping);
      expect(f.verifiedDomains).toBe(f.jitProvisioning);
    }
  });

  it('keeps only rows a plan or the code backs, in a staircase per section', () => {
    const rows = Object.values(FOLD_SECTIONS).flat();
    expect(rows).toHaveLength(27);
    for (const gone of [
      'permissionGroups',
      'ceph',
      'queue',
      'advancedAnalytics',
      'customBranding',
      'prioritySupport',
      'socialSignIn',
      'phoneSupport',
      'enterpriseSupport',
    ]) {
      expect(rows).not.toContain(gone);
    }
    for (const section of Object.values(FOLD_SECTIONS)) {
      const tiers = section.map(firstTier);
      expect(tiers).toEqual([...tiers].sort((a, b) => a - b));
    }
    expect(isMarkRow('auditLog')).toBe(true);
    expect(isMarkRow('machines')).toBe(false);
  });

  it('prices the large-machine pass from LARGE_MACHINE_PASS on the paid columns only', () => {
    expect(lines('passes', 'business')).toEqual([
      `+${LARGE_MACHINE_PASS.cpusPerPass} CPUs per pass`,
      `$${LARGE_MACHINE_PASS.monthlyPriceCents / 100}/mo or $${LARGE_MACHINE_PASS.annualPriceCents / 100}/yr`,
    ]);
    expect(renderCell('passes', 'community', t, en).type).toBe('no');
    expect(words('passes', 'enterprise')).toBe('Not needed');
  });

  it('reads license file validity, maximum and default, from the delegation certificate tables', () => {
    expect(lines('offline', 'business')).toEqual([
      `${PLAN_DELEGATION_CERT_MAX_DAYS.BUSINESS} days`,
      `${PLAN_DELEGATION_CERT_DEFAULT_DAYS.BUSINESS} days by default`,
    ]);
    expect(renderCell('offline', 'free', t, en).type).toBe('no');
  });

  it('lists retention with the unlimited latest count and the keep-all option of the paid plans', () => {
    expect(words('retention', 'free')).toBe('Not applicable');
    expect(lines('retention', 'community')).toEqual(['3 latest · 7 daily']);
    expect(lines('retention', 'professional')).toEqual([
      'Unlimited latest · 7 daily · 4 weekly · 6 monthly',
      'Or keep all, within storage',
    ]);
  });

  it('reads the keep-everything window from PLAN_BACKUP_KEEP_WITHIN', () => {
    const shown = FOLD_COLUMNS.map((col) => words('window', col));
    expect(shown).toEqual([
      'Not applicable',
      '24 hours',
      '72 hours',
      '72 hours',
      '7 days',
      '30 days',
    ]);
    expect(PLAN_BACKUP_KEEP_WITHIN.ENTERPRISE.limitSeconds).toBe(30 * 24 * 3600);
  });

  it('counts backup destinations from the store limits, local only without an account', () => {
    expect(FOLD_COLUMNS.map((col) => words('destinations', col))).toEqual([
      'Local storage only',
      String(SERVICE_TERMS.backupStores.COMMUNITY),
      String(SERVICE_TERMS.backupStores.PROFESSIONAL),
      String(SERVICE_TERMS.backupStores.PROFESSIONAL),
      String(SERVICE_TERMS.backupStores.BUSINESS),
      String(SERVICE_TERMS.backupStores.ENTERPRISE),
    ]);
  });

  it('meters the hosted console on the free plans and sizes it up on Business and Enterprise', () => {
    expect(renderCell('console', 'free', t, en).type).toBe('no');
    expect(lines('console', 'community')).toEqual([
      '15 minutes a day',
      '0.25 vCPU, 1 GiB container',
    ]);
    expect(lines('console', 'professionalFree')[0]).toBe('15 minutes a day');
    expect(lines('console', 'professional')).toEqual([
      'No time limit',
      '0.25 vCPU, 1 GiB container',
    ]);
    expect(lines('console', 'business')).toEqual([
      'No time limit',
      'Up to 0.5 vCPU, 4 GiB container',
    ]);
    // The Rediacc-hosted AI agents follow the console's meter; the local rdc mcp is in the row tip.
    expect(FOLD_COLUMNS.map((col) => words('agents', col))).toEqual([
      'Not included',
      '15 minutes a day',
      '15 minutes a day',
      'No time limit',
      'No time limit',
      'No time limit',
    ]);
    for (const col of FOLD_COLUMNS) {
      expect(lines('console', col)[0], col).toBe(
        col === 'free' ? 'Not included' : words('agents', col)
      );
    }
    // Hosted agents, console and AI all start on the Free plan, so the stable staircase keeps their order.
    expect(FOLD_SECTIONS.console).toEqual(['agents', 'console', 'ai']);
    expect(firstTier('agents')).toBe(FOLD_COLUMNS.indexOf('community'));
    expect(lines('ai', 'professional')).toEqual(['Your own AI key']);
    expect(lines('ai', 'business')).toEqual([
      'Your own AI key',
      'Rediacc AI credits, prepaid by invoice',
    ]);
  });

  it('commits uptime on the paid subscriptions only, and grants the grace period above the floor', () => {
    expect(FOLD_COLUMNS.map((col) => renderCell('sla', col, t, en).type)).toEqual([
      'no',
      'no',
      'no',
      'text',
      'text',
      'text',
    ]);
    expect(lines('sla', 'business')).toEqual(['99.5% uptime', 'Service credits if missed']);
    expect(words('grace', 'community')).toBe('Not applicable');
    // PLAN-pricing-billing-upgrade R3 (7-day grace after the due date) and R5 (30 days to restore), not SUBSCRIPTION_CONFIG.
    expect(SUBSCRIPTION_CONFIG.degradedPlan).toBe('COMMUNITY');
    expect(lines('grace', 'professional')).toEqual([
      `Free plan ${SERVICE_TERMS.lapse.unpaidGraceDays} days after an unpaid due date`,
      `Rediacc-hosted backups restorable for ${SERVICE_TERMS.lapse.hostedRestoreDays} days`,
    ]);
    expect(lines('grace', 'professionalFree')[0]).toBe('Free plan when eligibility ends');
    expect(words('grace', 'enterprise')).toBe('Set in your quote');
  });
});

describe('row labels', () => {
  it('gives Repositories and Largest repository a visible example, and Repositories a picture caption', () => {
    const tt: Translate = (key) => key;
    const repos = rowLabel('repositories', tt, en);
    expect(repos.example).toBe('pages.pricing.table.rows.repositories.example');
    expect(repos.caption).toBe('pages.pricing.table.rows.repositories.caption');
    expect(rowLabel('repoSize', tt, en).example).toBe('pages.pricing.table.rows.repoSize.example');
    expect(rowLabel('users', tt, en).example).toBeUndefined();
  });
});

describe('bring your own', () => {
  it('lists servers, GPU, backup storage, AI key and identity provider in one section', () => {
    expect([...FOLD_SECTIONS.byo].sort((a, b) => a.localeCompare(b))).toEqual([
      'byoAiKey',
      'byoBackup',
      'byoGpu',
      'byoServers',
      'orgSso',
    ]);
    expect(FOLD_COLUMNS.map((col) => renderCell('byoServers', col, t, en).type)).toEqual(
      Array(6).fill('yes')
    );
    expect(FOLD_COLUMNS.map((col) => renderCell('byoGpu', col, t, en).type)).toEqual(
      Array(6).fill('yes')
    );
    expect(words('byoBackup', 'free')).toBe('Local storage only');
    expect(words('byoBackup', 'community')).toBe('Any S3-compatible bucket');
    expect(lines('byoAiKey', 'free')).toEqual(['Local rdc and MCP']);
    for (const col of FOLD_COLUMNS.filter((c) => c !== 'free')) {
      expect(lines('byoAiKey', col), col).toEqual(['Console, AI agents, local rdc and MCP']);
    }
    // "Never metered" and "no Rediacc charge" are said once, in the section note and the tips.
    for (const row of FOLD_SECTIONS.byo) {
      for (const col of FOLD_COLUMNS) {
        expect(words(row, col), `${row}/${col}`).not.toMatch(/metered|charge/i);
      }
    }
  });
});

describe('merged runs in the fold', () => {
  const fullRows = ['byoServers', 'byoGpu'] as const;
  const tailRows = ['byoAiKey', 'byoBackup', 'checkpoints'] as const;

  it('never merges a row where every plan has the same fact: each cell shows its own check', () => {
    for (const row of fullRows) {
      expect(mergeRun(row, FOLD_COLUMNS), row).toBeNull();
      expect(mergeBand(row, FOLD_COLUMNS, t, en), row).toBeNull();
      for (const col of FOLD_COLUMNS) expect(words(row, col), col).toBe('Included');
    }
  });

  it('merges every column but No account where those agree, and shows the value only', () => {
    for (const row of tailRows) {
      expect(mergeRun(row, FOLD_COLUMNS), row).toEqual({ from: 1, span: 5 });
      const band = mergeBand(row, FOLD_COLUMNS, t, en);
      expect(band?.mark, row).toBe(false);
      expect(band?.label, row).toBe(words(row, 'community'));
    }
  });

  it('never merges a staircase row, and the six visible rows never merge', () => {
    // Snapshots kept, the lapse terms, the console size, backup storage, machines, hosted agents.
    for (const row of [
      'retention',
      'grace',
      'console',
      'backupStorage',
      'machines',
      'agents',
    ] as const) {
      expect(mergeRun(row, FOLD_COLUMNS), row).toBeNull();
    }
    for (const row of MAIN_ROWS) {
      expect(mergeRun(row, FOLD_COLUMNS), row).toBeNull();
      expect(mergeRun(row, MAIN_COLUMNS), row).toBeNull();
    }
  });

  it('merges exactly the three tail rows of the fold (own AI key, backup storage, checkpoints)', () => {
    const merged = Object.values(FOLD_SECTIONS)
      .flat()
      .filter((row) => mergeRun(row, FOLD_COLUMNS) !== null);
    expect([...merged].sort((a, b) => a.localeCompare(b))).toEqual(
      [...tailRows].sort((a, b) => a.localeCompare(b))
    );
  });

  it('gives every cell in a run the same non-empty words', () => {
    for (const row of Object.values(FOLD_SECTIONS).flat()) {
      const run = mergeRun(row, FOLD_COLUMNS);
      if (!run) continue;
      const texts = FOLD_COLUMNS.slice(run.from, run.from + run.span).map((col) => words(row, col));
      expect(texts[0], row).not.toMatch(BARE_ZERO_OR_DASH);
      expect(new Set(texts).size, row).toBe(1);
    }
  });
});

describe('the worked example and the strips', () => {
  it('multiplies the most self-serve Professional licences by the per-licence caps', () => {
    const max = PLAN_FLOATING_LICENCES.PROFESSIONAL.max ?? 0;
    expect(workedExample()).toEqual({
      licenses: max,
      repositories: (PLAN_CAPS.PROFESSIONAL.maxRepositories ?? 0) * max,
      setups: PLAN_LIMITS.PROFESSIONAL.maxRepoLicenseIssuancesPerMonth * max,
    });
    // The operator's example: 5 licenses = 500 repositories, 10,000 setups a month.
    expect(workedExample()).toEqual({ licenses: 5, repositories: 500, setups: 10000 });
  });

  it('states the free Professional limits from FREE_PROFESSIONAL_LIMITS', () => {
    expect(freeProfessionalFacts()).toEqual({
      machines: FREE_PROFESSIONAL_MACHINES_AT_ONCE,
      users: FREE_PROFESSIONAL_LIMITS.maxUsers,
      specialUsers: FREE_PROFESSIONAL_SPECIAL_USER_CAP,
      repositories: FREE_PROFESSIONAL_LIMITS.maxRepositories,
      setups: FREE_PROFESSIONAL_LIMITS.maxRepoLicenseIssuancesPerMonth,
      storageGb: FREE_PROFESSIONAL_LIMITS.storageQuotaBytes / GIB,
    });
  });
});

describe('the column names', () => {
  // The page reads localized names from the catalog; the English ones must be the shared public names.
  it('match planDisplayName in the English catalog', () => {
    const en = JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../../../i18n/translations/en.json', import.meta.url)),
        'utf8'
      )
    ).pages.pricing.plans;
    const shown = {
      free: en.free.short,
      community: en.community.short,
      professionalFree: en.professionalFree.name,
      professional: en.professional.name,
      business: en.business.name,
      enterprise: en.enterprise.name,
    };
    const short = new Set(['free', 'community']);
    for (const col of FOLD_COLUMNS) {
      const { code, basis } = COLUMN_DEFS[col];
      expect(shown[col], col).toBe(planDisplayName(code, basis, { short: short.has(col) }));
    }
    expect(en.professionalFree.short).toBe(
      planDisplayName('PROFESSIONAL', 'free-eligible', { short: true })
    );
    expect(en.free.name).toBe(planDisplayName('FREE'));
    expect(en.community.name).toBe(planDisplayName('COMMUNITY'));
  });
});

describe('the AI models tip (operator decision 2026-12-17)', () => {
  // The tip once read "1 credit = 0 USD": f.number rounds CREDIT_USD (a tenth of a cent) to two decimals.
  const tipParams = (lang: string) => {
    let seen: Record<string, string | number> = {};
    const capture: Translate = (_key, params = {}) => {
      seen = params;
      return '';
    };
    rowLabel('ai', capture, formattersFor(lang));
    return seen;
  };

  it('states whole credits per dollar, derived from CREDIT_USD', () => {
    expect(creditsPerUsd()).toBe(Math.round(1 / CREDIT_USD));
    expect(creditsPerUsd()).toBeGreaterThan(1);
    const params = tipParams('en');
    expect(params.credits).toBe(new Intl.NumberFormat('en-US').format(1 / CREDIT_USD));
    expect(params.usd).toBe('1');
    expect(`${params.credits} credits = ${params.usd} USD`).toBe('1,000 credits = 1 USD');
  });

  it('formats the credit count for the locale and never prints a zero rate', () => {
    expect(tipParams('de').credits).toBe(new Intl.NumberFormat('de').format(creditsPerUsd()));
    for (const lang of ['en', 'de', 'fr', 'tr', 'ja', 'ar']) {
      const { credits, usd } = tipParams(lang);
      expect(String(usd), lang).not.toMatch(/^0([.,]0*)?$/);
      expect(String(credits), lang).not.toMatch(/^0([.,]0*)?$/);
    }
  });
});

describe('the annual saving (operator decision 2026-12-17)', () => {
  it('is one whole percent from PLAN_PRICING: the smallest saving among the priced plans', () => {
    const savings = pricedPlans(buildPlans()).map((p) => (1 - p.annual / (p.monthly * 12)) * 100);
    expect(savings.length).toBeGreaterThan(1);
    expect(annualSavingsPercent()).toBe(Math.round(Math.min(...savings)));
    expect(annualSavingsPercent()).toBe(13);
  });

  it('the toggle badge and the billing FAQ read it, and no one recomputes it from the markup', () => {
    const read = (rel: string) =>
      readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
    const toggle = read('../../BillingToggle.astro');
    expect(toggle).toContain('annualSavingsPercent()');
    expect(toggle).not.toContain('MONTHLY_BILLING_MARKUP');
    expect(read('../../../pages/[lang]/pricing.astro')).toContain(
      'percent: annualSavingsPercent(allPlans)'
    );
  });
});

describe('the plan-ending windows mirror the account server', () => {
  // private/account is a submodule that every lane checks out; a missing one fails here instead of skipping.
  const servicePath = fileURLToPath(
    new URL(
      '../../../../../../private/account/src/services/subscription.service.ts',
      import.meta.url
    )
  );

  it('soft landing and the repository license tail', () => {
    expect(
      existsSync(servicePath),
      `private/account is not checked out: ${servicePath} is missing (git submodule update --init private/account)`
    ).toBe(true);
    const service = readFileSync(servicePath, 'utf8');
    expect(service).toContain(`SOFT_LANDING_DAYS = ${SERVICE_TERMS.lapse.softLandingDays};`);
    expect(service).toContain(`+ ${SERVICE_TERMS.lapse.repoLicenseAfterEndDays} * day;`);
  });
});
