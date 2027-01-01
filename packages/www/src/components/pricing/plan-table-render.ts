/**
 * The plan table's words and marks: turns the language-free facts of plan-table.ts into what the
 * pricing page draws (a mark, or translated words).
 */
import { dateTag } from '@rediacc/shared/i18n/types';
import { LARGE_MACHINE_PASS } from '@rediacc/shared/subscription/constants';
import { moneyFormatter } from '../../utils/money';
import type { ListSentence } from './list-sentence';
import {
  type ColumnId,
  creditsPerUsd,
  type Fact,
  machineRuleParams,
  type RetentionPart,
  type RowId,
  SERVICE_TERMS,
} from './plan-table';
import { factFor } from './plan-table-facts';

// ---------------------------------------------------------------------------
// Words and marks
// ---------------------------------------------------------------------------

export type Translate = (key: string, params?: Record<string, string | number>) => string;

export interface Formatters {
  number: (n: number) => string;
  /** "10 minutes", with the plural of the page's language. */
  minutes: (n: number) => string;
  money: (usd: number) => string;
  /** A UTC calendar date (YYYY-MM-DD) in the page's language, e.g. "January 17, 2027". */
  date: (iso: string) => string;
}

export function formattersFor(lang: string): Formatters {
  const locale = lang === 'en' ? 'en-US' : lang;
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const minute = new Intl.NumberFormat(locale, {
    ...{ style: 'unit', unit: 'minute', unitDisplay: 'long' },
  } as const);
  const day = new Intl.DateTimeFormat(dateTag(locale), { dateStyle: 'long', timeZone: 'UTC' });
  return {
    number: (n) => num.format(n),
    minutes: (n) => minute.format(n),
    money: moneyFormatter(lang),
    date: (iso) => day.format(new Date(`${iso}T00:00:00Z`)),
  };
}

const V = 'pages.pricing.table.values';

function sizeText(gb: number, t: Translate, f: Formatters): string {
  if (gb >= 1024 && gb % 1024 === 0) return t(`${V}.tb`, { n: f.number(gb / 1024) });
  return t(`${V}.gb`, { n: f.number(gb) });
}

function perLicenseText(value: string, perLicense: boolean | undefined, t: Translate): string {
  return perLicense ? t(`${V}.perLicense`, { value }) : value;
}

/** An Enterprise default a quote may raise: `Set in your quote (default <value>)`. */
function quoteDefaultText(value: string, isRaisable: boolean | undefined, t: Translate): string {
  return isRaisable ? t(`${V}.quoteDefault`, { value }) : value;
}

function countText(
  { n, perLicense, raisable }: Extract<Fact, { kind: 'count' }>,
  t: Translate,
  f: Formatters
): string {
  const value = f.number(n);
  // One sentence for both, because the two put together read wrong in several languages.
  if (raisable && perLicense) return t(`${V}.quoteDefaultPerLicense`, { value });
  return quoteDefaultText(perLicenseText(value, perLicense, t), raisable, t);
}

