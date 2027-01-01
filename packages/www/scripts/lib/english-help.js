import { localeStage } from '@rediacc/locales';

/** Written by a program from the English command line (`rdc`, its tools for AI agents), so they are as English as it is. */
const FROM_THE_COMMAND_LINE = ['cli-application', 'ai-agents-mcp-tools', 'rdc-cheat-sheet'];
/** What only the operator of an account server reads. */
const FOR_THE_OPERATOR = /^admin-portal(-|$)/;

/**
 * Whether a help page is the English one in a language, on purpose. Under such an address stands the English page with its
 * note, and no check asks for a translation. Any other page that a language with help pages lacks is a gap.
 *
 * @param {string} page The file or the slug: `hub.md`, `hub`.
 * @param {string} language
 * @param {(code: string, surface: string) => string} stage
 * @returns {boolean}
 */
export function helpStaysEnglish(page, language, stage = localeStage) {
  const slug = page.replace(/\.mdx?$/, '');
  if (stage(language, 'docs') !== 'open') return true;
  if (FROM_THE_COMMAND_LINE.includes(slug)) return stage(language, 'cli') !== 'open';
  return FOR_THE_OPERATOR.test(slug) && stage(language, 'operator') !== 'open';
}
