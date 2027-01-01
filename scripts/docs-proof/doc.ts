/**
 * A docs page's proof annotations (PLAN-ui-findings-docs-proof.md D2): the `proofs:` list in its front matter and the
 * comment that binds a section to some of them: `<!-- proof: a, b -->` in a `.md` page, `{/* proof: a, b *\/}` in an `.mdx`
 * page. Each page kind has one form, because the other one is no comment there: MDX refuses `<!--`, and Markdown prints
 * the braces. The form of the other kind is a `malformed` problem wherever it stands.
 *
 * The front matter is parsed by the same parser the Astro content loader uses (`loadParser` of
 * scripts/gates/check-docs-frontmatter.ts), so a page this reads is a page the site builds. The body is scanned line by
 * line for ATX headings outside fenced code; a proof comment binds the section whose heading it sits right under (blank
 * lines between are allowed, any other line is not). A proof comment anywhere else is a `stray` problem, never silently
 * ignored: a binding that binds nothing would read as proven prose. A section's text runs from its heading to the next
 * heading of the same or a higher level, so an H2 owns its H3s.
 */
import { parseRef } from './ref.ts';

export type ParseFrontmatter = (code: string) => { frontmatter: Record<string, unknown> };

export interface ProofDecl {
  id: string;
  ref: string;
  hash: string;
}

export interface Section {
  level: number;
  heading: string;
  /** 1-based line of the heading. */
  line: number;
  proofIds: string[];
  /** 1-based line of the binding comment, when there is one. */
  bindLine?: number;
  /** The heading line through the line before the next heading of the same or a higher level. */
  text: string;
}

export type DocProblemKind = 'malformed' | 'stray';

export interface DocProblem {
  kind: DocProblemKind;
  proofId?: string;
  line?: number;
  detail: string;
}

export interface ProofDoc {
  proofs: ProofDecl[];
  sections: Section[];
  problems: DocProblem[];
}

export const PROOF_ID = /^[a-z0-9][a-z0-9-]*$/;
export const PROOF_HASH = /^[0-9a-f]{12}$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;

export type PageKind = 'md' | 'mdx';
export const pageKind = (name: string): PageKind => (name.endsWith('.mdx') ? 'mdx' : 'md');

/** The proof comment of each page kind: the whole line that binds, its start anywhere in a line, and how to write it. */
const COMMENT: Record<PageKind, { bind: RegExp; any: RegExp; form: string }> = {
  md: {
    bind: /^[ \t]*<!--[ \t]*proof:(.*?)-->[ \t]*$/,
    any: /<!--[ \t]*proof:/,
    form: '<!-- proof: <id> -->',
  },
  mdx: {
    bind: /^[ \t]*\{\/\*[ \t]*proof:(.*?)\*\/\}[ \t]*$/,
    any: /\{[ \t]*\/\*[ \t]*proof:/,
    form: '{/* proof: <id> */}',
  },
};

/** The proof comment to write into a page of this name. */
export const proofCommentForm = (name: string): string => COMMENT[pageKind(name)].form;

/** Whether a line is a proof comment of either form and nothing else. */
export const isProofComment = (line: string): boolean =>
  COMMENT.md.bind.test(line) || COMMENT.mdx.bind.test(line);

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

function declarations(fm: Record<string, unknown>, problems: DocProblem[]): ProofDecl[] {
  const raw = fm.proofs;
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    problems.push({ kind: 'malformed', detail: '`proofs` in the front matter is not a list' });
    return [];
  }
  const out: ProofDecl[] = [];
  const seen = new Set<string>();
  raw.forEach((p: unknown, i) => {
    const o = (typeof p === 'object' && p !== null ? p : {}) as Record<string, unknown>;
    const id = typeof o.id === 'string' ? o.id : '';
    const label = id || `#${i + 1}`;
    const bad = (detail: string): void => {
      problems.push({
        kind: 'malformed',
        proofId: id || undefined,
        detail: `proof ${label}: ${detail}`,
      });
    };
    if (!PROOF_ID.test(id)) return bad('`id` is missing or not lower-case words joined by -');
    if (seen.has(id)) return bad('duplicate id; each proof id is declared once');
    seen.add(id);
    if (typeof o.ref !== 'string') return bad('`ref` is missing');
    const ref = parseRef(o.ref);
    if ('error' in ref) return bad(`\`ref\` ${ref.error}`);
    // YAML reads an unquoted all-digit hash (or one like 1e2345678901) as a number and drops leading zeros, so the
    // stamp cannot be recovered from the parsed value: it is refused, never coerced, and the fix is to quote it.
    if (typeof o.hash === 'number')
      return bad(
        `\`hash\` was read as the number ${o.hash}; quote it ('...') so YAML keeps all 12 hex characters`
      );
    if (typeof o.hash !== 'string' || !PROOF_HASH.test(o.hash))
      return bad(`\`hash\` ${JSON.stringify(o.hash)} is not 12 lower-case hex characters`);
    out.push({ id, ref: o.ref, hash: o.hash });
  });
  return out;
}

