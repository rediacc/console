import { configFileStorage } from '../../adapters/config-file-storage.js';
import { getEffectiveConfigName } from '../config/config-name.js';
import { configService } from '../config/config-resources.js';
import { consentLanguage } from './context-language.js';

/** The global options every child `rdc` starts with: the config of this run, and the language its consent texts are shown in. */
export function childRdcGlobals(): string[] {
  return ['--config', getEffectiveConfigName(), '--lang', consentLanguage()];
}

/** A child `rdc` has ended. It may have written the config, so this process reads it anew from here on. Every place that starts one calls this. */
export function childRdcEnded(): void {
  configFileStorage.clearCache();
  configService.resetResourceView();
}
