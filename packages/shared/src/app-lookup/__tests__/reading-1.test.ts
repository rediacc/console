/** Ways to get a false origin or to hold the server, each tried and closed. */
import { describe, expect, it } from 'vitest';
import {
  githubRepositoryOf,
  type ImageRef,
  imagesOfProject,
  type OriginEvidence,
  originOf,
  parseImageRef,
} from '../index.js';

const ref = (text: string): ImageRef => {
  const image = parseImageRef(text);
  if (!image) throw new Error(`no image: ${text}`);
  return image;
};
const names = (text: string) =>
  imagesOfProject({ fullName: 'a/b', isFork: false, texts: [text] }).map(
    (image) => image.repository
  );
const judge = (image: string, change: Partial<OriginEvidence> = {}, texts: string[] = []) =>
  originOf({
    image: ref(image),
    source: 'https://github.com/maker/notes',
    repository: { fullName: 'maker/notes', isFork: false, texts },
    ...change,
  });

describe('a mark of Docker Hub', () => {
  it('speaks of the image alone and links it to no project', () => {
    const readme = ['docker pull postgres'];
    const official = judge('postgres', { source: undefined }, readme);
    expect(official).toMatchObject({ mark: 'docker_official', needsOwnYes: false });
    expect(official).not.toHaveProperty('link');
    const verified = judge('company/tool', { isVerifiedPublisher: true }, ['image: company/tool']);
    expect(verified).toMatchObject({ mark: 'docker_verified', needsOwnYes: true });
    expect(verified).not.toHaveProperty('link');
  });
});

describe('a link to a project', () => {
  it('is none for a fork, whoever owns it', () => {
    const repository = {
      fullName: 'evil/notes',
      isFork: true,
      texts: ['image: ghcr.io/evil/notes'],
    };
    const source = 'https://github.com/evil/notes';
    const origin = judge('ghcr.io/evil/notes', { repository, source });
    expect(origin).toEqual({ why: 'fork', needsOwnYes: true });
  });

  it('by the same owner still needs the yes of the person', () => {
    expect(judge('ghcr.io/maker/notes')).toEqual({ link: 'same_owner', needsOwnYes: true });
  });

  it('is none on Docker Hub, where a stranger can have the account or the last name', () => {
    const readme = ['maker/notes', 'evil/notes', 'notes/server'].map(
      (name) => `docker pull ${name}`
    );
    for (const image of ['maker/notes', 'evil/notes', 'notes/server']) {
      expect(judge(image, {}, readme)).toEqual({ why: 'only_named', needsOwnYes: true });
    }
  });

  it('in both directions needs a checked publisher or the owner, and the name of the project', () => {
    const readme = ['maker/notes', 'company/notes', 'company/other', 'ghcr.io/maker/notes'].map(
      (name) => `docker pull ${name}`
    );
    const checked = { isVerifiedPublisher: true };
    const both = { link: 'both_directions', needsOwnYes: true };
    expect(judge('company/notes', checked, readme)).toEqual({ mark: 'docker_verified', ...both });
    expect(judge('ghcr.io/maker/notes', {}, readme)).toEqual(both);
    expect(judge('company/other', checked, readme)).not.toHaveProperty('link');
    expect(judge('ghcr.io/evil/notes', {}, ['docker pull ghcr.io/evil/notes']).why).toBe(
      'only_named'
    );
  });

  it('saves nobody the own yes; only an official image does', () => {
    expect(judge('postgres', { source: undefined }).needsOwnYes).toBe(false);
    for (const image of ['maker/notes', 'ghcr.io/maker/notes', 'quite/another']) {
      for (const isVerifiedPublisher of [true, false]) {
        const texts = [`docker pull ${image}`];
        expect(judge(image, { isVerifiedPublisher }, texts).needsOwnYes).toBe(true);
      }
    }
  });
});

describe('the images in a text', () => {
  it.each([
    ['docker pull --platform linux/amd64 real/app', ['real/app']],
    ['docker pull --platform=linux/amd64 -q real/app', ['real/app']],
    ['docker run --rm real/app scan other/target', ['real/app']],
    ['docker run -it --name x -e A=b/c real/app other/target', ['real/app']],
    ['docker run --cap-add NET_ADMIN --pull always real/app', ['real/app']],
    ['docker run --new-option some/thing real/app', []],
    ['docker pull --new-option some/thing', []],
    ["docker run -e 'A=b c/d e' real/app", []],
    ['docker run --env="A=b c/d" real/app', []],
    ['docker run -e "A=b" real/app', ['real/app']],
  ])('of %s are %j', (text, images) => expect(names(text)).toEqual(images));
});

describe('a text made to hold the server', () => {
  const LETTERS = 'a'.repeat(240_000);
  it.each([
    ['a variable without end', `image: a/b:\${${LETTERS}`],
    ['many marks at the end of a word', `image: ${')'.repeat(240_000)}x`],
    [
      'a different image on each line',
      Array.from({ length: 16_000 }, (_, at) => `image: a/b${at}`).join('\n'),
    ],
    ['commands without end', 'docker run -e '.repeat(17_000)],
    ['pulls without end', 'docker pull -q '.repeat(16_000)],
    ['line ends without a line', `docker run ${'\\ '.repeat(100_000)}`],
  ])('is read at once: %s', (_what, text) => {
    const start = performance.now();
    expect(names(text).length).toBeLessThanOrEqual(200);
    expect(performance.now() - start).toBeLessThan(400);
  });
});

it.each(['https://github.com/../user', 'https://github.com/a/..', 'https://github.com/./a'])(
  'reads no repository from %s',
  (link) => expect(githubRepositoryOf(link)).toBeUndefined()
);
