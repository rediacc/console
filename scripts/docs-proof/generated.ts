/**
 * The generated-content judge of the docs proof gate (PLAN-ui-findings-docs-proof.md D4, box B5).
 *
 * Pure: takes the CLI contract's commands and groups, the contract's English catalog and the anchors cli-application.md
 * carries, and returns one failing finding per fact that no longer holds:
 *   - every contract command has a `summaryKey` the catalog answers with text;
 *   - every top-level group has a `groupDescriptionKey` and a `groupDescriptionShortKey`, each answered with text;
 *   - every top-level group has its `cli-local-group-<g>` anchor and every command its `cli-local-<path>` anchor (the
 *     ids packages/www/scripts/lib/cli-reference-catalog.js builds).
 * A command whose anchor is known missing is exempted BY NAME through `pending`, each entry a BLOCKER that fails once
 * the anchor exists or the command is gone, so the exemptions only shrink.
 */
import type { GateFinding } from './judge.ts';

export interface ContractCommand {
  path: string[];
  pathKey: string;
  summaryKey?: string;
}

export interface ContractGroup {
  name: string;
  groupDescriptionKey?: string;
  groupDescriptionShortKey?: string;
}

export interface GeneratedInput {
  commands: readonly ContractCommand[];
  groups: readonly ContractGroup[];
  catalog: Readonly<Record<string, unknown>>;
  anchors: ReadonlySet<string>;
  /** Command pathKey -> BLOCKER reason, for commands the page is known not to anchor yet. */
  pending?: Readonly<Record<string, string>>;
}

const DOC = 'cli-application.md';
const text = (catalog: GeneratedInput['catalog'], key: string | undefined): boolean =>
  typeof key === 'string' &&
  typeof catalog[key] === 'string' &&
  (catalog[key] as string).trim() !== '';

export const commandAnchor = (path: readonly string[]): string => `cli-local-${path.join('-')}`;
export const groupAnchor = (name: string): string => `cli-local-group-${name}`;

export function judgeGenerated(input: GeneratedInput): GateFinding[] {
  const out: GateFinding[] = [];
  const fail = (section: string, detail: string, fix: string): void => {
    out.push({ doc: DOC, kind: 'generated', fail: true, section, detail, fix });
  };
  const pending = input.pending ?? {};
  const stale = new Set(Object.keys(pending));
  for (const g of input.groups) {
    if (!text(input.catalog, g.groupDescriptionKey))
      fail(
        g.name,
        `the top-level group "${g.name}" has no groupDescription text in the contract catalog (key ${g.groupDescriptionKey ?? 'missing'})`,
        `write commands.${g.name}.description in packages/cli/src/i18n/locales/en/cli.json and run npm run generate:cli-contract -w @rediacc/cli`
      );
    if (!text(input.catalog, g.groupDescriptionShortKey))
      fail(
        g.name,
        `the top-level group "${g.name}" has no groupDescriptionShort text in the contract catalog (key ${g.groupDescriptionShortKey ?? 'missing'})`,
        `write commands.${g.name}.descriptionShort in packages/cli/src/i18n/locales/en/cli.json and run npm run generate:cli-contract -w @rediacc/cli`
      );
    if (!input.anchors.has(groupAnchor(g.name)))
      fail(
        g.name,
        `cli-application.md has no anchor ${groupAnchor(g.name)} for the top-level group "${g.name}"`,
        'npm run generate:cli-docs -w @rediacc/www'
      );
  }
  for (const c of input.commands) {
    if (!text(input.catalog, c.summaryKey))
      fail(
        c.pathKey,
        `the command "${c.pathKey}" has no summary text in the contract catalog (key ${c.summaryKey ?? 'missing'})`,
        'write its descriptionShort in packages/cli/src/i18n/locales/en/cli.json and run npm run generate:cli-contract -w @rediacc/cli'
      );
    const anchor = commandAnchor(c.path);
    if (input.anchors.has(anchor)) continue;
    if (pending[c.pathKey]) {
      stale.delete(c.pathKey);
      continue;
    }
    fail(
      c.pathKey,
      `cli-application.md has no anchor ${anchor} for the command "${c.pathKey}"`,
      'npm run generate:cli-docs -w @rediacc/www'
    );
  }
  for (const key of stale)
    fail(
      key,
      `CLI_ANCHOR_PENDING still exempts "${key}", which now has its anchor (or is no longer a contract command)`,
      'delete its CLI_ANCHOR_PENDING entry in scripts/gates/check-docs-proofs.ts'
    );
  return out;
}
