import { getEffectiveConfigName } from '../config/config-name.js';
import { consentLanguage } from './context-language.js';

/** The global options every child `rdc` starts with: the config of this run, and the language its consent texts are shown in. */
export function childRdcGlobals(): string[] {
  return ['--config', getEffectiveConfigName(), '--lang', consentLanguage()];
}
