import { describe, expect, it } from 'vitest';
import {
  chooseVersion,
  githubRepositoryOf,
  type ImageRef,
  imagesOfProject,
  type MakerEvidence,
  parseImageRef,
  projectFiles,
  proveMaker,
} from '../index.js';

const ref = (text: string): ImageRef => {
  const image = parseImageRef(text);
  if (!image) throw new Error(`no image: ${text}`);
  return image;
};

describe('the name of an image', () => {
  const digest = `sha256:${'a'.repeat(64)}`;
  it.each([
    ['nginx', { registry: 'docker', repository: 'library/nginx' }],
    ['docker.io/some/app:1.2', { registry: 'docker', repository: 'some/app', tag: '1.2' }],
    ['ghcr.io/some/deep/app', { registry: 'github', repository: 'some/deep/app' }],
    [`some/app:1@${digest}`, { registry: 'docker', repository: 'some/app', tag: '1', digest }],
  ])('reads %s', (text, image) => expect(parseImageRef(text)).toEqual(image));

  it.each([
    'evil.example/some/app',
    'localhost/some/app',
    'ghcr.io/app',
    'some/../app',
    'some/app@sha256:12',
    'Some/App',
    'some/app:a b',
    `some/app@${digest}@${digest}`,
    'https://ghcr.io/some/app',
    'ghcr.io.evil.example/some/app',
  ])('refuses %s', (text) => expect(parseImageRef(text)).toBeUndefined());
});

describe('the version', () => {
  it('is the highest stable one, however the tags are sorted', () => {
    const tags = [
      'v1.91.1',
      'v4.0.1',
      'v4.0',
      'v3.12.0',
      '9999-beta',
      'v5.0.0-rc.1',
      '20261227',
      'main',
    ];
    expect(chooseVersion(tags)).toEqual({ tag: 'v4.0.1' });
  });

  it('says when the project has released another one', () => {
    expect(chooseVersion(['2021.12.1', '4.0.1'], 'v4.0.1')).toEqual({
      tag: '2021.12.1',
      release: 'v4.0.1',
    });
    expect(chooseVersion(['4.0.1'], 'v4.0.1')).toEqual({ tag: '4.0.1' });
    expect(chooseVersion(['4.0.1'], 'summer')).toEqual({ tag: '4.0.1' });
  });

  it('is `latest` only without any version, and nothing without that', () => {
    expect(chooseVersion(['latest', 'main'])).toEqual({ tag: 'latest' });
    expect(chooseVersion(['main', 'sha-1234567', '1234567'])).toBeUndefined();
  });
});

describe('the files of a project', () => {
  it('are the README and what tells about Docker, the nearest first', () => {
    const paths = [
      'docs/install/docker.mdx',
      'src/docker.ts',
      'node_modules/a/docker-compose.yml',
      '.devcontainer/docker-compose.yml',
      'docker-compose.yml',
      'docs/README.md',
      'README.md',
    ];
    const read = ['README.md', 'docker-compose.yml', 'docs/install/docker.mdx'];
    expect(projectFiles(paths)).toEqual(read);
  });

  it('are at most eight', () => {
    const many = Array.from({ length: 50 }, (_, at) => `docker-${at}.md`);
    expect(projectFiles([...many, 'README.md'])).toHaveLength(8);
    expect(projectFiles([...many, 'README.md'])[0]).toBe('README.md');
  });
});

describe('the proof of the maker', () => {
  const judge = (change: Partial<MakerEvidence>, texts: string[] = []) =>
    proveMaker({
      image: ref('some/app'),
      source: 'https://github.com/project/app',
      repository: { fullName: 'project/app', texts },
      ...change,
    });

  it('takes the marks of Docker Hub', () => {
    expect(proveMaker({ image: ref('nginx') })).toEqual({ isProven: true, by: 'docker_official' });
    expect(judge({ isVerifiedPublisher: true })).toEqual({ isProven: true, by: 'docker_verified' });
    const elsewhere = judge({ image: ref('ghcr.io/library/app'), isVerifiedPublisher: true });
    expect(elsewhere.isProven).toBe(false);
  });

  it('takes the account at GitHub that owns the repository', () => {
    expect(judge({ image: ref('ghcr.io/project/server') })).toEqual({
      isProven: true,
      by: 'same_owner',
    });
    const unlabelled = judge({ image: ref('ghcr.io/project/server'), source: undefined });
    expect(unlabelled).toEqual({ isProven: true, by: 'same_owner' });
    expect(judge({ image: ref('ghcr.io/projects/server') }).isProven).toBe(false);
    const elsewhere = judge({
      image: ref('ghcr.io/project/server'),
      source: 'https://github.com/x/y',
    });
    expect(elsewhere).toEqual({ isProven: false, why: 'other_source' });
  });

  it.each([
    'services:\n  app:\n    image: "some/app:1.2"',
    'image: ${APP_IMAGE:-docker.io/some/app}:${APP_TAG:-1.2}',
    'image: some/app:$TAG',
    'image: some/app:${TAG:?}',
    'Run `docker pull some/app`.',
    'See https://hub.docker.com/r/some/app/ for more.',
    'It lies at docker.io/some/app.',
    'docker run -d \\\n  --name app -p 80:80 \\\n  -v /srv:/data \\\n  some/app:latest\n',
  ])('takes a project that names the image: %s', (text) => {
    expect(judge({}, [text])).toEqual({ isProven: true, by: 'named_by_project' });
  });

  it.each([
    ['the name of a repository', 'some/app and https://github.com/some/app'],
    ['an image of another registry', 'image: ghcr.io/some/app'],
    ['a longer name', 'image: some/app-proxy'],
    ['the same name below another host', 'image: evil.example/some/app'],
    ['a value of the run line', 'docker run -v some/app other/image'],
    ['the command behind the image', 'docker run other/image some/app'],
  ])('does not take %s', (_what, text) => {
    expect(judge({}, [text])).toEqual({ isProven: false, why: 'not_named_by_project' });
  });

  it('lists the images of a project, each once', () => {
    const texts = [
      'image: postgres:18\nimage: some/app:1.0',
      'docker pull some/app\nimage: ghcr.io/some/app',
    ];
    const images = imagesOfProject({ fullName: 'project/app', texts });
    expect(images).toHaveLength(3);
    expect(images).toEqual(
      expect.arrayContaining([ref('some/app'), ref('postgres'), ref('ghcr.io/some/app')])
    );
  });

  it('does not take the word of the image', () => {
    const unlabelled = judge({ source: undefined }, ['docker pull some/app']);
    expect(unlabelled).toEqual({ isProven: false, why: 'no_source' });
    expect(judge({ repository: undefined })).toEqual({ isProven: false, why: 'no_source' });
    const forged = judge({ source: 'https://github.com/other/app' }, ['docker pull some/app']);
    expect(forged).toEqual({ isProven: false, why: 'other_source' });
  });

  it.each([
    'http://github.com/project/app',
    'https://github.com.evil.example/project/app',
    'https://github.com/project/app/../../other/app',
    'https://github.com@evil.example/project/app',
    'https://github.com/project',
  ])('reads no repository from %s', (link) => expect(githubRepositoryOf(link)).toBeUndefined());
});
