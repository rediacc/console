/**
 * The plan table's cells are generated from the shared plan constants. These tests pin each
 * row to the constant (or the mirrored service term) it reads, so a change in packages/shared
 * moves the page with it, and a hand-typed number on the page has nowhere to live.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AI_KEPT_AWAKE_MINUTES } from '@rediacc/shared/ai/kept-awake';
import {
  FREE_ACCOUNT_MACHINES,
  FREE_PROFESSIONAL_LIMITS,
  FREE_PROFESSIONAL_MACHINES,
  FREE_PROFESSIONAL_SPECIAL_USER_CAP,
  LARGE_MACHINE_PASS,
  MACHINES_PER_LICENSE,
  PLAN_BACKUP_KEEP_WITHIN,
  PLAN_CAPS,
  PLAN_DELEGATION_CERT_DEFAULT_DAYS,
  PLAN_DELEGATION_CERT_MAX_DAYS,
  PLAN_FEATURES,
  PLAN_LIMITS,
  PLAN_METADATA,
  SUBSCRIPTION_CONFIG,
} from '@rediacc/shared/subscription/constants';
import { ONPREM_FREE_TIER_LIMITS } from '@rediacc/shared/subscription/onprem-free-tier';
import { describe, expect, it } from 'vitest';
import {
  FOLD_COLUMNS,
  FOLD_PAID_GROUP,
  FOLD_QUALIFY_GROUP,
  MAIN_COLUMNS,
  MAIN_ROWS,
  SERVICE_TERMS,
} from '../plan-table';
import { FOLD_SECTIONS, firstTier, isMarkRow } from '../plan-table-facts';
import { renderCell } from '../plan-table-render';
import { BARE_ZERO_OR_DASH, type Col, en, GIB, lines, t, words } from '../plan-table-test-kit';

describe('the visible rows', () => {
  it('has the seven rows and the five columns of the two groups', () => {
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

  it('reads the machines a plan covers from the constants', () => {
    for (const col of ['professional', 'business', 'enterprise'] as const) {
      expect(words('machines', col), col).toBe(`${MACHINES_PER_LICENSE} per license`);
    }
    expect(words('machines', 'community')).toBe(String(FREE_ACCOUNT_MACHINES));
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
    const setups = en.number(PLAN_LIMITS.ENTERPRISE.maxRepoLicenseIssuancesPerMonth);
    expect(setups).toBe('5,000');
    // Operator decision 2026-12-26: the figure is for each license, and all machines share the allowance.
    expect(lines('setups', 'enterprise')).toEqual([
      `Set in your quote (default ${setups} per license)`,
      `Every license adds ${setups} server setups a month to one shared allowance for all your machines.`,
    ]);
    expect(lines('backupStorage', 'enterprise')).toEqual([
      'Your own storage',
      'Rediacc-hosted set in your quote (default 2 TB)',
    ]);
    expect(words('backupStorage', 'enterprise')).toBe(
      'Your own storage; Rediacc-hosted set in your quote (default 2 TB)'
    );
    expect(words('forensics', 'enterprise')).toBe('Set in your quote (default 512 GB)');
    // The fixed Enterprise figures keep their plain values (control).
    expect(words('machines', 'enterprise')).toBe('5 per license');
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
    const markWord: Record<string, string> = {
      yes: 'Included',
      no: 'Not included',
    };
    const allRows = Object.values(FOLD_SECTIONS).flat();
    const cellsOf = (col: Col) =>
      allRows.map((row) => ({
        where: `${row}/${col}`,
        cell: renderCell(row, col, t, en),
      }));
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
    expect(calculator).toContain("renderCell(row, 'enterprise', tableText, formattersFor(lang))");
    // The first line, the figure: the sentence under it belongs to the table.
    expect(calculator).toContain("cell.type === 'text' ? cell.lines[0].text : cell.text");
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
    // Its own number of machines, unscaled like the 25 repositories above.
    expect(words('machines', 'professionalFree')).toBe(String(FREE_PROFESSIONAL_MACHINES));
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
    expect(rows).toHaveLength(23);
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
    // Plain commas, read the same on screen and by a screen reader (the "3 latest·" and lone "," of the old
    // separators).
    expect(lines('retention', 'community')).toEqual(['3 latest, 7 daily']);
    expect(lines('retention', 'professional')).toEqual([
      'Unlimited latest, 7 daily, 4 weekly, 6 monthly',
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

  it('names the sizes that the containers start with', () => {
    const sizing = readFileSync(
      fileURLToPath(new URL('../../../../../../workers/proxy/src/sizing.ts', import.meta.url)),
      'utf8'
    );
    for (const size of ['light', 'heavy'] as const) {
      const found = new RegExp(
        `${size}: \\{ instance: \\{ vcpu: ([\\d.]+), memoryMib: (\\d+)`
      ).exec(sizing);
      expect(SERVICE_TERMS.console[size], size).toEqual({
        vcpu: Number(found?.[1]),
        gib: Number(found?.[2]) / 1024,
      });
    }
  });

  it('has no hosted console on the Free plan, meters it on free Professional and sizes it up on Business and Enterprise', () => {
    // The flag that the account server refuses by (console-entitlement.service.ts).
    expect(PLAN_METADATA.COMMUNITY.webConsole).toBe(false);
    for (const col of ['free', 'community'] as const) {
      for (const row of ['console', 'awake', 'agents', 'ai'] as const) {
        expect(renderCell(row, col, t, en).type, `${row}/${col}`).toBe('no');
      }
    }
    expect(lines('console', 'professionalFree')).toEqual([
      '15 minutes a day',
      '1 vCPU, 1 GiB container',
    ]);
    expect(lines('console', 'professional')).toEqual(['No time limit', '1 vCPU, 1 GiB container']);
    expect(lines('console', 'business')).toEqual([
      'No time limit',
      'Up to 1 vCPU, 4 GiB container',
    ]);
    // The Rediacc-hosted AI agents follow the console's meter; the local rdc mcp is in the row tip.
    expect(FOLD_COLUMNS.map((col) => words('agents', col))).toEqual([
      'Not included',
      'Not included',
      '15 minutes a day',
      'No time limit',
      'No time limit',
      'No time limit',
    ]);
    for (const col of FOLD_COLUMNS) {
      expect(lines('console', col)[0], col).toBe(words('agents', col));
    }
    // Hosted agents, console and AI all start on free Professional, so the stable staircase keeps their order.
    expect(FOLD_SECTIONS.console).toEqual(['agents', 'console', 'awake', 'ai']);
    // The number is the one the chat works with. Free Professional is promised no time.
    expect(FOLD_COLUMNS.map((col) => words('awake', col))).toEqual([
      ...['Not included', 'Not included', 'Starts when you type'],
      ...Array(3).fill(`${AI_KEPT_AWAKE_MINUTES} minutes`),
    ]);
    expect(firstTier('agents')).toBe(FOLD_COLUMNS.indexOf('professionalFree'));
    expect(lines('ai', 'professional')).toEqual(['Your own AI key']);
    // Only the plans that the account server entitles have the credits.
    for (const code of ['PROFESSIONAL', 'BUSINESS', 'ENTERPRISE'] as const) {
      expect((SERVICE_TERMS.aiCreditPlans as readonly string[]).includes(code), code).toBe(
        PLAN_METADATA[code].rediaccAiCredits
      );
    }
    expect(lines('ai', 'business')).toEqual(['Your own AI key']);
    expect(lines('ai', 'enterprise')).toEqual(['Your own AI key', 'Models from Rediacc: planned']);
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
