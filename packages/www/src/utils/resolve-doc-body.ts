import { stripProofComments } from '../../scripts/lib/proof-comment.js';
import { replaceTranslationKeys } from '../plugins/translation-keys.mjs';

/**
 * A docs body as a reader of the raw markdown or text routes should see it. Generated pages such as `cli-application` carry `{{t:...}}` placeholders that the remark plugin resolves for the HTML page only, so the `.md`, `.txt`, llms-full and zip routes resolve them here with the same implementation. The comments that bind a section to code are for a check, not for a reader, and go.
 */
export function resolveDocBody(body: string, lang: string, id: string): string {
  return replaceTranslationKeys(stripProofComments(body), lang, id);
}
