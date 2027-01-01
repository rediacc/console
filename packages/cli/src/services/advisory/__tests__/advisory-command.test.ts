import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runAdvisoryCheckCommand, runAdvisoryImport } from '../../../commands/advisory.js';
import { loadAdvisories } from '../source.js';
import { fakeRuntime, OPENSSH_ADVISORY, testSigner } from './fixture.js';

// The documented exit-1 wiring of `rdc advisory` (review b2803e51.2): a repository that could not
// be read, or an import that refused its file, ends the run with status 1.
describe('rdc advisory exit status', () => {
  const before = process.exitCode;
  afterEach(() => {
    process.exitCode = before;
  });

  it('check exits 1 when a repository could not be read, 0 when all were', async () => {
    const signer = await testSigner();
    const signed = await signer.sign(OPENSSH_ADVISORY);
    const runtime = fakeRuntime([]);
    const deps = (failing: string[]) => ({
      load: () =>
        loadAdvisories({
          fetchFeedPage: () => Promise.resolve({ advisories: [signed], nextCursor: null }),
          storePath: () => '/nonexistent/advisories.json',
          keys: signer.keys,
        }),
      repoRefs: () => Promise.resolve(['a', 'b']),
      runtimeFor: (ref: string) =>
        failing.includes(ref)
          ? Promise.reject(new Error('machine unreachable'))
          : Promise.resolve({ repo: ref, runtime }),
    });
    process.exitCode = 0;
    await runAdvisoryCheckCommand(OPENSSH_ADVISORY.id, [], deps([]));
    expect(process.exitCode).toBe(0);
    await runAdvisoryCheckCommand(OPENSSH_ADVISORY.id, [], deps(['b']));
    expect(process.exitCode).toBe(1);
  });

  it('import exits 1 when an entry is refused or the file holds nothing, 0 when it imports', async () => {
    const signer = await testSigner();
    const dir = mkdtempSync(join(tmpdir(), 'rdc-advisory-cmd-'));
    const store = join(dir, 'store.json');
    const write = (name: string, value: unknown): string => {
      const path = join(dir, name);
      writeFileSync(path, JSON.stringify(value));
      return path;
    };
    const deps = { storePath: () => store, keys: signer.keys };
    process.exitCode = 0;
    await runAdvisoryImport(
      write('good.json', { advisories: [await signer.sign(OPENSSH_ADVISORY)] }),
      deps
    );
    expect(process.exitCode).toBe(0);
    const stranger = await testSigner('other');
    await runAdvisoryImport(
      write('bad.json', { advisories: [await stranger.sign(OPENSSH_ADVISORY)] }),
      deps
    );
    expect(process.exitCode).toBe(1);
    process.exitCode = 0;
    await runAdvisoryImport(write('empty.json', { advisories: [] }), deps);
    expect(process.exitCode).toBe(1);
  });
});
