import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * renet keeps an original for a week unless the call says `now`. Whoever calls `repository_delete` has to say which one it
 * wants: a call that forgets it leaves a second copy of the data on the machine.
 */
const SRC = join(import.meta.dirname, '../../..');

/** A person's `repo delete`: a copy goes at once anyway, and `now` is passed on only when the person gave it. */
const DECIDES_ITSELF: readonly string[] = [
  'commands/repo-delete-week.ts',
  'commands/repo-create-delete-teardown.ts',
] as const;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

/** The `functionName: 'repository_delete'` calls of a source, each with the text up to its end. */
const callsIn = (text: string): string[] =>
  [...text.matchAll(/functionName: 'repository_delete',[\s\S]*?params: \{[^}]*\}/g)].map(
    ([call]) => call
  );

/** `machine prune` and `orphan delete` go through repository_delete_keep (orphan-repos-delete.test.ts). */
describe('every delete of an image says whether it is at once', () => {
  const calls = sources(SRC)
    .map((path) => ({ file: relative(SRC, path), calls: callsIn(readFileSync(path, 'utf8')) }))
    .filter(({ file, calls }) => calls.length > 0 && !DECIDES_ITSELF.includes(file));

  it('finds the callers: the restore test, the old disk of a moved app, and the temporary fork of a fork elsewhere', () => {
    expect(calls.map(({ file }) => file).sort((a, b) => a.localeCompare(b))).toEqual([
      'commands/backup-restore-test.ts',
      'commands/repo-delete-aside.ts',
      'services/repo/temporary-forks.ts',
    ]);
  });

  it('and each of them says now', () => {
    const silent = calls.filter((c) => c.calls.some((call) => !call.includes('now: true')));
    expect(silent).toEqual([]);
  });

  it('control: a call without it is found', () => {
    const call = "execute({ functionName: 'repository_delete', params: { repository: guid } })";
    expect(callsIn(call)).toHaveLength(1);
    expect(callsIn(call)[0]).not.toContain('now: true');
  });
});
