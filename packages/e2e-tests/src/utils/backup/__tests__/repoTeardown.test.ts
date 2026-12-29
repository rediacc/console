import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CliRunner } from '../../CliRunner';
import type { RenetFunctionsTestRunner } from '../../renet-functions/RenetFunctionsTestRunner';
import { teardownRepos } from '../repoTeardown';

const GUID = '11111111-2222-4333-8444-555555555555';

describe('teardownRepos', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'teardown-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('names the code and the message of a refused delete, however long the output is', async () => {
    const configPath = path.join(dir, 'config.json');
    writeFileSync(
      configPath,
      JSON.stringify({
        resources: { repositories: { app: { tags: { latest: { repositoryGuid: GUID } } } } },
      })
    );
    const answer = {
      success: false,
      data: null,
      errors: [{ code: 'STATE_MISMATCH', message: 'nothing was deleted' }],
      metrics: { notes: 'x'.repeat(2000) },
    };
    const cli = {
      configPath,
      run: () => Promise.resolve({ code: 12, stdout: JSON.stringify(answer), stderr: 'the end\n' }),
    } as unknown as CliRunner;
    const runner = {
      executeViaBridge: () => Promise.resolve({ code: 0, stdout: '', stderr: '' }),
    } as unknown as RenetFunctionsTestRunner;

    const torn = teardownRepos({ cli, workers: [{ label: 'm1', runner }] });
    await expect(torn).rejects.toThrow(
      /repo delete app:latest: STATE_MISMATCH: nothing was deleted\n[\s\S]*the end/
    );
  });
});
