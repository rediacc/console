/**
 * ESLint i18n Plugin
 *
 * Custom rules for strict i18n validation in locale JSON files and TypeScript source.
 */

import { cliFlagConsistency } from './cli-flag-consistency.js';
import { crossLanguageConsistency } from './cross-language-consistency.js';
import { interpolationConsistency } from './interpolation-consistency.js';
import { interpolationMatch } from './interpolation-match.js';
import { keyNamingConvention } from './key-naming-convention.js';
import { noEmptyTranslations } from './no-empty-translations.js';
import { noPositionalCliSyntax } from './no-positional-cli-syntax.js';
import { noUndefinedCliFlags } from './no-undefined-cli-flags.js';
import { noUntranslatedTutorialTranscriptValues } from './no-untranslated-tutorial-transcript-values.js';
import { noUntranslatedValues } from './no-untranslated-values.js';
import { noUnusedKeys } from './no-unused-keys.js';
import { seoDescriptionLength } from './seo-description-length.js';
import { seoNoDuplicateH1Title } from './seo-no-duplicate-h1-title.js';
import { seoTitleLength } from './seo-title-length.js';
import { sortedKeys } from './sorted-keys.js';
import { translationCoverage } from './translation-coverage.js';
import { translationStaleness } from './translation-staleness.js';

/**
 * Plugin for JSON locale file validation
 */
export const i18nJsonPlugin = {
  rules: {
    'no-empty-translations': noEmptyTranslations,
    'sorted-keys': sortedKeys,
    'key-naming-convention': keyNamingConvention,
    'no-unused-keys': noUnusedKeys,
    'cross-language-consistency': crossLanguageConsistency,
    'translation-coverage': translationCoverage,
    'no-untranslated-values': noUntranslatedValues,
    'no-untranslated-tutorial-transcript-values': noUntranslatedTutorialTranscriptValues,
    'interpolation-consistency': interpolationConsistency,
    'translation-staleness': translationStaleness,
    'seo-title-length': seoTitleLength,
    'seo-description-length': seoDescriptionLength,
    'seo-no-duplicate-h1-title': seoNoDuplicateH1Title,
    'no-positional-cli-syntax': noPositionalCliSyntax,
    'no-undefined-cli-flags': noUndefinedCliFlags,
    'cli-flag-consistency': cliFlagConsistency,
  },
};

/**
 * Plugin for TypeScript source file i18n validation
 */
export const i18nSourcePlugin = {
  rules: {
    'interpolation-match': interpolationMatch,
  },
};

export { cliFlagConsistency } from './cli-flag-consistency.js';
export { crossLanguageConsistency } from './cross-language-consistency.js';
export { interpolationConsistency } from './interpolation-consistency.js';
export { interpolationMatch } from './interpolation-match.js';
export { keyNamingConvention } from './key-naming-convention.js';
// Export individual rules for direct import
export { noEmptyTranslations } from './no-empty-translations.js';
export { noPositionalCliSyntax } from './no-positional-cli-syntax.js';
export { noUndefinedCliFlags } from './no-undefined-cli-flags.js';
export { noUntranslatedTutorialTranscriptValues } from './no-untranslated-tutorial-transcript-values.js';
export { noUntranslatedValues } from './no-untranslated-values.js';
export { noUnusedKeys } from './no-unused-keys.js';
export { seoDescriptionLength } from './seo-description-length.js';
export { seoNoDuplicateH1Title } from './seo-no-duplicate-h1-title.js';
export { seoTitleLength } from './seo-title-length.js';
export { sortedKeys } from './sorted-keys.js';
export { translationCoverage } from './translation-coverage.js';
export { translationStaleness } from './translation-staleness.js';

// Default export for ESLint plugin
export default i18nJsonPlugin;
