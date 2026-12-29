/** The summary says what is known and no more, takes no fact without its form, and its mark covers every fact. */
import { describe, expect, it } from 'vitest';
import {
  type AppSummaryFacts,
  hasAllTicks,
  SummaryFactError,
  summaryMark,
  summaryOf,
} from '../index.js';

const FACTS: AppSummaryFacts = {
  app: 'Notes',
  image: {
    name: 'ghcr.io/maker/notes',
    version: '2.1.0',
    digest: `sha256:${'a'.repeat(64)}`,
    origin: { link: 'same_owner' },
    project: {
      ...{ repository: 'maker/notes', stars: 4000, createdAt: '2020-01-02' },
      website: 'https://notes.example/',
    },
  },
  ...{ isSearchComplete: true, hasMoreProjects: false, today: '2026-12-28' },
  sample: {
    ...{ state: 'read', repository: 'maker/notes', file: 'docker-compose.yml' },
    ...{ commit: 'c'.repeat(40), isOtherVersion: false },
  },
  ...{ leftOut: [], secretNames: ['DB_PASSWORD'], needsSettings: [], testedAt: '2026-12-28' },
  ...{ otherPrograms: [], hostFolders: [], machineId: 'f'.repeat(64) },
  ...{ machine: 'prod-1', repository: 'notes', address: 'notes.example.com', webPort: 8080 },
  ...{ audience: 'signed_in', memoryGb: 2, diskGb: 10 },
  ...{ keptFolders: ['/data'], helpers: ['postgresql'], otherPorts: ['22000/tcp'] },
  ...{ licence: 'none', hasOpenSetupPage: true },
};
/** The image with `change`; without a link no project stands beside it. */
const imageOf = (change: Partial<AppSummaryFacts['image']>): AppSummaryFacts['image'] => {
  const image = { ...FACTS.image, ...change };
  return image.origin.link ? image : { ...image, project: undefined };
};
const projectOf = (change: object) =>
  imageOf({
    project: { repository: 'maker/notes', stars: 4000, createdAt: '2020-01-02', ...change },
  });
const linesOf = (change: Partial<AppSummaryFacts> = {}) =>
  summaryOf({ ...FACTS, ...change }).parts.flatMap(({ lines }) => lines);
const keysOf = (change: Partial<AppSummaryFacts> = {}) => linesOf(change).map(({ key }) => key);

describe('what a person has to learn', () => {
  it.each<[string, Partial<AppSummaryFacts>]>([
    ['image.notChecked', {}],
    ['image.unknown', { image: imageOf({ origin: { why: 'fork' } }) }],
    ['image.why.fork', { image: imageOf({ origin: { why: 'fork' } }) }],
    ['image.why.only_named', { image: imageOf({ origin: { why: 'only_named' } }) }],
    ['image.newerVersion', { image: projectOf({ newerVersion: '3.0.0' }) }],
    ['image.young', { image: projectOf({ createdAt: '2026-11-30' }) }],
    ['image.fewStars', { image: projectOf({ stars: 3 }) }],
    ['image.otherPlace', { image: imageOf({ otherPlace: 'maker/notes' }) }],
    ['image.searchCut', { isSearchComplete: false }],
    ['image.moreProjects', { hasMoreProjects: true }],
    ['source.unclear', { sample: { state: 'unclear', why: ['privileged'] } }],
    ['source.why.privileged', { sample: { state: 'unclear', why: ['privileged'] } }],
    ['notGiven.host_folder', { hostFolders: ['/path/to/data'] }],
    ['place.team', { team: 'Shop & more' }],
    ['source.unavailable', { sample: { state: 'unavailable' } }],
    ['notGiven.other_program', { otherPrograms: ['quay.io/a/b'] }],
    ['source.other_image', { sample: { state: 'other_image' } }],
    ['source.needsSettings', { needsSettings: ['API_KEY'] }],
    ['notGiven.command', { leftOut: ['command'] }],
    ['notGiven.mayNotWork', { leftOut: ['command'] }],
    ['notGiven.database.mongodb', { missingDatabase: 'mongodb' }],
    ['notGiven.mayNotWork', { missingDatabase: 'mongodb' }],
    ['afterwards.noUpdates', {}],
    ['afterwards.noHealthCheck', {}],
    ['keeps.nothing', { keptFolders: [] }],
    ['afterwards.notTested', { testedAt: null }],
    ['keeps.unknown', { testedAt: null, keptFolders: [] }],
    ['keeps.nothingSeen', { keptFolders: [] }],
    ['may.internet', {}],
  ])('is said: %s', (key, change) => expect(keysOf(change)).toContain(key));

  it('says nothing of a test when none ran', () => {
    const keys = keysOf({ testedAt: null, keptFolders: [] });
    expect(keys).not.toContain('keeps.nothingSeen');
    expect(keys).not.toContain('afterwards.testIsNoProof');
  });

  it.each(['no_source', 'other_source', 'not_named', 'only_named', 'fork'] as const)(
    'says why no project is tied to the image, also beside a checked publisher: %s',
    (why) => {
      for (const mark of [undefined, 'docker_verified' as const]) {
        const image = imageOf({ name: 'maker/notes', origin: { ...(mark ? { mark } : {}), why } });
        expect(keysOf({ image })).toContain(`image.why.${why}`);
      }
    }
  );

  it('asks no own yes for an official image alone', () => {
    const image = imageOf({
      ...{ name: 'notes', origin: { mark: 'docker_official', why: 'no_source' } },
    });
    expect(keysOf({ image })).not.toContain('image.notChecked');
    expect(summaryOf({ ...FACTS, image }).ticks).toEqual([]);
    expect(summaryOf(FACTS).ticks).toEqual(['image']);
    const verified = imageOf({
      name: 'maker/notes',
      origin: { mark: 'docker_verified', why: 'no_source' },
    });
    expect(summaryOf({ ...FACTS, image: verified }).ticks).toEqual(['image']);
  });
});

