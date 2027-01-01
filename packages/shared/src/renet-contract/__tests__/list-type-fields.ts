/** The generated types of a listing, read as text: the types are gone when a test runs. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const listTypes = readFileSync(
  fileURLToPath(new URL('../data/list-types.generated.ts', import.meta.url)),
  'utf-8'
);

export const interfaceNames: readonly string[] = [
  ...listTypes.matchAll(/^export interface (\w+) \{/gm),
].map(([, name]) => name);

/** Field name -> declared type text, of one generated interface. */
export function interfaceFields(name: string): Map<string, string> {
  const open = new RegExp(`export interface ${name} \\{`).exec(listTypes);
  if (!open) throw new Error(`interface ${name} is not in list-types.generated.ts`);
  const body = listTypes.slice(open.index + open[0].length, listTypes.indexOf('\n}', open.index));
  const fields = new Map<string, string>();
  for (const match of body.matchAll(/^\s+(\w+)\??:\s*([^;]+);/gm)) fields.set(match[1], match[2]);
  return fields;
}
