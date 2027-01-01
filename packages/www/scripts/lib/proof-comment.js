/**
 * The comment that binds a section of a help page to the code it describes (scripts/docs-proof/doc.ts): `<!-- proof: a -->`
 * in a `.md` page, `{/* proof: a *\/}` in an `.mdx` page. It is for the check alone. The HTML of a page shows neither form,
 * but whatever serves or indexes the source text has to take it out.
 */
const PROOF_COMMENT_LINE =
  /^[ \t]*(?:<!--[ \t]*proof:.*?-->|\{\/\*[ \t]*proof:.*?\*\/\})[ \t]*(?:\r?\n|$)/gm;

/**
 * @param {string} text
 * @returns {string} The text without its proof comment lines.
 */
export function stripProofComments(text) {
  return text.replaceAll(PROOF_COMMENT_LINE, '');
}
