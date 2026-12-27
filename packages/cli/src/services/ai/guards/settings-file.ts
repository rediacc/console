/**
 * The text of a settings file is for the person and not for an assistant (the `settings-file` slot): in the chat of the
 * portal and over a connected AI program alike. Asked before policy, so no card offers what is not handed out.
 */

import { cliLineOf } from '@rediacc/shared/ai/suggestion';
import { SETTINGS_FILE, settingsFileOf, settingsFileReason } from '../../redact/settings-files.js';
import type { GuardModule } from './pipeline.js';

export const settingsFileGuard: GuardModule = {
  slot: 'settings-file',
  check({ entry, command }) {
    const file = settingsFileOf(entry.pathKey, { ...command.positionals, ...command.params });
    if (file === undefined) return null;
    return {
      verdict: 'refused',
      code: SETTINGS_FILE,
      reason: settingsFileReason(file, cliLineOf(command)),
    };
  },
};
