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
  releaseDay: version,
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
    expect(versions).toContain(state.latest);
  });
});

describe('termsAt and a draft', () => {
  const draft = (extra: Partial<LegalDocumentVersion> = {}) => [
    ...VERSIONS,
    { ...v('2026-08-01', '2026-08-05', true), releaseDay: undefined, ...extra },
    { ...v('2026-08-02', '2026-08-05', false), releaseDay: undefined },
  ];
  const at = (iso: string, versions: LegalDocumentVersion[], known?: string) => {
    const reader = known === undefined ? undefined : { known, notices: [] };
    const state = termsAt(new Date(iso), versions, reader);
    return [state.current.version, state.upcoming?.version, state.latest.version];
  };

  it('is no part of the public answer, not even past its date, and neither is a correction of it', () => {
    const state = ['2026-06-10', undefined, '2026-06-10'];
    expect(at('2026-08-03T00:00:00Z', draft())).toEqual(state);
    expect(at('2026-09-01T00:00:00Z', draft())).toEqual(state);
  });

  it.each(['', ' ', '0', null])('with the release day %j is a draft still', (releaseDay) => {
    const versions = draft({ releaseDay: releaseDay as string });
    expect(at('2026-09-01T00:00:00Z', versions)[2]).toBe('2026-06-10');
    expect(announcedVersion(versions, new Date('2026-09-01T00:00:00Z'))?.version).toBe(
      '2026-06-01'
    );
  });

  it('is public from its release day on', () => {
    const dated = draft({ releaseDay: '2026-08-03' });
    expect(at('2026-08-02T23:59:59Z', dated)).toEqual(['2026-06-10', undefined, '2026-06-10']);
    expect(at('2026-08-03T00:00:00Z', dated)).toEqual(['2026-06-10', '2026-08-01', '2026-08-02']);
    expect(at('2026-08-05T00:00:00Z', dated)).toEqual(['2026-08-02', undefined, '2026-08-02']);
  });

  it('does not apply to an account created after it was written, which was shown the public text', () => {
    expect(at('2026-09-01T00:00:00Z', draft(), '2026-08-20')[0]).toBe('2026-06-10');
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

  it('a correction of the text the account is under applies on its published date without a mail', () => {
    const fixed = [VERSIONS[0], v('2026-04-10', '2026-04-10', false), ...VERSIONS.slice(1)].sort(
      (a, b) => a.version.localeCompare(b.version)
    );
    const reader = { known: '2026-04-01', notices: [] };
    expect(termsAt(new Date('2026-04-09T00:00:00Z'), fixed, reader).current.version).toBe(
      '2026-04-01'
    );
    expect(termsAt(new Date('2026-04-10T00:00:00Z'), fixed, reader).current.version).toBe(
      '2026-04-10'
    );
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
  it('is the first UTC midnight that leaves thirty full days and an hour after the mail', () => {
    expect(noticeAppliesFrom(new Date('2027-01-20T10:00:00Z'))).toBe('2027-02-20');
    // Sent in the last hour of the day, it may arrive on the next one.
    expect(noticeAppliesFrom(new Date('2027-01-20T22:59:59.999Z'))).toBe('2027-02-20');
    expect(noticeAppliesFrom(new Date('2027-01-20T23:00:00.000Z'))).toBe('2027-02-21');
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

  it('at an instant, passes over a draft and a release that is still ahead', () => {
    const released = { ...v('2026-06-01', '2026-07-01', true), releaseDay: '2026-06-01' };
    const ahead = { ...v('2026-08-01', '2026-09-05', true), releaseDay: '2026-08-01' };
    const at = (iso: string, ...later: LegalDocumentVersion[]) =>
      announcedVersion([VERSIONS[0], ...later], new Date(iso))?.version;
    expect(at('2026-06-15T00:00:00Z', { ...released, releaseDay: undefined })).toBeUndefined();
    expect(at('2026-05-31T23:59:59Z', released)).toBeUndefined();
    expect(at('2026-06-01T00:00:00Z', released)).toBe('2026-06-01');
    expect(at('2026-07-31T23:59:59Z', released, ahead)).toBe('2026-06-01');
    expect(at('2026-08-01T00:00:00Z', released, ahead)).toBe('2026-08-01');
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

  // Public on 2026-12-24, in every region and on the website. The later versions become one at the release
  // (rediacc_ci.release.legal_dates), so none is named: added processing and changed machine limits (LM7) are material.
  it.each([
    ['terms-of-service', '2026-11-11'],
    ['privacy-policy', '2026-11-26'],
    ['service-level-agreement', '2026-11-11'],
    ['enterprise-license', '2026-11-11'],
  ] as const)('%s has a material version after the public %s', (id, published) => {
    const later = documentVersions(id).filter((x) => x.version > published);
    expect(later.some((x) => x.material)).toBe(true);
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
