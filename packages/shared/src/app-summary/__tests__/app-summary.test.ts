/** The summary says what is known and no more, and a yes counts for one image alone. */
import { describe, expect, it } from 'vitest';
import { type AppSummaryFacts, mayInstall, summaryMark, summaryOf } from '../index.js';

const FACTS: AppSummaryFacts = {
  app: 'Notes',
  image: {
    name: 'ghcr.io/maker/notes',
    version: '2.1.0',
    digest: `sha256:${'a'.repeat(64)}`,
    origin: { link: 'same_owner', needsOwnYes: true },
    project: {
      ...{ repository: 'maker/notes', stars: 4000, createdAt: '2020-01-02' },
      website: 'https://notes.example/',
    },
  },
  isSearchComplete: true,
  today: '2026-12-28',
  sample: {
    ...{ state: 'read', repository: 'maker/notes', file: 'docker-compose.yml' },
    ...{ commit: 'c'.repeat(40), isOtherVersion: false },
  },
  ...{ leftOut: [], secretNames: ['DB_PASSWORD'], webPort: 8080 },
  ...{ machine: 'prod-1', repository: 'notes', address: 'notes.example.com' },
  ...{ audience: 'signed_in', memoryGb: 2, diskGb: 10 },
  ...{ keptFolders: ['/data'], helpers: ['postgresql'], otherPorts: ['22000/tcp'] },
  ...{ licence: 'none', hasOpenSetupPage: true },
};

const OFFICIAL = { mark: 'docker_official', why: 'no_source', needsOwnYes: false } as const;
const imageOf = (change: Partial<AppSummaryFacts['image']>) => ({ ...FACTS.image, ...change });
const keysOf = (facts: AppSummaryFacts) =>
  summaryOf(facts).parts.flatMap(({ lines }) => lines.map(({ key }) => key));

describe('the image', () => {
  it('is said to be checked by nobody, for all but an official one', () => {
    const others: AppSummaryFacts['image']['origin'][] = [
      { link: 'both_directions', needsOwnYes: true },
      { mark: 'docker_verified', why: 'no_source', needsOwnYes: true },
      { why: 'fork', needsOwnYes: true },
    ];
    for (const origin of others) {
      const facts = { ...FACTS, image: imageOf({ origin }) };
      expect(keysOf(facts)).toContain('image.notChecked');
      expect(summaryOf(facts).ticks).toEqual(['image']);
    }
    const official = { ...FACTS, image: imageOf({ origin: OFFICIAL }) };
    expect(keysOf(official)).not.toContain('image.notChecked');
    expect(summaryOf(official).ticks).toEqual([]);
  });

  it('of unknown origin is said to be so', () => {
    const image = imageOf({ origin: { why: 'only_named', needsOwnYes: true }, project: undefined });
    expect(keysOf({ ...FACTS, image })).toContain('image.unknown');
    expect(keysOf(FACTS)).not.toContain('image.unknown');
  });
});

describe('what the app can do', () => {
  it('names the way out for every app, whatever its image', () => {
    for (const origin of [FACTS.image.origin, OFFICIAL]) {
      const keys = keysOf({ ...FACTS, image: imageOf({ origin }) });
      expect(keys).toEqual(expect.arrayContaining(['may.internet', 'may.network']));
      expect(keys).toContain('afterwards.testIsNoProof');
    }
  });

  it('says that nothing was seen to be kept, and never that nothing is', () => {
    expect(keysOf({ ...FACTS, keptFolders: [] })).toContain('keeps.nothingSeen');
  });
});

describe('the project', () => {
  const project = { repository: 'maker/notes', stars: 4000, createdAt: '2020-01-02' };
  const keys = (change: Partial<typeof project>) =>
    keysOf({ ...FACTS, image: imageOf({ project: { ...project, ...change } }) });

  it('that is young or known to few is said to be so', () => {
    expect(keys({})).not.toEqual(expect.arrayContaining(['image.young']));
    expect(keys({ createdAt: '2026-11-30' })).toContain('image.young');
    expect(keys({ stars: 3 })).toContain('image.fewStars');
    expect(keys({})).not.toContain('image.fewStars');
  });

  it('is told with another place of the same name, and with a search that was cut', () => {
    const image = imageOf({ otherPlace: 'maker/notes' });
    expect(keysOf({ ...FACTS, image })).toContain('image.otherPlace');
    expect(keysOf({ ...FACTS, isSearchComplete: false })).toContain('image.searchCut');
  });
});

describe('the sample file', () => {
  it('is named with its place, and with what it wanted and does not get', () => {
    const { parts } = summaryOf({ ...FACTS, leftOut: ['command', 'device'] });
    const partOf = (id: string) =>
      parts.find((part) => part.id === id)?.lines.map(({ key }) => key);
    expect(partOf('source')).toEqual(['source.file', 'source.ownSetup']);
    expect(partOf('notGiven')).toEqual([
      'notGiven.command',
      'notGiven.device',
      'notGiven.mayNotWork',
    ]);
    expect(summaryOf(FACTS).parts.map(({ id }) => id)).not.toContain('notGiven');
  });

  it('that was refused is said to be so', () => {
    expect(keysOf({ ...FACTS, sample: { state: 'refused' } })).toContain('source.refused');
  });
});

describe('the yes', () => {
  const yes = async (facts = FACTS) => ({
    mark: await summaryMark(facts),
    ticked: ['image'] as const,
  });

  it('needs the tick for the image, and for a licence one of its own', async () => {
    expect(await mayInstall(FACTS, { ...(await yes()), ticked: [] })).toBe(false);
    expect(await mayInstall(FACTS, await yes())).toBe(true);
    for (const licence of ['terms', 'paid', 'unknown'] as const) {
      const facts = { ...FACTS, licence };
      expect(await mayInstall(facts, await yes(facts))).toBe(false);
      const both = { ...(await yes(facts)), ticked: ['image', 'licence'] as const };
      expect(await mayInstall(facts, both)).toBe(true);
    }
  });

  it.each<[string, Partial<AppSummaryFacts>]>([
    [
      'the image behind the same first signs',
      { image: imageOf({ digest: `sha256:${'a'.repeat(63)}b` }) },
    ],
    ['the version', { image: imageOf({ version: '2.1.1' }) }],
    ['the machine', { machine: 'prod-2' }],
    ['who may reach it', { audience: 'nobody' }],
    ['a kept folder', { keptFolders: ['/data', '/more'] }],
    ['what is left out', { leftOut: ['command'] }],
    ['the state of the sample file', { sample: { state: 'none' } }],
    ['a setting with a password', { secretNames: [] }],
  ])('is void when another one stands there: %s', async (_what, change) => {
    expect(await mayInstall({ ...FACTS, ...change }, await yes())).toBe(false);
  });
});
