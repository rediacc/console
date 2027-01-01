import i18n from 'i18next';
import { sayable } from '../services/core/outside-names.js';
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
    // A connection with limits hears no name from outside of them. For anybody else a value stays as it is.
    escapeValue: true,
    escape: sayable,
  },
  initAsync: false, // Synchronous initialization
});

/** The text of a key, always English. Texts a person agrees to are not here: see consent.ts. */
export const t = i18n.t.bind(i18n);
