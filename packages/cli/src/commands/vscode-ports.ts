import { t } from '../i18n/index.js';
import { openRepoKey } from '../services/repo/repo-key-deployment.js';
import { stateMismatch } from '../utils/cli-exit-error.js';

/** The ports of the machine that the server of VS Code may use for this app. An app without a key of its own has no such limit. */
export async function editorPorts(
  repositoryName: string,
  machineName: string
): Promise<string | undefined> {
  const opened = await openRepoKey(repositoryName, machineName);
  if (!opened || opened.ports) return opened?.ports;
  throw stateMismatch(t('commands.vscode.connect.noPorts', { repository: repositoryName }), {
    next: {
      summary: t('commands.vscode.connect.noPortsNext'),
      options: [
        {
          description: t('commands.vscode.connect.openInBrowser'),
          run: `rdc vscode connect ${repositoryName} --browser`,
        },
      ],
    },
  });
}
