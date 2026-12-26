import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockWrite = vi.hoisted(() => vi.fn());

vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../services/core/request-context.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/core/request-context.js')>()),
  writeStdout: mockWrite,
}));

import { renderContent } from '../repo-diff.js';

describe('repo diff --content redaction', () => {
  beforeEach(() => mockWrite.mockClear());

  it('prints one line for a redacted file and never its text', () => {
    renderContent({
      base: 'a',
      target: 'b',
      path: '/app/.env',
      binary: false,
      truncated: false,
      old_size: 10,
      new_size: 12,
      identical: false,
      redacted: true,
      unified: '+DB_PASSWORD=hunter2\n',
    });
    const out = mockWrite.mock.calls.map((c) => String(c[0])).join('');
    expect(out).toBe('Redacted secret file a/app/.env and b/app/.env differ\n');
    expect(out).not.toContain('hunter2');
  });
});
