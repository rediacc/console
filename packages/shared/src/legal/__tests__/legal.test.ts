import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES } from '../../i18n/types.js';
import {
  ENTERPRISE_MIN_FLOATING_LICENCES,
  MACHINE_AUTO_RELEASE_HOURS,
  MONTHLY_MACHINES_PER_LICENSE,
  MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
} from '../../subscription/constants.js';
import { normalizeDigits, numberValues } from '../../subscription/prose-numbers.js';
import { RULE_NUMBER_WORDS } from '../../subscription/rule-number-words.js';
import {
  ACCEPTANCE_METHODS,
  announcedVersion,
  CONSENT_MARKUP,
  CONSENT_NOTICES,
  CONSENT_VARIANTS,
  CONSENT_WEB_US_NOTICE,
  consentNoticeFor,
  documentVersions,
  LEGAL_DOCUMENTS,
  LEGAL_ENTITY,
  LEGAL_URLS,
  type LegalDocumentVersion,
  noticeAppliesFrom,
  noticeSha256,
  privacyVersionAt,
  satisfies,
  termsAt,
} from '../index.js';

const v = (version: string, effective: string, material: boolean): LegalDocumentVersion => ({
  version,
  effective,
  material,
  sha256: version.replaceAll('-', ''),
  archiveUrl: `https://example.invalid/${version}.txt`,
});

// A material first version, a typo fix, a material rewrite, and a typo fix of the rewrite.
const VERSIONS = [
  v('2026-03-15', '2026-03-15', true),
  v('2026-04-01', '2026-04-01', false),
  v('2026-06-01', '2026-07-01', true),
  v('2026-06-10', '2026-07-01', false),
];

describe('satisfies', () => {
  it('a typo fix never asks again: the first material version satisfies a later non-material one', () => {
    expect(satisfies('2026-03-15', '2026-04-01', VERSIONS)).toBe(true);
    expect(satisfies('2026-04-01', '2026-04-01', VERSIONS)).toBe(true);
  });

  it('a material version demands itself or a later one', () => {
    expect(satisfies('2026-03-15', '2026-06-01', VERSIONS)).toBe(false);
    expect(satisfies('2026-04-01', '2026-06-01', VERSIONS)).toBe(false);
    expect(satisfies('2026-06-01', '2026-06-01', VERSIONS)).toBe(true);
    expect(satisfies('2026-06-10', '2026-06-01', VERSIONS)).toBe(true);
  });

  it('a non-material fix of a material version is satisfied by the material version', () => {
    expect(satisfies('2026-06-01', '2026-06-10', VERSIONS)).toBe(true);
    expect(satisfies('2026-04-01', '2026-06-10', VERSIONS)).toBe(false);
  });

  it('a version the manifest does not declare satisfies nothing', () => {
    expect(satisfies('2027-01-01', '2026-03-15', VERSIONS)).toBe(false);
    expect(satisfies('', '2026-03-15', VERSIONS)).toBe(false);
  });
});

