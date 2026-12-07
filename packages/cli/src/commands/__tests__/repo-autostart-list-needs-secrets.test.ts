import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/core/output.js', () => ({
  outputService: {
    print: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    format: vi.fn(),
  },
}));
vi.mock('../../utils/guid-resolver.js', () => ({
  createGuidResolver: () => (name: string) => `name-of-${name}`,
  loadGuidMap: vi.fn(async () => ({})),
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  getOutputFormat: () => 'table',
}));

import { t } from '../../i18n/index.js';
import { outputService } from '../../services/core/output.js';
import { resolveStepHandler } from '../../services/jobs/steps.js';
import '../repo-autostart-list.js';

const payload = JSON.stringify({
  service_installed: true,
  service_enabled: true,
  repositories: [
    { name: 'g1', enabled: true, on_disk: true, state: 'needs-secrets' },
    { name: 'g2', enabled: true, on_disk: true },
  ],
});

async function render(output: string): Promise<void> {
  const handler = await resolveStepHandler('renderAutostartList');
  await handler({
    jobId: 'job-1',
    machine: 'm1',
    params: { machine: 'm1' },
    state: 'succeeded',
    output,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('repo admin autostart list: needs-secrets code', () => {
  it('shows a translated state for a repo left down for a client start, and a hint line', async () => {
    await render(payload);
    const rows = vi.mocked(outputService.print).mock.calls[0][0] as Record<string, string>[];
    expect(rows[0].state).toBe(t('commands.repo.admin.autostart.list.stateNeedsSecrets'));
    expect(rows[0].state).not.toContain('commands.repo');
    expect(rows[1].state).toBe('-');
    const infos = vi.mocked(outputService.info).mock.calls.map((c) => String(c[0]));
    expect(infos).toContain(t('commands.repo.admin.autostart.list.needsSecretsHint'));
  });

  it('prints no hint when no repo needs secrets', async () => {
    await render(
      JSON.stringify({
        service_installed: true,
        service_enabled: true,
        repositories: [{ name: 'g2', enabled: true, on_disk: true }],
      })
    );
    const infos = vi.mocked(outputService.info).mock.calls.map((c) => String(c[0]));
    expect(infos).not.toContain(t('commands.repo.admin.autostart.list.needsSecretsHint'));
  });
});
