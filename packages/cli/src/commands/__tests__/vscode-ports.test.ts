/** The key of an app opens only the ports that renet has given the app, so VS Code gets those or does not start. */

import { expect, it, vi } from 'vitest';

const openRepoKey = vi.hoisted(() => vi.fn());
vi.mock('../../services/repo/repo-key-deployment.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/repo/repo-key-deployment.js')>()),
  openRepoKey,
}));

const { editorPorts } = await import('../vscode-ports.js');

it('VS Code gets the ports of the app, and says why it has none', async () => {
  openRepoKey.mockResolvedValueOnce({ forwards: true, ports: '61000-61009' });
  await expect(editorPorts('shop', 'm1')).resolves.toBe('61000-61009');
  openRepoKey.mockResolvedValueOnce(undefined);
  await expect(editorPorts('shop', 'm1')).resolves.toBeUndefined();
  openRepoKey.mockResolvedValueOnce({ forwards: true });
  await expect(editorPorts('shop', 'm1')).rejects.toThrow(/no ports of its own for VS Code/);
});