/** The 0-based index of the first body line (after a `---` front matter block), or 0 when there is none. */
function bodyStart(lines: string[]): number {
  if (lines[0]?.trimEnd() !== '---') return 0;
  for (let k = 1; k < lines.length; k++) if (lines[k]?.trimEnd() === '---') return k + 1;
  return lines.length;
}

export function parseProofDoc(
  source: string,
  parse: ParseFrontmatter,
  kind: PageKind = 'md'
): ProofDoc {
  const own = COMMENT[kind];
  const other = COMMENT[kind === 'md' ? 'mdx' : 'md'];
  const problems: DocProblem[] = [];
  const proofs = declarations(parse(source).frontmatter, problems);
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const sections: (Section & { last: number })[] = [];
  let fence: string | undefined;
  let open: (Section & { last: number }) | undefined; // the section still waiting for its binding comment
  for (let k = bodyStart(lines); k < lines.length; k++) {
    const line = lines[k] as string;
    const f = FENCE.exec(line);
    if (fence) {
      if (
        f &&
        f[1]?.[0] === fence[0] &&
        (f[1]?.length ?? 0) >= fence.length &&
        line.trim() === f[1]
      )
        fence = undefined;
      continue;
    }
    if (f) {
      fence = f[1];
      open = undefined;
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      const level = (h[1] as string).length;
      for (const s of sections) if (s.last < 0 && s.level >= level) s.last = k - 1;
      open = {
        level,
        heading: (h[2] as string).trim(),
        line: k + 1,
        proofIds: [],
        text: '',
        last: -1,
      };
      sections.push(open);
      continue;
    }
    if (line.trim() === '' && open) continue;
    const b = own.bind.exec(line);
    if (b && open) {
      const ids = (b[1] as string)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length === 0)
        problems.push({
          kind: 'malformed',
          line: k + 1,
          detail: `the proof comment under "${open.heading}" names no proof id`,
        });
      open.proofIds = ids;
      open.bindLine = k + 1;
      open = undefined;
      continue;
    }
    if (own.any.test(line))
      problems.push({
        kind: 'stray',
        line: k + 1,
        detail:
          'a proof comment binds only when it sits right under a heading (blank lines allowed); this one binds nothing',
      });
    if (other.any.test(line))
      problems.push({
        kind: 'malformed',
        line: k + 1,
        detail: `${other.form} is no comment in a .${kind} page and binds nothing; write ${own.form}`,
      });
    open = undefined;
  }
  for (const s of sections) if (s.last < 0) s.last = lines.length - 1;
  return {
    proofs,
    problems,
    sections: sections.map(({ last, ...s }) => ({
      ...s,
      text: lines.slice(s.line - 1, last + 1).join('\n'),
    })),
  };
}
