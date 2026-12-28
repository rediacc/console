/** Which files of a project can show how its makers run it: the simplest compose file first, and none for building or testing. */
import { expect, it } from 'vitest';
import { MAX_SAMPLE_FILES, projectFiles, sampleFiles } from '../index.js';

const names = (paths: string[]) => sampleFiles(paths).map(({ file }) => file);

it('takes compose files first, the nearest and simplest before the others, then the README and the guides', () => {
  const paths = [
    'docs/install/docker.md',
    'README.md',
    'docker/compose.mariadb-tika.yml',
    'docker/compose.sqlite.yml',
    'compose.yaml',
  ];
  expect(names(paths)).toEqual([
    'compose.yaml',
    'docker/compose.sqlite.yml',
    'docker/compose.mariadb-tika.yml',
    'README.md',
  ]);
  expect(names([...paths].reverse())).toEqual(names(paths));
  expect(names(['docs/install/docker.md', 'README.md'])).toEqual([
    'README.md',
    'docs/install/docker.md',
  ]);
});

it('leaves out what the makers use to build and test, and names of no plain form', () => {
  const aside = [
    'docker-compose.dev.yml',
    'compose-test.yaml',
    'tests/compose.yml',
    '.github/compose.yml',
  ];
  const odd = [
    'a b/compose.yml',
    '../compose.yml',
    `${'d/'.repeat(60)}compose.yml`,
    'compose.yml\nx',
  ];
  expect(names([...aside, ...odd, 'main.go', 'composer.json'])).toEqual([]);
});

it('puts the example of the settings beside a compose file of the same folder alone', () => {
  const paths = ['.env.example', 'compose.yml', 'docker/compose.yml', 'docker/.env', 'README.md'];
  expect(sampleFiles(paths)).toEqual([
    { file: 'compose.yml', settings: '.env.example' },
    { file: 'docker/compose.yml', settings: 'docker/.env' },
    { file: 'README.md' },
  ]);
});

it('takes at most four, also of very many', () => {
  const many = Array.from({ length: 5000 }, (_, at) => `docker/compose.a${at}.yml`);
  expect(names(many)).toHaveLength(MAX_SAMPLE_FILES);
});

it('takes the file that compose joins to another one by itself', () => {
  expect(names(['docker-compose.override.yml', 'docker-compose.yml'])).toEqual([
    'docker-compose.yml',
    'docker-compose.override.yml',
  ]);
});

it('puts the file with which a program is run before those for its makers, also in the search', () => {
  const paths = [
    'docker/docker-compose.dev.yml',
    'docker/docker-compose.prod.yml',
    'docker/docker-compose.yml',
    'docs/developer-guide/docker.md',
  ];
  expect(projectFiles(paths)[0]).toBe('docker/docker-compose.yml');
  expect(projectFiles(paths)).not.toContain('docs/developer-guide/docker.md');
});
