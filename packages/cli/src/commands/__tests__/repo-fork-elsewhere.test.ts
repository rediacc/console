/** `repo fork --to <machine>`: a fork of an app on another machine, in one command. */

import { describe, expect, it } from 'vitest';
import { COMMAND_METADATA } from '../../config/command-metadata.js';
import en from '../../i18n/locales/en/cli.json' with { type: 'json' };

describe('the texts that lead to a fork on another machine', () => {
  const { fork, push } = en.commands.repo;
  const toolText = (path: string) => COMMAND_METADATA[path].mcp?.descriptionOverride ?? '';

  it.each([
    ['the help of repo fork', fork.description],
    ['the result of repo fork', fork.completed],
    ['the help of repo push', push.description],
    ['the tool repo_fork', toolText('repo fork')],
    ['the tool repo_push', toolText('repo push')],
  ])('%s names the one command and no restore of a fork', (_where, text) => {
    expect(text).toMatch(/fork .*--to <machine>|`to`/);
    expect(text).not.toMatch(/then (boot the artifact|backup_restore|push\b|transfer)/);
  });

  it('says that a restored copy is an app of its own', () => {
    expect(push.description).toContain('app of its own');
    expect(toolText('repo push')).toContain('app of its own');
  });
});
