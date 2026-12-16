/**
 * The "Repositories" hint picture is drawn from the visual kit and holds to the kit's meaning
 * rules (validate level 2): kit roles only, the lock in the secret role, no text in the picture.
 *
 * The picture imports @rediacc/account-ui, which only tsx resolves here (the website tsconfig
 * paths; vitest has no alias for it, as scripts/__tests__/build-scenes.test.ts notes), so the
 * check runs in a tsx child process and reports JSON.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WWW = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const TSX = path.join(WWW, '../../node_modules/.bin/tsx');

const PROBE = `
import { validate } from '@rediacc/account-ui/visual-kit/core';
import { repositoryPicture } from './src/components/pricing/repository-picture.ts';
const box = repositoryPicture.nodes.find((n) => n.id === 'repository');
console.log(JSON.stringify({
  issues: validate(repositoryPicture, { level: 2 }),
  children: box?.children ?? [],
  labels: repositoryPicture.labels,
}));
`;

describe('the repository hint picture', () => {
  const report = JSON.parse(
    execFileSync(TSX, ['--eval', PROBE], { cwd: WWW, encoding: 'utf8', timeout: 60_000 })
  ) as { issues: unknown[]; children: string[]; labels: unknown[] };

  it('passes the visual kit checks at level 2', () => {
    expect(report.issues).toEqual([]);
  });

  it('draws the app, the database and the files inside the one repository box, with no text', () => {
    expect(report.children).toEqual(
      expect.arrayContaining(['app', 'database', 'file-0', 'file-1', 'file-2', 'seal'])
    );
    expect(report.labels).toEqual([]);
  });
});
