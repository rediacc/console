import i18n from 'i18next';
import enCli from './locales/en/cli.json' with { type: 'json' };

const ENGLISH = 'en';

// Initialized synchronously at module load, because command descriptions call t() while their modules are imported.
void i18n.init({
  lng: ENGLISH,
  fallbackLng: ENGLISH,
  ns: ['cli'],
  defaultNS: 'cli',
  resources: { en: { cli: enCli } },
  interpolation: {
    escapeValue: false, // Not needed for CLI output
  },
  initAsync: false, // Synchronous initialization
});

/** The text of a key, always English. Texts a person agrees to are not here: see consent.ts. */
export const t = i18n.t.bind(i18n);