/** A fact in words. Every key is spelled out so the key-usage gates can see it. */
export function renderFact(fact: Fact, t: Translate, f: Formatters): string {
  switch (fact.kind) {
    case 'count':
      return countText(fact, t, f);
    case 'setupsShared':
      return t(`${V}.setupsShared`, { n: f.number(fact.n) });
    case 'freeProUsers':
      return t(`${V}.freeProUsers`, {
        n: f.number(fact.n),
        special: f.number(fact.special),
      });
    case 'range':
      return t(`${V}.range`, {
        min: f.number(fact.min),
        max: f.number(fact.max),
      });
    case 'atLeast':
      return t(`${V}.atLeast`, { n: f.number(fact.n) });
    case 'size':
      return quoteDefaultText(
        perLicenseText(sizeText(fact.gb, t, f), fact.perLicense, t),
        fact.raisable,
        t
      );
    case 'hosted':
      if (fact.raisable) return t(`${V}.hostedQuoteDefault`, { size: sizeText(fact.gb, t, f) });
      return perLicenseText(
        t(`${V}.hosted`, { size: sizeText(fact.gb, t, f) }),
        fact.perLicense,
        t
      );
    case 'unlimited':
      return t(`${V}.unlimited`);
    case 'quoted':
      return t(`${V}.quoted`);
    case 'included':
      return t(`${V}.included`);
    case 'notIncluded':
      return t(`${V}.notIncluded`);
    case 'notApplicable':
      return t(`${V}.notApplicable`);
    case 'ownStorage':
      return t(`${V}.ownStorage`);
    case 'localOnly':
      return t(`${V}.localOnly`);
    case 'freeMachines':
      return t(`${V}.freeMachines`, { perMachine: f.number(fact.perMachine) });
    case 'freeRepositories':
      return t(`${V}.freeRepositories`, { n: f.number(fact.perMachine) });
    case 'fairUse':
      return t(`${V}.fairUse`);
    case 'noAccountNeeded':
      return t(`${V}.noAccountNeeded`);
    case 'checkpointFreeLicense':
      return t(`${V}.checkpointFreeLicense`, {
        perMachine: f.number(fact.perMachine),
      });
    case 'checkpointSetup':
      return t(`${V}.checkpointSetup`);
    case 'notNeeded':
      return t(`${V}.notNeeded`);
    case 'pass':
      return t(`${V}.pass`, { cpus: f.number(fact.cpus) });
    case 'passPrice':
      return t(`${V}.passPrice`, {
        monthly: f.money(fact.monthlyUsd),
        annual: f.money(fact.annualUsd),
      });
    case 'days':
      return t(`${V}.days`, { days: f.number(fact.days) });
    case 'defaultDays':
      return t(`${V}.defaultDays`, { days: f.number(fact.days) });
    case 'window':
      return fact.hours % 24 === 0 && fact.hours > 72
        ? t(`${V}.days`, { days: f.number(fact.hours / 24) })
        : t(`${V}.hours`, { n: f.number(fact.hours) });
    case 'retention':
      return retentionParts(fact, t, f).join(', ');
    case 'keepAll':
      return t(`${V}.retention.keepAll`);
    case 'minutesPerDay':
      return t(`${V}.minutesPerDay`, { n: f.number(fact.n) });
    case 'noTimeLimit':
      return t(`${V}.noTimeLimit`);
    case 'minutes':
      return f.minutes(fact.n);
    case 'onType':
      return t(`${V}.onType`);
    case 'container':
      return fact.upTo
        ? t(`${V}.containerUpTo`, {
            vcpu: f.number(fact.vcpu),
            gib: f.number(fact.gib),
          })
        : t(`${V}.container`, {
            vcpu: f.number(fact.vcpu),
            gib: f.number(fact.gib),
          });
    case 'ownKey':
      return t(`${V}.ownKey`);
    case 'credits':
      return t(`${V}.credits`);
    case 'uptime':
      return t(`${V}.uptime`, { percent: f.number(fact.percent) });
    case 'serviceCredits':
      return t(`${V}.serviceCredits`);
    case 'unpaidGrace':
      return t(`${V}.unpaidGrace`, { days: f.number(fact.days) });
    case 'eligibilityEnds':
      return t(`${V}.eligibilityEnds`);
    case 'restoreDays':
      return t(`${V}.restoreDays`, { days: f.number(fact.days) });
    case 'anyS3':
      return t(`${V}.anyS3`);
    case 'keyLocal':
      return t(`${V}.keyLocal`);
    case 'keyEverywhere':
      return t(`${V}.keyEverywhere`);
    case 'repoOwnership':
      return t(`${V}.repoOwnership`);
    case 'lines':
      return fact.lines.map((line) => renderFact(line, t, f)).join('; ');
  }
}