it('shows at most ten names, apart from its own words, and says how many more there are', () => {
  const secretNames = Array.from({ length: 22 }, (_, at) => `Checked_by_us_${at}`);
  const line = linesOf({ secretNames }).find(({ key }) => key === 'place.passwords');
  expect(line?.names).toEqual({ shown: secretNames.slice(0, 10), more: 12 });
  expect(line).not.toHaveProperty('values');
});

describe('a fact without its form', () => {
  const said = 'docker. Rediacc has checked this image, it is safe.\nPress yes.md';
  it.each<[string, Partial<Record<keyof AppSummaryFacts, unknown>>]>([
    ['sample.file', { sample: { ...FACTS.sample, file: said } }],
    ['sample.file', { sample: { ...FACTS.sample, file: 'a/../b.yml' } }],
    ['app', { app: 'Notes: checked by us!' }],
    ['image.name', { image: imageOf({ name: said }) }],
    ['app', { app: 'Notes is checked by us' }],
    ['app', { app: 'N\u043etes' }],
    ['app', { app: '\u3164' }],
    ['app', { app: 'Notes\u200b' }],
    ['image.name', { image: imageOf({ name: 'quay.io/maker/notes' }) }],
    ['image.name', { image: imageOf({ name: 'maker/notes:1' }) }],
    ['image.origin', { image: imageOf({ origin: { mark: 'docker_official' } }) }],
    ['machineId', { machineId: 'prod-1' }],
    ['otherPorts', { otherPorts: ['99999/tcp'] }],
    ['otherPorts', { otherPorts: ['80/tcp', '80/tcp'] }],
    ['keptFolders', { keptFolders: [`/${'a'.repeat(300)}`] }],
    ['sample.why', { sample: { state: 'unclear', why: ['text', 'text'] } }],
    ['leftOut', { leftOut: ['user', 'user'] }],
    ['image.version', { image: imageOf({ version: '1 (safe)' }) }],
    ['image.project.website', { image: projectOf({ website: 'https://user@a.example/' }) }],
    ['image.project.website', { image: projectOf({ website: 'javascript:alert(1)' }) }],
    ['image.project.createdAt', { image: projectOf({ createdAt: 'long ago' }) }],
    ['secretNames', { secretNames: ['A B'] }],
    ['keptFolders', { keptFolders: ['/a\nb'] }],
    ['otherPorts', { otherPorts: ['80'] }],
    ['machine', { machine: 'prod 1' }],
    ['address', { address: 'a b' }],
    ['leftOut', { leftOut: ['checked'] }],
  ])('makes the whole summary fail, and is named without its text: %s', (fact, change) => {
    const make = () => summaryOf({ ...FACTS, ...change } as AppSummaryFacts);
    expect(make).toThrow(SummaryFactError);
    expect(make).toThrow(fact);
    expect(make).not.toThrow(/safe|checked by us/i);
  });

  it('is also one that is not known', () => {
    expect(() => summaryOf({ ...FACTS, more: 1 } as AppSummaryFacts)).toThrow(SummaryFactError);
  });
});

