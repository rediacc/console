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
    APP.image
  );

beforeEach(() => {
  fetched.mockReset();
});

describe('of several files', () => {
  it('the first one about this image answers, and the summary names it with its state', () => {
    const other = 'services: { x: { image: maker/other } }';
    const { sample, reading } = read(
      '# no file',
      other,
      compose(),
      compose('    privileged: true')
    );
    expect(sample).toEqual({
      ...{ state: 'read', repository: 'maker/notes', file: 'deploy/2.yml' },
      ...{ commit: 'c'.repeat(40), isOtherVersion: false },
    });
    expect(reading?.answers.data).toEqual(['/data']);
  });

  it('a file that wants the machine ends it, whatever a kinder one behind it says', () => {
    const { sample, reading } = read(compose('    privileged: true'), compose());
    expect(sample).toEqual({ state: 'refused', why: ['privileged'] });
    expect(reading).toBeUndefined();
  });

  it.each([
    ['none', ['# Notes']],
    ['none', []],
    ['other_image', ['# Notes', 'services: { x: { image: maker/other } }']],
    ['unclear_program', [`${compose()}  two: { image: ghcr.io/maker/notes }`]],
  ])('none that helps says why: %s', (state, texts) => {
    expect(read(...texts)).toEqual({ sample: { state } });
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
    expect(await makersSample(APP, PRINCIPAL)).toMatchObject({ isUnavailable: true });
  });

  it('that gets no answer at all says so too', async () => {
    fetched.mockRejectedValue(new Error('away'));
    expect(await makersSample(APP, PRINCIPAL)).toMatchObject({ isUnavailable: true });
  });
});

it('gives the summary a sample in the very form that it takes', () => {
  const facts = {
    app: 'Notes',
    image: { name: APP.image, digest: DIGEST, origin: { link: 'same_owner', needsOwnYes: true } },
    ...{ isSearchComplete: true, hasMoreProjects: false, today: '2026-12-28', testedAt: null },
    ...{ leftOut: [], secretNames: [], needsSettings: [], machine: 'm', repository: 'notes' },
    ...{ audience: 'nobody', memoryGb: 1, diskGb: 1, keptFolders: [], helpers: [] },
    ...{ otherPorts: [], licence: 'none', hasOpenSetupPage: false },
  };
  for (const { sample } of [read(compose()), read(compose('    pid: host')), read()]) {
    expect(factsOf({ ...facts, sample }).sample).toEqual(sample);
  }
});
