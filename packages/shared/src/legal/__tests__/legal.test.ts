import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SUPPORTED_LANGUAGES } from '../../i18n/types.js';
import {
  ENTERPRISE_MIN_FLOATING_LICENCES,
  FREE_ACCOUNT_MACHINES,
  FREE_PROFESSIONAL_MACHINES,
  FREE_PROFESSIONAL_PROVISIONAL_MACHINES,
  MACHINES_PER_LICENSE,
  NEW_MACHINE_FREE_DAYS,
  NEW_MACHINES_AT_ONCE_MAX,
  OVER_LIMIT_ALL_MACHINES_DAYS,
  REMOVED_MACHINE_RETURN_DAYS,
  REMOVED_MACHINE_UNDO_HOURS,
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
  isPublished,
  LEGAL_DOCUMENT_IDS,
  LEGAL_DOCUMENTS,
  LEGAL_ENTITY,
  LEGAL_URLS,
  type LegalDocumentId,
  type LegalDocumentVersion,
  languagesOfVersion,
  noticeAppliesFrom,
  noticeSha256,
  privacyVersionAt,
  publicVersions,
  satisfies,
  termsAt,
  textOfVersion,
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

describe('isPublished', () => {
  const day = '2026-08-03';
  const list = (material: boolean, releaseDay?: string) => [
    ...VERSIONS,
    { ...v('2026-08-01', '2026-08-05', material), releaseDay },
    { ...v('2026-08-02', '2026-08-05', false), releaseDay: undefined },
  ];
  const at = (iso: string, versions: LegalDocumentVersion[], version = '2026-08-01') =>
    isPublished(version, versions, new Date(iso));

  it.each([true, false])('starts at 00:00 UTC of the release day (material: %s)', (material) => {
    const versions = list(material, day);
    expect(at('2026-08-02T23:59:59.999Z', versions)).toBe(false);
    expect(at('2026-08-03T01:59:59+02:00', versions)).toBe(false);
    expect(at('2026-08-03T00:00:00Z', versions)).toBe(true);
    // A later correction carries the text of the one before it.
    expect(at('2026-08-02T23:59:59.999Z', versions, '2026-08-02')).toBe(false);
    expect(at('2026-08-03T00:00:00Z', versions, '2026-08-02')).toBe(true);
  });

  it('a change without a release day never is, a correction without one follows its text', () => {
    expect(at('2030-01-01T00:00:00Z', list(true))).toBe(false);
    expect(at('2026-08-01T00:00:00Z', list(false))).toBe(true);
  });

  it('a first version needs its release day too, and an unknown version is none', () => {
    const first = [{ ...VERSIONS[0], releaseDay: undefined }];
    expect(at('2030-01-01T00:00:00Z', first, first[0].version)).toBe(false);
    expect(at('2030-01-01T00:00:00Z', VERSIONS, '2026-05-05')).toBe(false);
  });

  const notices = [{ version: '2026-08-01', appliesFrom: '2026-08-10' }];
  const offers = [list(true, day), list(false, day), list(true)].flatMap((versions) =>
    ['2026-08-02T23:59:59Z', '2026-08-03T00:00:00Z', '2026-09-01T00:00:00Z'].flatMap((now) =>
      [undefined, { known: '2026-06-10', notices }].map((reader) => ({ versions, now, reader }))
    )
  );

  it.each(offers)('the offer names nothing that is not published ($now)', (offer) => {
    const { versions, now, reader } = offer;
    const { current, upcoming, latest } = termsAt(new Date(now), versions, reader);
    const offered = [current, latest, upcoming ?? latest].map((v) => v.version);
    expect(offered.filter((version) => !at(now, versions, version))).toEqual([]);
  });

  it('a server that shows drafts offers one to the account that was mailed about it, and to nobody else', () => {
    const versions = list(true);
    const now = new Date('2026-08-04T00:00:00Z');
    const told = termsAt(now, versions, { known: '2026-06-10', notices }, true);
    expect([told.upcoming?.version, told.latest.version]).toEqual(['2026-08-01', '2026-08-02']);
    const other = termsAt(now, versions, { known: '2026-06-10', notices: [] }, true);
    expect([other.upcoming, other.latest.version]).toEqual([undefined, '2026-06-10']);
    expect(termsAt(now, versions, undefined, true).latest.version).toBe('2026-06-10');
  });

  it('every document has a published version today', () => {
    for (const doc of Object.values(LEGAL_DOCUMENTS)) {
      expect(publicVersions(doc.versions, new Date()).length, doc.id).toBeGreaterThan(0);
    }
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

describe('a version in another language', () => {
  const polish = { sha256: 'p', archiveUrl: 'https://example.invalid/2027-01-01.pl.txt' };
  const version = { ...v('2027-01-01', '2027-01-01', true), translations: { pl: polish } };

  it('has its own text where it was archived, and none elsewhere', () => {
    expect(languagesOfVersion(version)).toEqual(['en', 'pl']);
    expect(textOfVersion(version, 'pl')).toEqual(polish);
    expect(textOfVersion(version, 'en')).toMatchObject({ sha256: version.sha256 });
    expect(textOfVersion(version, 'fr')).toBeNull();
    expect(languagesOfVersion(v('2026-01-01', '2026-01-01', true))).toEqual(['en']);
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
    ['refund-policy', '2026-07-21'],
  ] as const)('%s has a material version after the public %s', (id, published) => {
    const later = documentVersions(id).filter((x) => x.version > published);
    expect(later.some((x) => x.material)).toBe(true);
  });
});

/**
 * An acceptance of the Terms stores their version and the time, and an order its own time. The parts of the Terms have
 * no field of their own: their version is the one in force at that time.
 */
describe('the text of each part of the Terms that applied at a time', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
  const archiveOf = (id: LegalDocumentId, version: string) =>
    fs.readFileSync(path.join(root, `packages/www/public/legal/archive/${id}-${version}.txt`));

  it('Section 2 of the Terms names no document without versions', () => {
    const terms = JSON.parse(
      fs.readFileSync(path.join(root, 'packages/www/src/i18n/translations/en.json'), 'utf8')
    ).pages.termsOfService.sections.acceptance.content as string[];
    const parts = terms.find((p) => p.includes('form part of these Terms')) ?? '';
    const named = [...parts.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(named).toContain('refund-policy');
    // The Telemetry Policy explains and is no part: the paragraph says so in its second sentence.
    const [contract] = parts.split('The <a href="privacy-policy">');
    const binding = [...contract.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(binding).not.toContain('telemetry-policy');
    expect(binding.filter((page) => !(page in LEGAL_DOCUMENTS))).toEqual([]);
  });

  it('the newest version of each part is archived in the languages of the newest Terms', () => {
    const newest = (id: LegalDocumentId) => {
      const version = documentVersions(id).at(-1);
      if (!version) throw new Error(`${id} has no version`);
      return version;
    };
    const languages = languagesOfVersion(newest('terms-of-service'));
    expect(languages.length).toBeGreaterThan(1);
    for (const id of LEGAL_DOCUMENT_IDS) {
      if (id === 'terms-of-service' || id === 'privacy-policy') continue;
      const version = newest(id);
      expect([id, languagesOfVersion(version)]).toEqual([id, languages]);
      const texts = languages.map((l) =>
        fs.readFileSync(
          path.join(
            root,
            'packages/www/public/legal/archive',
            path.basename(textOfVersion(version, l)?.archiveUrl ?? '')
          )
        )
      );
      expect(texts.map((text) => createHash('sha256').update(text).digest('hex'))).toEqual(
        languages.map((l) => textOfVersion(version, l)?.sha256)
      );
      // Each language has words of its own.
      expect(new Set(texts.map(String)).size).toBe(languages.length);
    }
  });

  it('the Refund Policy of an acceptance or an order is found by its time, and its archive holds the text', () => {
    const versions = documentVersions('refund-policy');
    const newest = versions[versions.length - 1];
    const before = termsAt(new Date('2026-12-24T12:00:00Z'), versions).current;
    expect(before.version).toBe('2026-07-21');
    const released = versions.map((x) => ({ ...x, releaseDay: x.releaseDay ?? x.version }));
    const from = new Date(`${newest.effective}T00:00:00Z`);
    expect(termsAt(from, released).current.version).toBe(newest.version);
    expect(termsAt(new Date(from.getTime() - 1), released).current.version).not.toBe(
      newest.version
    );
    for (const version of versions) {
      const text = archiveOf('refund-policy', version.version);
      expect(createHash('sha256').update(text).digest('hex')).toBe(version.sha256);
    }
    expect(archiveOf('refund-policy', '2026-07-21').toString()).toContain('$49/month');
  });
});

describe('the figures of Terms 6.4 to 6.6 and the Enterprise licence equal the constants (PLAN-license-machines.md)', () => {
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

  /** The paragraph of 6.5 that opens with these words. */
  const paragraph = (opening: string): string => {
    const found = section(newest('terms-of-service'), '6.5')
      .split('\n')
      .find((p) => p.startsWith(opening));
    expect(found, opening).toBeDefined();
    return found ?? '';
  };
  const ENTERPRISE_MACHINES = ENTERPRISE_MIN_FLOATING_LICENCES * MACHINES_PER_LICENSE;
  /** "two hundred (200)": a figure whose words are not in the registry is compared by its digits. */
  const digits = (clause: string): number[] =>
    [...clause.matchAll(/\((\d+)\)/g)].map((m) => Number(m[1]));

  it('6.5 states what a license, the Free plan and free Professional cover', () => {
    const clause = paragraph('Number of Machines.');
    expect(figureBefore(clause, ' Machines at the same time')).toEqual(
      stated(MACHINES_PER_LICENSE)
    );
    expect(figureBefore(clause, ' Machines, and Professional at no charge')).toEqual(
      stated(FREE_ACCOUNT_MACHINES)
    );
    const free = clause.slice(clause.indexOf('Professional at no charge covers'));
    expect(legalFigures(free)[0]).toEqual(stated(FREE_PROFESSIONAL_MACHINES));
  });

  it('6.5 states the days a new Machine is free and how many may be new at once', () => {
    const clause = paragraph('What counts.');
    expect(figureBefore(clause, ' days a Machine is new')).toEqual(stated(NEW_MACHINE_FREE_DAYS));
    expect(digits(clause)).toEqual([NEW_MACHINE_FREE_DAYS, NEW_MACHINES_AT_ONCE_MAX]);
    expect(clause).toMatch(/unless an Order Form states otherwise/);
  });

  it('6.5 states when a removal can be undone and when the Machine may come back', () => {
    const clause = paragraph('Removing a Machine.');
    expect(digits(clause)).toEqual([
      NEW_MACHINE_FREE_DAYS,
      REMOVED_MACHINE_RETURN_DAYS,
      REMOVED_MACHINE_UNDO_HOURS,
    ]);
    expect(clause).toContain('We refuse no license renewal because of the number of Machines');
  });

  it('6.5 states the days after which new work waits on all Machines, and stops nothing that runs', () => {
    const clause = paragraph('More Machines than covered.');
    expect(digits(clause)).toEqual([OVER_LIMIT_ALL_MACHINES_DAYS]);
    expect(clause).toContain('never a reason for us to stop running Repositories');
  });

  it('6.4 and the Enterprise licence cover the machines of the smallest Enterprise where none is agreed', () => {
    const clause = section(newest('terms-of-service'), '6.4');
    expect(clause).toMatch(/may set another number of new Machines for Section 6\.5/);
    expect(digits(clause)).toEqual([ENTERPRISE_MACHINES]);
    const limit = newest('enterprise-license')
      .split('\n')
      .find((l) => l.includes('"Machine Limit" means'));
    expect(limit).toBeDefined();
    expect(digits(limit ?? '')).toEqual([ENTERPRISE_MACHINES]);
  });

  it('6.6 states the Machines of an application that is not decided yet', () => {
    expect(figureBefore(section(newest('terms-of-service'), '6.6'), ' covered Machine;')).toEqual({
      word: 'one',
      value: FREE_PROFESSIONAL_PROVISIONAL_MACHINES,
    });
  });

  it('control: the reader catches a figure without digits and a word beside another digit', () => {
    const old =
      '- "Machine Limit" means the number of Machines, as stated in the Order Form, or 25 where none is stated.';
    expect(legalFigures(old)).toEqual([]);
    expect(numberValues(old)).not.toContain(ENTERPRISE_MACHINES);
    const drifted = 'Each license covers up to five (6) Machines at the same time.';
    expect(figureBefore(drifted, ' Machines at the same time')).not.toEqual(
      stated(MACHINES_PER_LICENSE)
    );
  });
});

describe('a company record without its optional values', () => {
  afterEach(() => {
    vi.doUnmock('../entity.generated.js');
    vi.resetModules();
  });

  it('the legal barrel reads the record, and no consent notice prints a missing value', async () => {
    vi.resetModules();
    vi.doMock('../entity.generated.js', () => ({
      LEGAL_ENTITY: {
        legalName: 'Fixture Seller',
        registryCode: undefined,
        vatNumber: undefined,
      },
    }));
    const legal = await import('../index.js');
    expect(legal.LEGAL_ENTITY.registryCode).toBeUndefined();
    expect(legal.LEGAL_ENTITY.vatNumber).toBeUndefined();
    const texts = SUPPORTED_LANGUAGES.flatMap((locale) =>
      ACCEPTANCE_METHODS.map((method) => legal.consentNoticeFor(method, locale, 'US').text)
    );
    expect(texts.some((text) => text.includes('Fixture Seller'))).toBe(true);
    for (const text of texts) expect(text).not.toContain('undefined');
  });
});