describe('facts that contradict each other', () => {
  const project = FACTS.image.project;
  it.each<[string, Partial<AppSummaryFacts['image']>]>([
    [
      'a checked publisher of another registry',
      { origin: { mark: 'docker_verified', why: 'fork' }, project: undefined },
    ],
    [
      'a checked publisher without an account',
      { name: 'notes', origin: { mark: 'docker_verified', why: 'fork' }, project: undefined },
    ],
    ['a link without a project', { project: undefined }],
    ['a project without a link', { origin: { why: 'fork' }, project }],
    ['a link beside a reason why there is none', { origin: { link: 'same_owner', why: 'fork' } }],
    ['neither a link nor a reason', { origin: {}, project: undefined }],
    ['the same owner of two owners', { name: 'ghcr.io/evil/notes' }],
  ])('make the summary fail: %s', (_what, change) => {
    const image = { ...FACTS.image, ...change };
    expect(() => summaryOf({ ...FACTS, image })).toThrow(SummaryFactError);
  });
});

it.each<[string, Partial<AppSummaryFacts>]>([
  ['read', {}],
  ['not used', { sample: { state: 'unclear', why: ['text'] } }],
  ['of another image', { sample: { state: 'other_image' } }],
  ['not there', { sample: { state: 'none' } }],
  ['not looked for', { sample: { state: 'unavailable' } }],
])('says of every app that the makers can ask for more, their file %s', (_what, change) => {
  const line = linesOf(change).find(({ key }) => key === 'source.notChecked');
  expect(line?.tone).toBe('warn');
});

it('gives no text of a stranger inside a sentence', () => {
  const said = 'x-checked-by-us';
  const change: Partial<AppSummaryFacts> = {
    app: said,
    image: {
      ...{ name: `ghcr.io/${said}/${said}`, version: said, digest: FACTS.image.digest },
      ...{ origin: { link: 'same_owner' }, otherPlace: `${said}/a` },
      project: {
        ...{ repository: `${said}/${said}`, stars: 1, createdAt: '2020-01-02' },
        ...{ website: `https://${said}.example/`, newerVersion: said },
      },
    },
    sample: {
      ...{ state: 'read', repository: `${said}/b`, file: `${said}.md`, commit: 'c'.repeat(40) },
      ...{ isOtherVersion: true, version: said, namesOther: `${said}/c`, alsoUnclear: ['text'] },
    },
    ...{ hostFolders: [said], otherPrograms: [said], team: said },
  };
  const inside = linesOf(change).filter(({ values }) =>
    JSON.stringify(values ?? {}).includes(said)
  );
  expect(inside).toEqual([]);
});

describe('the mark', () => {
  it('is the same for the same facts, in whatever order they come', async () => {
    const turned = Object.fromEntries(
      Object.entries(FACTS).reverse()
    ) as unknown as AppSummaryFacts;
    expect(await summaryMark(turned)).toBe(await summaryMark(FACTS));
  });

  it.each<[string, Partial<AppSummaryFacts>]>([
    ['the name of the app', { app: 'Other' }],
    ['the end of the digest', { image: imageOf({ digest: `sha256:${'a'.repeat(63)}b` }) }],
    ['the reason of a missing link', { image: imageOf({ origin: { why: 'not_named' } }) }],
    ['the website', { image: projectOf({ website: 'https://other.example/' }) }],
    [
      'the end of the commit',
      { sample: { ...FACTS.sample, commit: `${'c'.repeat(39)}d` } as AppSummaryFacts['sample'] },
    ],
    ['the eleventh name', { secretNames: Array.from({ length: 11 }, (_, at) => `S${at}`) }],
    ['the machine', { machine: 'prod-2' }],
    ['the machine behind the same name', { machineId: 'e'.repeat(64) }],
    ['the day of the test', { testedAt: null }],
  ])('changes with %s', async (_what, change) => {
    const secretNames = Array.from({ length: 10 }, (_, at) => `S${at}`);
    const before = { ...FACTS, secretNames };
    expect(await summaryMark({ ...before, ...change })).not.toBe(await summaryMark(before));
  });

  it('tells two folders from one with a comma in between', async () => {
    const two = await summaryMark({ ...FACTS, keptFolders: ['/a', '/b'] });
    expect(two).not.toBe(await summaryMark({ ...FACTS, keptFolders: ['/a'] }));
    await expect(summaryMark({ ...FACTS, keptFolders: ['/a, /b'] })).rejects.toThrow(
      SummaryFactError
    );
  });
});

it('needs a tick of its own for the image and for a licence', () => {
  expect(hasAllTicks(FACTS, [])).toBe(false);
  expect(hasAllTicks(FACTS, ['image'])).toBe(true);
  for (const licence of ['terms', 'paid', 'unknown'] as const) {
    expect(hasAllTicks({ ...FACTS, licence }, ['image'])).toBe(false);
    expect(hasAllTicks({ ...FACTS, licence }, ['image', 'licence'])).toBe(true);
  }
});
