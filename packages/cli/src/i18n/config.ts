import { getSharedTranslations, SHARED_NAMESPACE } from '@rediacc/shared/i18n';
import i18n from 'i18next';
import enCli from './locales/en/cli.json' with { type: 'json' };

const ENGLISH = 'en';

// Initialized synchronously at module load, because command descriptions call t() while their modules are imported.
void i18n.init({
  lng: ENGLISH,
  fallbackLng: ENGLISH,
  ns: ['cli', SHARED_NAMESPACE],
  defaultNS: 'cli',
  resources: { en: { cli: enCli, [SHARED_NAMESPACE]: getSharedTranslations(ENGLISH) } },
  interpolation: {
    escapeValue: false, // Not needed for CLI output
  },
  initAsync: false, // Synchronous initialization
});

/** Resolves once t() answers. English is loaded with the module, so there is nothing left to wait for. */
export async function initI18n(_language: 'en' = ENGLISH): Promise<void> {
  await i18n.changeLanguage(ENGLISH);
}

/** The text of a key, always English. Texts a person agrees to are not here: see consent.ts. */
export const t = i18n.t.bind(i18n);
