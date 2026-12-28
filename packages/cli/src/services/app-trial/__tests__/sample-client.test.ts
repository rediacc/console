/** The makers' sample files: the first one about the image decides, a file for another image answers nothing, and no text goes on. */
import { factsOf } from '@rediacc/shared/app-summary';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makersSample, sampleFrom } from '../sample-client.js';

const fetched = vi.hoisted(() => vi.fn());
vi.mock('../../account/account-client.js', () => ({ accountServerFetch: fetched }));

const DIGEST = `sha256:${'a'.repeat(64)}`;
const APP = { image: 'ghcr.io/maker/notes', version: '2.1.0', digest: DIGEST };
const PRINCIPAL = { userId: 'u', orgId: 'o', tokenId: 't' } as never;
const compose = (more = '') =>
  `services:\n  notes:\n    image: ghcr.io/maker/notes:2.1.0\n    volumes: ["d:/data"]\n${more}`;
const FROM = {
  ...{ status: 'found' as const, repository: 'maker/notes' },
  ...{ commit: 'c'.repeat(40), isOtherVersion: false },
};
const read = (...texts: string[]) =>
  sampleFrom(
    { ...FROM, files: texts.map((text, at) => ({ file: `deploy/${at}.yml`, text })) },
    APP
  );

beforeEach(() => {
  fetched.mockReset();
});

describe('of several files', () => {
  it('the first compose file about this image answers, and the summary names it with its state', () => {
    const other = 'services: { x: { image: maker/other } }';
    const { sample, reading } = read(other, compose());
    expect(sample).toEqual({
      ...{ state: 'read', repository: 'maker/notes', file: 'deploy/1.yml' },
      ...{ commit: 'c'.repeat(40), isOtherVersion: false, version: '2.1.0' },
    });
    expect(reading?.answers.data).toEqual(['/data']);
  });

  it('what one of them wants is told, before or behind a kinder one', () => {
    for (const texts of [
      [compose(), compose('    privileged: true')],
      [compose('    privileged: true'), compose()],
    ]) {
      const { sample, reading } = read(...texts);
      expect(sample).toMatchObject({ state: 'read', alsoUnclear: ['privileged'] });
      expect(reading?.answers.data).toEqual(['/data']);
    }
  });

  const RUN = 'docker run -v notes:/data ghcr.io/maker/notes';
  const files = (...all: [file: string, text?: string][]) =>
    sampleFrom({ ...FROM, files: all.map(([file, text]) => ({ file, text })) }, APP);

  it('a page answers alone, and never beside something that is not understood', () => {
    expect(files(['README.md', RUN]).reading?.state).toBe('partly');
    const bad = files(['compose.yml', compose('    pid: host')], ['README.md', RUN]);
    expect(bad).toEqual({ sample: { state: 'unclear', why: ['privileged'] } });
    const behind = files(
      ['compose.yml', compose()],
      ['README.md', `${RUN}\ndocker run --privileged x`]
    );
    expect(behind.sample).toMatchObject({ file: 'compose.yml', alsoUnclear: ['privileged'] });
  });

  it('one that could not be read, or that compose joins by itself, is told', () => {
    expect(files(['compose.yml'], ['README.md', RUN])).toEqual({
      sample: { state: 'unclear', why: ['text'] },
    });
    const joined = files(['compose.yml', compose()], ['docker-compose.override.yml', compose()]);
    expect(joined.sample).toMatchObject({ alsoUnclear: ['other_file'] });
  });

  it.each([
    ['none', [['README.md', '# Notes']]],
    ['none', []],
    [
      'other_image',
      [
        ['a.yml', 'services: { x: { image: maker/other } }'],
        ['README.md', '#'],
      ],
    ],
    ['unclear', [['a.yml', `${compose()}\n---\n${compose()}`]]],
    ['unclear', [['a.yml', `${compose()}  two: { image: ghcr.io/maker/notes }`]]],
    ['unclear', [['a.yml', 'services: { n: { image: "ghcr.io/maker/notes:${TAG}" } }']]],
  ] as [string, [string, string][]][])('none that answers says why: %s', (state, all) => {
    const { sample, reading } = files(...all);
    expect(sample.state).toBe(state);
    expect(reading).toBeUndefined();
  });

  it.each([
    ['0.1', true],
    ['2.1', false],
    ['v2.1.0', false],
    ['2.1.0-rc1', true],
    ['latest', false],
    ['2.10', true],
  ])('a file for the version %s says so', (version, isOtherVersion) => {
    const text = `services: { n: { image: "ghcr.io/maker/notes:${version}" } }`;
    expect(read(text).sample).toMatchObject({ version, isOtherVersion });
  });

  it('a file that names the same app in the other registry counts', () => {
    const files = [{ file: 'compose.yml', text: 'services: { n: { image: hubmaker/notes } }' }];
    const app = { ...APP, otherPlace: 'hubmaker/notes' };
    expect(sampleFrom({ ...FROM, files }, app).sample).toMatchObject({
      ...{ state: 'read', namesOther: 'hubmaker/notes' },
    });
    expect(sampleFrom({ ...FROM, files }, APP).sample.state).toBe('other_image');
  });
});

