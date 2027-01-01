/** The version to install is what the makers call `latest`, by its content. The highest number can be years old. */
import { describe, expect, it } from 'vitest';
import { type ListedTag, versionOfLatest, versionOfRelease } from '../index.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-28');
const tag = (name: string, digest = name, daysAgo = 0): ListedTag => ({
  ...{ name, digest },
  updated: NOW - daysAgo * DAY,
});

describe('the version that `latest` is', () => {
  it.each<[string, ListedTag[], string | undefined]>([
    [
      'the fullest of the same content',
      [tag('latest', 'a'), tag('2.1', 'a'), tag('2.1.4', 'a'), tag('2', 'a')],
      '2.1.4',
    ],
    [
      'and not a higher number of another content',
      [tag('latest', 'a'), tag('0.6.28', 'a'), tag('2021.12.16', 'old')],
      '0.6.28',
    ],
    [
      'a build of a version, the shortest name',
      [
        tag('latest', 'a'),
        tag('1.7.7-apache-x', 'a'),
        tag('1.7.7-apache', 'a'),
        tag('1.3.6', 'old', 2000),
      ],
      '1.7.7-apache',
    ],
    [
      'a plain version before a build',
      [tag('latest', 'a'), tag('0.6.28-ls416', 'a'), tag('0.6.28', 'a')],
      '0.6.28',
    ],
    [
      'a version of the same weeks beside a build of every day',
      [tag('latest', 'a'), tag('main', 'a'), tag('3.1.0', 'b', 20)],
      '3.1.0',
    ],
    [
      'itself, when every version is much older',
      [tag('latest', 'a'), tag('1.3.6', 'b', 400)],
      'latest',
    ],
    [
      'itself, when a date is all that it bears',
      [tag('latest', 'a'), tag('261223', 'a')],
      'latest',
    ],
    ['nothing without it', [tag('1.2.3')], undefined],
    ['nothing in an empty list', [], undefined],
  ])('is %s', (_what, tags, version) => {
    expect(versionOfLatest(tags)).toBe(version);
    expect(versionOfLatest([...tags].reverse())).toBe(version);
  });

  it('does not take two tags without a content for the same', () => {
    const bare = [
      { name: 'latest', updated: NOW },
      { name: '1.0.0', updated: NOW - 400 * DAY },
    ];
    expect(versionOfLatest(bare)).toBe('latest');
  });
});

it.each([
  ['v1.2.3', 'v1.2.3'],
  ['notes@3.7.6', '3.7.6'],
  ['No-Tes-v2.0', '2.0'],
  ['release-4.1', '4.1'],
  ['notes-client@9.0.0', undefined],
  ['client@9.0.0', undefined],
  ['notes@3.7.6-rc1', undefined],
  ['nightly', undefined],
])('reads the release %s of the project notes as %s', (name, version) => {
  expect(versionOfRelease(name, 'notes')).toBe(version);
});
