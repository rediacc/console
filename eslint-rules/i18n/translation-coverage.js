/**
 * ESLint rule to enforce minimum translation coverage across languages.
 * Reports if any language falls below the specified coverage threshold.
 */

import fs from 'node:fs';
import path from 'node:path';
import { isPluralGroup } from './shared/plural-group.js';
import { resolveRequiredDirOption } from './shared/require-path-option.js';

// Cache for locale coverage data
const coverageCache = new Map();

/**
 * Get all supported language directories
 */
const getLanguageDirectories = (localesDir) => {
  try {
    const entries = fs.readdirSync(localesDir, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
};

/** A flat plural form other than `_other`. */
const FLAT_FORM = /^(.+)_(?:zero|one|two|few|many)$/;
/**
 * The flat forms of one plural (`days_one`, `days_other`) count once as well, by the form every language has. Which forms a
 * language needs is the matter of i18n/cross-language-consistency.
 */
const isFurtherForm = (obj, key) => {
  const stem = FLAT_FORM.exec(key)?.[1];
  return stem !== undefined && Object.hasOwn(obj, `${stem}_other`);
};

/**
 * Flatten a JSON object to count all leaf keys
 */
const countKeys = (obj) =>
  Object.entries(obj)
    .filter(([key]) => !isFurtherForm(obj, key))
    .reduce((count, [, value]) => {
      // A plural group counts once as a whole (isPluralGroup decides what is a group): locales hold different CLDR category sets by design.
      const isBranch = value !== null && typeof value === 'object' && !Array.isArray(value);
      return count + (isBranch && !isPluralGroup(value) ? countKeys(value) : 1);
    }, 0);

/**
 * Load and count keys from a locale file
 */
const getKeyCount = (filePath) => {
  const cacheKey = `count:${filePath}`;
  if (coverageCache.has(cacheKey)) {
    return coverageCache.get(cacheKey);
  }

  try {
    const content = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    const count = countKeys(content);
    coverageCache.set(cacheKey, count);
    return count;
  } catch {
    return 0;
  }
};

/**
 * Calculate coverage for all languages
 */
const calculateCoverage = (localesDir, namespace, sourceLanguage) => {
  const languages = getLanguageDirectories(localesDir);
  const coverage = {};

  // Get source language count
  const sourcePath = path.join(localesDir, sourceLanguage, `${namespace}.json`);
  const sourceCount = getKeyCount(sourcePath);

  if (sourceCount === 0) {
    return { sourceCount: 0, languages: {} };
  }

  for (const lang of languages) {
    if (lang === sourceLanguage) continue;

    const langPath = path.join(localesDir, lang, `${namespace}.json`);
    if (!fs.existsSync(langPath)) {
      coverage[lang] = { count: 0, total: sourceCount, percentage: 0 };
      continue;
    }

    const langCount = getKeyCount(langPath);
    // Coverage is capped at 100% (extra keys don't increase coverage)
    const percentage = Math.min(100, Math.round((langCount / sourceCount) * 100));

    coverage[lang] = {
      count: langCount,
      total: sourceCount,
      percentage,
    };
  }

  return { sourceCount, languages: coverage };
};

// Rule-option default: percentage of source-language keys a locale must carry before the rule reports it as under-translated.
const DEFAULT_MINIMUM_COVERAGE = 80;

/** Report one language that is missing its file or falls below the minimum coverage. */
function reportLanguage(context, node, lang, data, namespace, minimumCoverage) {
  if (data.count === 0 && data.total > 0) {
    // Missing translation file
    context.report({
      node,
      messageId: 'missingFile',
      data: {
        language: lang,
        namespace,
      },
    });
  } else if (data.percentage < minimumCoverage) {
    // Low coverage
    context.report({
      node,
      messageId: 'lowCoverage',
      data: {
        language: lang,
        percentage: data.percentage,
        count: data.count,
        total: data.total,
        minimum: minimumCoverage,
      },
    });
  }
}

/** @type {import('eslint').Rule.RuleModule} */
export const translationCoverage = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Enforce minimum translation coverage across all languages',
      recommended: true,
    },
    schema: [
      {
        type: 'object',
        properties: {
          localesDir: {
            type: 'string',
            description: 'Path to the locales directory',
          },
          sourceLanguage: {
            type: 'string',
            default: 'en',
            description: 'Source language (100% coverage baseline)',
          },
          minimumCoverage: {
            type: 'number',
            default: 80,
            minimum: 0,
            maximum: 100,
            description: 'Minimum required coverage percentage',
          },
          englishForNow: {
            type: 'object',
            description: 'Language to the namespaces that it leaves to English on purpose',
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      lowCoverage:
        '{{language}} translation coverage is {{percentage}}% ({{count}}/{{total}} keys). Minimum required: {{minimum}}%. See docs/i18n/CONVENTIONS.md.',
      missingFile:
        '{{language}} is missing translation file for namespace "{{namespace}}". See docs/i18n/CONVENTIONS.md.',
    },
  },

  create(context) {
    const options = context.options[0] || {};
    const sourceLanguage = options.sourceLanguage || 'en';
    const minimumCoverage = options.minimumCoverage ?? DEFAULT_MINIMUM_COVERAGE;

    // Resolve paths
    const absoluteLocalesDir = resolveRequiredDirOption(
      'i18n/translation-coverage',
      'localesDir',
      options.localesDir
    );

    // Get current file info
    const filename = context.filename;
    const namespace = path.basename(filename, '.json');
    const currentLang = path.basename(path.dirname(filename));

    // Only run on source language files (English)
    if (currentLang !== sourceLanguage) {
      return {};
    }

    return {
      Document(node) {
        if (node.body?.type !== 'Object') return;

        const { sourceCount, languages } = calculateCoverage(
          absoluteLocalesDir,
          namespace,
          sourceLanguage
        );

        if (sourceCount === 0) {
          return; // Empty source file
        }

        for (const [lang, data] of Object.entries(languages)) {
          if (options.englishForNow?.[lang]?.includes(namespace)) continue;
          reportLanguage(context, node, lang, data, namespace, minimumCoverage);
        }
      },
    };
  },
};

export default translationCoverage;
