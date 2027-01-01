/** The one rule for a short name, and that nobody else has one of his own. */

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runInRequestContext } from '../../core/request-context.js';
import { keyRef } from '../../repo/exact-ref.js';
import { grandTagsOf, resolveRepoKey } from '../config-resources-resolve.js';
import {
  fullName,
  isOriginalKey,
  rememberFamilies,
  shortArchived,
  shortName,
} from '../short-name.js';

const APP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COPY = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const COMMIT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const app = { repositoryGuid: APP };
const other = { repositoryGuid: COPY };
const fork = { repositoryGuid: COPY, grandGuid: APP, parentGuid: APP };
const restored = { repositoryGuid: COPY, grandGuid: APP };
const commit = { repositoryGuid: COMMIT, grandGuid: APP, parentGuid: APP, immutable: true };

const FAMILIES = {
  shop: { grand: 'latest', tags: { latest: app, qa: fork } },
  // Restored, and nothing proves that it is a copy.
  back: { grand: 'latest', tags: { latest: restored } },
  // A copy that stands alone.
  lone: { grand: 'latest', tags: { latest: fork } },
  mixed: { grand: 'latest', tags: { latest: app, old: restored } },
  [COMMIT]: { grand: 'work', tags: { latest: commit, work: fork } },
  desk: { grand: 'live', tags: { live: app, latest: fork } },
  pair: { grand: 'live', tags: { live: app, latest: other } },
  twin: { grand: 'latest', tags: { latest: app, live: other } },
  // The bare name means the fork.
  turned: { grand: 'live', tags: { live: fork, latest: app } },
};
const ORDINARY = ['shop', 'back', 'lone', 'mixed', COMMIT];
const keysOf = (family: string): string[] =>
  Object.keys(FAMILIES[family as keyof typeof FAMILIES].tags).map((tag) => `${family}:${tag}`);

afterEach(() => {
  vi.unstubAllEnvs();
  rememberFamilies(undefined);
});

it('an app that was restored is an original, by its tag', () => {
  rememberFamilies(FAMILIES);
  expect(isOriginalKey('back:latest')).toBe(true);
  expect(isOriginalKey('mixed:old')).toBe(false);
});

describe('a short name', () => {
  it('is what it always was where the original is `latest`', () => {
    rememberFamilies(FAMILIES);
    for (const key of ORDINARY.flatMap(keysOf)) {
      expect(shortName(key), key).toBe(key.replace(/:latest$/, ''));
    }
  });

  it.each([
    ['desk:live', 'desk:live'],
    ['desk:latest', 'desk:latest'],
    ['pair:latest', 'pair:latest'],
    ['twin:latest', 'twin:latest'],
    ['twin:live', 'twin:live'],
    ['turned:latest', 'turned:latest'],
    ['desk', 'desk'],
    ['gone:latest', 'gone'],
    ['gone:qa', 'gone:qa'],
    ['constructor:latest', 'constructor'],
    ['any other text', 'any other text'],
  ])('of %s is %s', (key, name) => {
    rememberFamilies(FAMILIES);
    expect(shortName(key)).toBe(name);
  });

  it('means the same repository when it is typed again, and so does its full name', () => {
    rememberFamilies(FAMILIES);
    const keys = Object.keys(FAMILIES).flatMap(keysOf);
    const repos = Object.fromEntries(keys.map((key) => [key, app]));
    for (const key of keys) {
      const name = shortName(key);
      expect(resolveRepoKey(repos, name, grandTagsOf(FAMILIES)), name).toBe(key);
      expect(fullName(name)).toBe(key);
    }
    expect(fullName('desk')).toBe('desk:live');
    expect(keyRef('desk')).toBe('desk:live');
    expect(keyRef('shop')).toBe('shop:latest');
    expect(keyRef(COMMIT)).toBe(COMMIT);
  });

  it.each([
    ['desk:live', true],
    ['desk:latest', false],
    ['pair:latest', true],
    ['shop', true],
    ['shop:qa', false],
    ['gone:latest', true],
    ['gone:qa', false],
    ['constructor:latest', true],
  ])('%s is an original: %s', (key, is) => {
    rememberFamilies(FAMILIES);
    expect(isOriginalKey(key)).toBe(is);
  });
});

describe('the short name of an archived record', () => {
  it.each([
    [{ ...app, name: 'gone', tag: 'latest' }, 'gone'],
    [{ ...app, name: 'gone', tag: 'live' }, 'gone:live'],
    [{ ...restored, name: 'gone', tag: 'latest' }, 'gone'],
    [{ ...fork, name: 'gone', tag: 'latest' }, 'gone:latest'],
    [{ ...fork, name: 'gone', tag: 'qa' }, 'gone:qa'],
    [{ ...app, name: 'gone', tag: '' }, 'gone'],
    [{ ...app, name: 'shop', tag: 'latest' }, 'shop'],
    [{ ...other, name: 'desk', tag: 'latest' }, 'desk:latest'],
    [{ ...commit, name: COMMIT, tag: 'latest' }, COMMIT],
  ])('%o is %s', (record, name) => {
    rememberFamilies(FAMILIES);
    expect(shortArchived(record)).toBe(name);
  });
});

describe('the families', () => {
  it('are those of the config in use', () => {
    vi.stubEnv('REDIACC_CONFIG', 'one');
    rememberFamilies(FAMILIES);
    vi.stubEnv('REDIACC_CONFIG', 'two');
    expect(shortName('desk:latest')).toBe('desk');
    vi.stubEnv('REDIACC_CONFIG', 'one');
    expect(shortName('desk:latest')).toBe('desk:latest');
  });

  it('are those of its own config in a request, and nobody else gets them', async () => {
    const inRequest = (repositories: object, look: () => void) =>
      runInRequestContext({ config: { config: { resources: { repositories } } } } as never, () => {
        rememberFamilies(FAMILIES);
        look();
        return Promise.resolve();
      });
    await inRequest({ mine: FAMILIES.desk }, () => {
      expect(shortName('mine:latest')).toBe('mine:latest');
      expect(shortName('desk:latest')).toBe('desk');
    });
    expect(shortName('mine:latest')).toBe('mine');
    expect(shortName('desk:latest')).toBe('desk');
  });
});

/** Files with a `latest` of their own, and what they do with it. A file that says a name to a person does not belong here. */
const ALLOWED: Record<string, string> = {
  'commands/repo-batch-utils.ts': 'isForkTag: the address of a fork, as the machine builds it',
  'commands/repo-undelete.ts': 'nameTaken: makes a new name',
  'commands/vscode-expose.ts': 'editorHost: the address of an editor, as the machine builds it',
  'services/config/family-place.ts': 'otherFamily: makes a new name',
  'services/config/short-name.ts': 'the rule',
  'services/repo/repo-slug-collision.ts': 'compares keys, both cut in the same way',
};
const OWN_RULE =
  /[!=]== '(?::)?latest'|:latest\$\/|endsWith\([`'][^)]*(?:latest|GRAND_TAG)|slice\(0, -7\)/;

it('is made nowhere else', () => {
  const root = join(import.meta.dirname, '../../..');
  const own = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.includes('__tests__'))
    .filter((file) => OWN_RULE.test(readFileSync(join(root, file), 'utf8')))
    .map((file) => relative(root, join(root, file)));
  expect(new Set(own)).toEqual(new Set(Object.keys(ALLOWED)));
});