describe('the question to the account server', () => {
  it('names the image with its digest and no project', async () => {
    fetched.mockResolvedValue({ ...FROM, files: [{ file: 'compose.yml', text: compose() }] });
    const { sample } = await makersSample(APP, PRINCIPAL);
    expect(sample.state).toBe('read');
    expect(fetched).toHaveBeenCalledExactlyOnceWith('/account/api/v1/app-lookup/sample', {
      ...{ method: 'POST', ipRebind: false },
      body: { image: `ghcr.io/maker/notes:2.1.0@${DIGEST}` },
    });
  });

  it('fills the settings that lie beside a file', async () => {
    const text = 'services: { n: { image: ghcr.io/maker/notes, volumes: ["d:${PLACE}"] } }';
    const files = [{ file: 'compose.yml', text, settings: 'PLACE=/kept' }];
    fetched.mockResolvedValue({ ...FROM, files });
    expect((await makersSample(APP, PRINCIPAL)).reading?.answers.data).toEqual(['/kept']);
  });

  it('that finds no project says that there is no file', async () => {
    fetched.mockResolvedValue({ status: 'no_project' });
    expect(await makersSample(APP, PRINCIPAL)).toEqual({ sample: { state: 'none' } });
  });

  it.each([
    ['cannot look now', { status: 'unavailable', why: 'limited' }],
    ['answers in another form', { ...FROM, commit: 'main', files: [] }],
    ['names a file outside the project', { ...FROM, files: [{ file: '../a.yml', text: '' }] }],
  ])('that %s says so, and is never read as "there is no file"', async (_what, answer) => {
    fetched.mockResolvedValue(answer);
    expect(await makersSample(APP, PRINCIPAL)).toEqual({ sample: { state: 'unavailable' } });
  });

  it('that gets no answer at all says so too', async () => {
    fetched.mockRejectedValue(new Error('away'));
    expect(await makersSample(APP, PRINCIPAL)).toEqual({ sample: { state: 'unavailable' } });
  });
});

it('gives the summary a sample in the very form that it takes', () => {
  const facts = {
    app: 'Notes',
    image: { name: APP.image, digest: DIGEST, origin: { why: 'no_source' } },
    ...{ isSearchComplete: true, hasMoreProjects: false, today: '2026-12-28', testedAt: null },
    ...{
      leftOut: [],
      secretNames: [],
      needsSettings: [],
      machine: 'm',
      machineId: 'f'.repeat(64),
      otherPrograms: [],
      hostFolders: [],
      repository: 'notes',
    },
    ...{ audience: 'nobody', memoryGb: 1, diskGb: 1, keptFolders: [], helpers: [] },
    ...{ otherPorts: [], licence: 'none', hasOpenSetupPage: false },
  };
  for (const { sample } of [
    read(compose()),
    read(compose('    pid: host')),
    read(compose(), 'a: 1'),
    read(),
  ]) {
    expect(factsOf({ ...facts, sample }).sample).toEqual(sample);
  }
});