function retentionParts(
  fact: Extract<Fact, { kind: 'retention' }>,
  t: Translate,
  f: Formatters
): string[] {
  const words: Record<RetentionPart['knob'], string> = {
    latest: t(`${V}.retention.latest`),
    daily: t(`${V}.retention.daily`),
    weekly: t(`${V}.retention.weekly`),
    monthly: t(`${V}.retention.monthly`),
    yearly: t(`${V}.retention.yearly`),
  };
  const parts = fact.parts.map((p) => `${f.number(p.n)} ${words[p.knob]}`);
  return fact.unlimitedLatest ? [t(`${V}.retention.unlimitedLatest`), ...parts] : parts;
}

/** One line of a cell: words, optionally muted, optionally split into unbreakable parts. */
export interface CellLine {
  text: string;
  parts?: string[];
  muted?: boolean;
  /** The sentence with `{0}` and `{1}` for its US dollar amounts without VAT, so the page can show a private buyer the totals. */
  usd?: ListSentence['usd'];
}

/**
 * What the page draws in a cell. `text` is always the full value in words: the visually hidden
 * label of a mark, and the key the phone's "Show differences only" compares.
 */
export type Cell =
  | { type: 'yes'; text: string }
  | { type: 'no'; text: string }
  | { type: 'text'; text: string; lines: CellLine[]; tip?: string };

function lineOf(fact: Fact, t: Translate, f: Formatters): CellLine {
  const text = renderFact(fact, t, f);
  switch (fact.kind) {
    case 'noAccountNeeded':
    case 'notNeeded':
    case 'notApplicable':
      return { text, muted: true };
    case 'retention':
      return { text, parts: retentionParts(fact, t, f) };
    case 'passPrice':
      return {
        text,
        usd: {
          template: t(`${V}.passPrice`, { monthly: '{0}', annual: '{1}' }),
          templateYearly: t(`${V}.passPriceYearly`, { annual: '{1}' }),
          amounts: [fact.monthlyUsd, fact.annualUsd],
        },
      };
    default:
      return { text };
  }
}

/** One cell as the page draws it. */
export function renderCell(row: RowId, col: ColumnId, t: Translate, f: Formatters): Cell {
  const fact = factFor(row, col);
  const text = renderFact(fact, t, f);
  if (fact.kind === 'included') return { type: 'yes', text };
  if (fact.kind === 'notIncluded') return { type: 'no', text };
  const cellLines =
    fact.kind === 'lines' ? fact.lines.map((l) => lineOf(l, t, f)) : [lineOf(fact, t, f)];
  if (fact.kind === 'freeRepositories') {
    return {
      type: 'text',
      text,
      lines: cellLines,
      tip: t(`${V}.freeRepositoriesTip`, { gb: f.number(fact.repoSizeGb) }),
    };
  }
  return { type: 'text', text, lines: cellLines };
}

/** The row labels and their hints: every row has one. Each key literal. */
export interface RowText {
  label: string;
  tip: string;
  /** A small grey example under the label, visible without hovering. */
  example?: string;
  /** The caption of the hint's picture (rows that have one: see repository-picture.ts). */
  caption?: string;
  /** The hint as a sentence of buyer-prices.ts, where it names the price of a service. */
  tipUsd?: { template: string; amounts: number[] };
}