describe('termsAt', () => {
  it('before a material version is effective it is upcoming, and the previous one is current', () => {
    const state = termsAt(new Date('2026-06-15T12:00:00Z'), VERSIONS);
    expect(state.current.version).toBe('2026-04-01');
    expect(state.upcoming?.version).toBe('2026-06-01');
    expect(state.latest.version).toBe('2026-06-10');
  });

  it('on the effective date the material version is current and nothing is upcoming', () => {
    const state = termsAt(new Date('2026-07-01T00:00:00Z'), VERSIONS);
    expect(state.current.version).toBe('2026-06-10');
    expect(state.upcoming).toBeUndefined();
  });

  it('reads the real manifest: the Terms of Service has a version in force today', () => {
    const versions = documentVersions('terms-of-service');
    expect(versions[0].version).toBe('2026-03-15');
    expect(versions[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(versions[0].archiveUrl).toBe(`${LEGAL_URLS.archiveBase}terms-of-service-2026-03-15.txt`);
    const state = termsAt(new Date());
    expect(state.latest).toBe(versions[versions.length - 1]);
  });
});

describe('termsAt for one account', () => {
  const at = (day: string, known: string, ...notices: [string, string][]) => {
    const { current, upcoming } = termsAt(new Date(`${day}T12:00:00Z`), VERSIONS, {
      known,
      notices: notices.map(([version, appliesFrom]) => ({ version, appliesFrom })),
    });
    return [current.version, upcoming?.version, upcoming?.effective];
  };

  it('a change nobody mailed the account about is neither current nor upcoming, whatever the date', () => {
    expect(at('2026-06-15', '2026-04-01')).toEqual(['2026-04-01', undefined, undefined]);
    // The correction of 2026-06-10 carries the unannounced text, so it waits as well.
    expect(at('2030-01-01', '2026-04-01')).toEqual(['2026-04-01', undefined, undefined]);
  });

  it('a mail later than the published date moves the day, for the change and for its correction', () => {
    const late: [string, string] = ['2026-06-01', '2026-08-20'];
    expect(at('2026-08-19', '2026-04-01', late)).toEqual([
      '2026-04-01',
      '2026-06-01',
      '2026-08-20',
    ]);
    expect(at('2026-08-20', '2026-04-01', late)).toEqual(['2026-06-10', undefined, undefined]);
  });

  it('an early mail never moves the published date forward', () => {
    const early: [string, string] = ['2026-06-01', '2026-06-20'];
    expect(at('2026-06-30', '2026-04-01', early)).toEqual([
      '2026-04-01',
      '2026-06-01',
      '2026-07-01',
    ]);
    expect(at('2026-07-01', '2026-04-01', early)).toEqual(['2026-06-10', undefined, undefined]);
  });

  it('an account that already knows the version follows the published date without a mail', () => {
    expect(at('2026-07-01', '2026-06-05')).toEqual(['2026-06-10', undefined, undefined]);
  });

  it('a later change that applies first replaces an earlier one still ahead', () => {
    const more = [...VERSIONS, v('2026-06-20', '2026-07-20', true)];
    const state = termsAt(new Date('2026-08-01T00:00:00Z'), more, {
      known: '2026-04-01',
      notices: [
        { version: '2026-06-01', appliesFrom: '2026-09-01' },
        { version: '2026-06-20', appliesFrom: '2026-07-21' },
      ],
    });
    expect(state.current.version).toBe('2026-06-20');
    expect(state.upcoming).toBeUndefined();
  });
});

describe('noticeAppliesFrom', () => {
  it('is the first UTC midnight that leaves thirty full days after the mail', () => {
    expect(noticeAppliesFrom(new Date('2027-01-20T10:00:00Z'))).toBe('2027-02-20');
    for (const sent of ['2027-01-20T00:00:00Z', '2027-01-20T22:59:00Z', '2027-01-20T23:59:59Z']) {
      const days =
        (Date.parse(`${noticeAppliesFrom(new Date(sent))}T00:00:00Z`) - Date.parse(sent)) /
        86_400_000;
      expect(days, sent).toBeGreaterThan(30);
      expect(days, sent).toBeLessThan(31.1);
    }
  });
});

describe('announcedVersion', () => {
  it('is the newest material version, never the first one, which changed nothing', () => {
    expect(announcedVersion(VERSIONS)?.version).toBe('2026-06-01');
    expect(announcedVersion(VERSIONS.slice(0, 2))).toBeUndefined();
  });
});

describe('the generated modules', () => {
  it('the acceptance methods are the portal checkbox and the two CLI paths, and no checkout', () => {
    // PLAN-stripe-removal SR2: no payment-provider checkout records an acceptance any more.
    expect([...ACCEPTANCE_METHODS]).toEqual(['web-checkbox', 'cli-prompt', 'cli-flag-unattended']);
  });

  it('every locale carries every acceptance method, and an empty notice has an empty hash', () => {
    expect(Object.keys(CONSENT_NOTICES)).toEqual([...SUPPORTED_LANGUAGES]);
    for (const locale of SUPPORTED_LANGUAGES) {
      expect(Object.keys(CONSENT_NOTICES[locale])).toEqual([...ACCEPTANCE_METHODS]);
      for (const method of ACCEPTANCE_METHODS) {
        const text = CONSENT_NOTICES[locale][method];
        expect(noticeSha256(method, locale)).toMatch(text ? /^[0-9a-f]{64}$/ : /^$/);
      }
    }
  });

  it('the entity projection carries no licensor and the documents carry the terms', () => {
    expect(LEGAL_ENTITY).not.toHaveProperty('licensorName');
    expect(LEGAL_ENTITY.countryCode).toMatch(/^[A-Z]{2}$/);
    expect(LEGAL_DOCUMENTS['terms-of-service']?.page).toBe('terms-of-service');
  });
});

const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

describe('the consent variants of the generated module', () => {
  it('every locale carries a US line and markup, and the variants are DEFAULT and US', () => {
    expect([...CONSENT_VARIANTS]).toEqual(['DEFAULT', 'US']);
    expect(Object.keys(CONSENT_WEB_US_NOTICE)).toEqual([...SUPPORTED_LANGUAGES]);
    expect(Object.keys(CONSENT_MARKUP)).toEqual([...SUPPORTED_LANGUAGES]);
  });

  it('each hash consentNoticeFor returns is the sha256 of its text, or empty with it', () => {
    const cases = SUPPORTED_LANGUAGES.flatMap((locale) =>
      ACCEPTANCE_METHODS.flatMap((method) =>
        CONSENT_VARIANTS.map((variant) => consentNoticeFor(method, locale, variant))
      )
    );
    expect(cases).toHaveLength(SUPPORTED_LANGUAGES.length * ACCEPTANCE_METHODS.length * 2);
    for (const { text, sha256 } of cases) expect(sha256).toBe(text ? sha(text) : '');
  });

  it('a US web text is the DEFAULT label, a newline and the US line', () => {
    for (const locale of SUPPORTED_LANGUAGES) {
      const us = consentNoticeFor('web-checkbox', locale, 'US');
      const label = consentNoticeFor('web-checkbox', locale, 'DEFAULT').text;
      if (us.text) expect(us.text).toBe(`${label}\n${CONSENT_WEB_US_NOTICE[locale]}`);
      else expect(label === '' || CONSENT_WEB_US_NOTICE[locale] === '').toBe(true);
    }
  });
});

describe('privacyVersionAt', () => {
  const PRIVACY = [v('2026-11-11', '2026-11-11', true), v('2026-11-24', '2026-11-24', false)];

  it('returns the version in force at the instant, across two declared versions', () => {
    expect(privacyVersionAt(new Date('2026-11-23T23:59:59Z'), PRIVACY)).toBe('2026-11-11');
    expect(privacyVersionAt(new Date('2026-11-24T00:00:00Z'), PRIVACY)).toBe('2026-11-24');
  });

  it('reads the real manifest by default', () => {
    const declared = documentVersions('privacy-policy').map((x) => x.version);
    expect(declared).toContain(privacyVersionAt(new Date()));
  });
});

describe('the classification of the declared versions', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const days = (from: string, to: string) =>
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;
  const shortNotice = (versions: readonly LegalDocumentVersion[]) =>
    versions.slice(1).filter((x) => x.material && days(x.version, x.effective) < 30);

  it('control: the notice rule finds a material version effective the day it is published', () => {
    const versions = [v('2026-01-01', '2026-01-01', true), v('2026-02-01', '2026-02-01', true)];
    expect(shortNotice(versions).map((x) => x.version)).toEqual(['2026-02-01']);
  });

  it('every material version after the first gives at least 30 days of notice', () => {
    const short = Object.entries(LEGAL_DOCUMENTS).flatMap(([id, doc]) =>
      shortNotice(doc?.versions ?? []).map((x) => `${id} ${x.version}`)
    );
    // Frozen: the 2026-11-11 Terms rewrite took effect at once, over the 2026-03-15 text archived after the fact.
    expect(short).toEqual(['terms-of-service 2026-11-11']);
  });

  // A privacy version that adds processing is material (review 0ef54602.1 and .3): 2026-12-03 carries the 2026-12-02 additions to notice, and 2026-12-04 adds the partner sharing of pricing quotes.
  it.each(['2026-12-03', '2026-12-04'])(
    'the privacy policy %s, which adds processing, is material',
    (version) => {
      const found = documentVersions('privacy-policy').find((x) => x.version === version);
      expect(found?.material).toBe(true);
    }
  );
});

describe('the Terms version of the monthly machine rule (PLAN-licensing-monthly-machines.md LM7)', () => {
  it('2026-12-18 is the newest Terms, material and effective 2027-01-17', () => {
    const versions = documentVersions('terms-of-service');
    const latest = versions[versions.length - 1];
    expect(latest.version).toBe('2026-12-18');
    expect(latest.effective).toBe('2027-01-17');
    expect(latest.material).toBe(true);
    expect(termsAt(new Date('2027-01-16T23:59:59Z')).upcoming?.version).toBe('2026-12-18');
    expect(termsAt(new Date('2027-01-17T00:00:00Z')).current.version).toBe('2026-12-18');
  });
});

describe('the figures of Terms 6.4, 6.5 and the Enterprise licence equal the constants (LM7 parity)', () => {
  const archive = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../../www/public/legal/archive'
  );
  /** The newest archived text of a document, as the manifest names it. */
  const newest = (id: 'terms-of-service' | 'enterprise-license'): string => {
    const versions = documentVersions(id);
    const file = `${id}-${versions[versions.length - 1].version}.txt`;
    return normalizeDigits(fs.readFileSync(path.join(archive, file), 'utf8'));
  };
  /** The text of a numbered Terms section, up to the next numbered heading. */
  const section = (text: string, number: string): string => {
    const start = text.search(new RegExp(`^${number.replace('.', '\\.')} `, 'm'));
    expect(start, `section ${number}`).toBeGreaterThanOrEqual(0);
    const rest = text.slice(start + number.length);
    const end = rest.search(/^\d+\.\d+ /m);
    return end < 0 ? rest : rest.slice(0, end);
  };
  /** Each "word (digit)" figure a clause states, read with the rule registry's English number words. */
  const legalFigures = (clause: string): { word: string; value: number }[] =>
    [...clause.matchAll(/([a-z-]+) \((\d+)\)/gi)].map((m) => ({
      word: m[1].toLowerCase(),
      value: Number(m[2]),
    }));
  /** The figure stated right before `tail` ("five (5) different Machines"), as word and digit. */
  const figureBefore = (clause: string, tail: string): { word: string; value: number } => {
    const at = clause.indexOf(tail);
    expect(at, tail).toBeGreaterThanOrEqual(0);
    const found = legalFigures(clause.slice(0, at)).at(-1);
    expect(found, tail).toBeDefined();
    return found as { word: string; value: number };
  };
  const stated = (value: number) => ({ word: RULE_NUMBER_WORDS.en[value]?.[0], value });

  it('6.5 states MONTHLY_MACHINES_PER_LICENSE a month for each activation of the ceiling and MONTHLY_MACHINES_PER_SLOT_NO_CHARGE at no charge, pooled over the Subscription', () => {
    const monthly = section(newest('terms-of-service'), '6.5')
      .split('\n')
      .find((p) => p.includes('in a calendar month (UTC)'));
    expect(monthly).toBeDefined();
    const clause = monthly ?? '';
    expect(figureBefore(clause, ' different Machines in a calendar month')).toEqual(
      stated(MONTHLY_MACHINES_PER_LICENSE)
    );
    expect(figureBefore(clause, ' on a plan provided at no charge')).toEqual(
      stated(MONTHLY_MACHINES_PER_SLOT_NO_CHARGE)
    );
    expect(clause).toMatch(/unless an Order Form states otherwise/);
    // The server counts the month's machines once per Subscription (monthly-machines.ts), so the clause limits the
    // Subscription and says the Machines are counted together. A limit on each activation alone would be another rule.
    expect(clause).toMatch(/^For each Machine activation in its ceiling, a Subscription may use /);
    expect(clause).toContain('one limit for the whole Subscription');
    expect(clause).not.toMatch(/activation may be used by/);
  });

  it('6.5 releases an activation MACHINE_AUTO_RELEASE_HOURS after the last event', () => {
    const release = section(newest('terms-of-service'), '6.5')
      .split('\n')
      .find((p) => p.includes('released automatically'));
    expect(release).toBeDefined();
    expect(figureBefore(release ?? '', ' hours after the last such event')).toEqual(
      stated(MACHINE_AUTO_RELEASE_HOURS)
    );
  });

  it('6.4 lets the Order Form set the monthly limit and defaults the ceiling to ENTERPRISE_MIN_FLOATING_LICENCES', () => {
    const clause = section(newest('terms-of-service'), '6.4');
    expect(clause).toMatch(/may set the monthly Machine limit of Section 6\.5/);
    expect(figureBefore(clause, ' Machine activations apply')).toEqual(
      stated(ENTERPRISE_MIN_FLOATING_LICENCES)
    );
  });

  it('the Enterprise licence defaults the Activation Ceiling to ENTERPRISE_MIN_FLOATING_LICENCES', () => {
    const definition = newest('enterprise-license')
      .split('\n')
      .find((l) => l.includes('"Activation Ceiling" means'));
    expect(definition).toBeDefined();
    const clause = definition ?? '';
    expect(figureBefore(clause, ' where none is stated')).toEqual(
      stated(ENTERPRISE_MIN_FLOATING_LICENCES)
    );
    expect(numberValues(clause)).toEqual([ENTERPRISE_MIN_FLOATING_LICENCES]);
  });

  it('control: the reader catches the old "or 25" default and a word beside another digit', () => {
    const old =
      '- "Activation Ceiling" means the maximum number of Machines, as stated in the Order Form, or 25 where none is stated.';
    expect(legalFigures(old)).toEqual([]);
    expect(numberValues(old)).not.toContain(ENTERPRISE_MIN_FLOATING_LICENCES);
    const drifted = 'no more than five (6) different Machines in a calendar month (UTC)';
    expect(figureBefore(drifted, ' different Machines')).not.toEqual(
      stated(MONTHLY_MACHINES_PER_LICENSE)
    );
    const twoPerSlot =
      'five (5) different Machines in a calendar month (UTC), or two (2) on a plan provided at no charge';
    expect(figureBefore(twoPerSlot, ' on a plan provided at no charge')).not.toEqual(
      stated(MONTHLY_MACHINES_PER_SLOT_NO_CHARGE)
    );
  });
});
