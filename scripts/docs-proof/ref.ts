/**
 * A proof ref (PLAN-ui-findings-docs-proof.md D2): a repository-relative path, then one of
 *   `#Symbol` or `#A.b.c`     a declaration, or a member path into one (preferred); in a JSON file, the path of a key,
 *   `#region:<name>`          the lines between `docs-proof: <name>` and `docs-proof-end: <name>` markers,
 *   `:<start>-<end>`          an inclusive 1-based line range (the fallback, reported as fragile).
 * `agent:<file>` stands for a file in the folder of the server agent's commands (AGENT_DIR). The front matter of a help
 * page is published text, and the folder's name is an internal one that check:ci-disclosure refuses there.
 * An absolute path or one that climbs out of the tree is refused here; a symlink inside the tree that points outside it
 * is refused by `readerAt` (resolve.ts), which checks each real path against the root's. Together no resolver reads
 * outside the root.
 */
export type ParsedRef =
  | { file: string; kind: 'symbol'; path: string[] }
  | { file: string; kind: 'region'; name: string }
  | { file: string; kind: 'range'; start: number; end: number };

export const REGION_NAME = /^[a-z0-9][a-z0-9-]*$/;
const IDENT = /^[A-Za-z_$#][\w$]*$/;

/** The folder that the prefix `agent:` stands for. */
export const AGENT_DIR = 'private/renet/cmd/renet';
const AGENT_PREFIX = 'agent:';

/** The ref with `agent:` written out as its folder; every other ref as it is. */
export const expandRef = (ref: string): string =>
  ref.startsWith(AGENT_PREFIX) ? `${AGENT_DIR}/${ref.slice(AGENT_PREFIX.length)}` : ref;

function badPath(file: string): string | undefined {
  if (!file) return 'the ref names no file';
  if (file.startsWith('/') || /^[A-Za-z]:/.test(file))
    return `the path ${file} is absolute; refs are repository-relative`;
  if (file.includes('\\')) return `the path ${file} uses a backslash; refs use forward slashes`;
  if (file.split('/').some((p) => p === '..' || p === '.' || p === ''))
    return `the path ${file} is not a plain relative path`;
  return undefined;
}

export function parseRef(raw: string): ParsedRef | { error: string } {
  const ref = expandRef(raw);
  const hash = ref.indexOf('#');
  if (hash >= 0) {
    const file = ref.slice(0, hash);
    const target = ref.slice(hash + 1);
    const bad = badPath(file);
    if (bad) return { error: bad };
    if (target.startsWith('region:')) {
      const name = target.slice('region:'.length);
      if (!REGION_NAME.test(name))
        return { error: `region name ${JSON.stringify(name)} is not lower-case words joined by -` };
      return { file, kind: 'region', name };
    }
    const path = target.split('.');
    if (path.some((s) => !IDENT.test(s)))
      return { error: `symbol ${JSON.stringify(target)} is not a name or a dotted member path` };
    return { file, kind: 'symbol', path };
  }
  const range = /^(.*):(\d+)-(\d+)$/.exec(ref);
  if (range) {
    const [, file = '', a = '', b = ''] = range;
    const bad = badPath(file);
    if (bad) return { error: bad };
    const start = Number(a);
    const end = Number(b);
    if (start < 1 || end < start)
      return { error: `line range ${start}-${end} is empty or inverted` };
    return { file, kind: 'range', start, end };
  }
  return { error: `ref ${JSON.stringify(raw)} names no #symbol, #region:<name> or :<start>-<end>` };
}