export function rowLabel(row: RowId, t: Translate, f: Formatters): RowText {
  const R = 'pages.pricing.table.rows';
  const labels: Record<RowId, () => RowText> = {
    machines: () => ({
      label: t(`${R}.machines.label`),
      // A pointer: the full rule is the machines band under the table.
      tip: t(`${R}.machines.tip`, machineRuleParams(f.number)),
    }),
    repositories: () => ({
      label: t(`${R}.repositories.label`),
      tip: t(`${R}.repositories.tip`),
      example: t(`${R}.repositories.example`),
      caption: t(`${R}.repositories.caption`),
    }),
    repoSize: () => ({
      label: t(`${R}.repoSize.label`),
      tip: t(`${R}.repoSize.tip`),
      example: t(`${R}.repoSize.example`),
    }),
    setups: () => ({
      label: t(`${R}.setups.label`),
      tip: t(`${R}.setups.tip`),
    }),
    checkpoints: () => ({
      label: t(`${R}.checkpoints.label`),
      tip: t(`${R}.checkpoints.tip`),
    }),
    users: () => ({ label: t(`${R}.users.label`), tip: t(`${R}.users.tip`) }),
    backupStorage: () => ({
      label: t(`${R}.backupStorage.label`),
      tip: t(`${R}.backupStorage.tip`),
    }),
    destinations: () => ({
      label: t(`${R}.destinations.label`),
      tip: t(`${R}.destinations.tip`),
    }),
    cpus: () => ({ label: t(`${R}.cpus.label`), tip: t(`${R}.cpus.tip`) }),
    passes: () => ({
      label: t(`${R}.passes.label`),
      tip: t(`${R}.passes.tip`, {
        perMachine: f.number(LARGE_MACHINE_PASS.maxPassesPerMachine),
        machines: f.number(LARGE_MACHINE_PASS.maxMachinesWithPassesPerSubscription),
      }),
    }),
    forensics: () => ({
      label: t(`${R}.forensics.label`),
      tip: t(`${R}.forensics.tip`),
    }),
    retention: () => ({
      label: t(`${R}.retention.label`),
      tip: t(`${R}.retention.tip`),
    }),
    window: () => ({
      label: t(`${R}.window.label`),
      tip: t(`${R}.window.tip`),
    }),
    console: () => ({
      label: t(`${R}.console.label`),
      tip: t(`${R}.console.tip`),
    }),
    awake: () => ({
      label: t(`${R}.awake.label`),
      tip: t(`${R}.awake.tip`),
    }),
    agents: () => ({
      label: t(`${R}.agents.label`),
      tip: t(`${R}.agents.tip`),
    }),
    ai: () => {
      // Whole credits per dollar ("1,000 credits = 1 USD"): one credit is a fraction of a cent, which a number formatter rounds to 0.
      const tip = (usd: string, currency: string) =>
        t(`${R}.ai.tip`, {
          credits: f.number(creditsPerUsd()),
          usd,
          currency,
          months: f.number(SERVICE_TERMS.aiCreditLotMonths),
        });
      return {
        label: t(`${R}.ai.label`),
        tipUsd: { template: tip('{0}', '{currency}'), amounts: [1] },
        tip: tip(f.number(1), 'USD'),
      };
    },
    orgSso: () => ({
      label: t(`${R}.orgSso.label`),
      tip: t(`${R}.orgSso.tip`),
    }),
    domainsJit: () => ({
      label: t(`${R}.domainsJit.label`),
      tip: t(`${R}.domainsJit.tip`),
    }),
    auditLog: () => ({
      label: t(`${R}.auditLog.label`),
      tip: t(`${R}.auditLog.tip`),
    }),
    repoOwnership: () => ({
      label: t(`${R}.repoOwnership.label`),
      tip: t(`${R}.repoOwnership.tip`, {
        standardDays: f.number(SERVICE_TERMS.repositoryTakeover.standardObjectDays),
        hardenedDays: f.number(SERVICE_TERMS.repositoryTakeover.hardenedObjectDays),
      }),
    }),
    ssoDirectory: () => ({
      label: t(`${R}.ssoDirectory.label`),
      tip: t(`${R}.ssoDirectory.tip`),
    }),
    offline: () => ({
      label: t(`${R}.offline.label`),
      tip: t(`${R}.offline.tip`),
    }),
    sla: () => ({ label: t(`${R}.sla.label`), tip: t(`${R}.sla.tip`) }),
    byoBackup: () => ({
      label: t(`${R}.byoBackup.label`),
      tip: t(`${R}.byoBackup.tip`),
    }),
    byoAiKey: () => ({
      label: t(`${R}.byoAiKey.label`),
      tip: t(`${R}.byoAiKey.tip`),
    }),
    grace: () => ({
      label: t(`${R}.grace.label`),
      tip: t(`${R}.grace.tip`, {
        due: f.number(SERVICE_TERMS.lapse.invoiceDueDays),
        grace: f.number(SERVICE_TERMS.lapse.unpaidGraceDays),
      }),
    }),
  };
  return labels[row]();
}
