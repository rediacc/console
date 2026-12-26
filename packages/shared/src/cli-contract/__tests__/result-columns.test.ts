/**
 * The merged column sets of table-shaped results are contract data. Every key must
 * name a real command, and every column must read a field the row type declares.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  assertResultColumnKeys,
  commandPathOf,
  fieldAt,
  RESULT_COLUMNS,
  type ResultColumn,
  type ResultColumnSet,
  resultColumnSet,
  sizeBytes,
} from '../result-columns.js';

interface ContractFile {
  commands: { pathKey: string; options: { long: string }[] }[];
}

function readText(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf-8');
}

const contract = JSON.parse(readText('../data/contract.json')) as ContractFile;
const pathKeys = new Set(contract.commands.map((command) => command.pathKey));
const listTypes = readText('../../renet-contract/data/list-types.generated.ts');

/** Field name -> declared type text, of one generated interface. */
function interfaceFields(name: string): Map<string, string> {
  const open = new RegExp(`export interface ${name} \\{`).exec(listTypes);
  if (!open) throw new Error(`interface ${name} is not in list-types.generated.ts`);
  const body = listTypes.slice(open.index + open[0].length, listTypes.indexOf('\n}', open.index));
  const fields = new Map<string, string>();
  for (const match of body.matchAll(/^\s+(\w+)\??:\s*([^;]+);/gm)) fields.set(match[1], match[2]);
  return fields;
}

/** Whether a dotted path resolves through the declared interfaces. */
function declares(typeName: string, path: string): boolean {
  const [head, ...rest] = path.split('.');
  const type = interfaceFields(typeName).get(head);
  if (type === undefined) return false;
  return rest.length === 0 ? true : declares(type.trim(), rest.join('.'));
}

function fieldPaths(column: ResultColumn): string[] {
  return Object.entries(column)
    .filter(([key]) => key !== 'id' && key !== 'kind')
    .map(([, value]) => value as string);
}

describe('result-columns.json', () => {
  it('has at least the machine status --repositories set', () => {
    expect(Object.keys(RESULT_COLUMNS)).toContain('machine status --repositories');
  });

  it('every key names a real command path of contract.json, and its flag is one of the command', () => {
    expect(() => assertResultColumnKeys(RESULT_COLUMNS, pathKeys)).not.toThrow();
    for (const key of Object.keys(RESULT_COLUMNS)) {
      const command = contract.commands.find((c) => c.pathKey === commandPathOf(key));
      const longs = new Set((command?.options ?? []).map((option) => option.long));
      for (const flag of key.split(' ').filter((word) => word.startsWith('--'))) {
        expect(longs.has(flag.slice(2)), `${key}: ${flag}`).toBe(true);
      }
    }
  });

  it('a key naming no command throws', () => {
    const bogus: Record<string, ResultColumnSet> = {
      'machine nonesuch --repositories': RESULT_COLUMNS['machine status --repositories'],
    };
    expect(() => assertResultColumnKeys(bogus, pathKeys)).toThrow(/names no command/);
  });

  it('every column reads a field the row type declares', () => {
    for (const [key, set] of Object.entries(RESULT_COLUMNS)) {
      expect(declares(set.rowType, set.rowId), `${key} rowId`).toBe(true);
      for (const column of set.columns) {
        for (const path of fieldPaths(column)) {
          expect(declares(set.rowType, path), `${key} ${column.id}: ${path}`).toBe(true);
        }
      }
    }
  });

  it('declares a row bound that a 256 KiB result can hold', () => {
    for (const set of Object.values(RESULT_COLUMNS)) {
      expect(Number.isInteger(set.maxRows)).toBe(true);
      expect(set.maxRows).toBeGreaterThan(0);
      expect(set.maxRows).toBeLessThanOrEqual(256 * 1024);
    }
  });

  it('the first set is Repo, State, Used', () => {
    const set = resultColumnSet('machine status', 'repositories');
    expect(set?.columns.map((column) => column.id)).toEqual(['repo', 'state', 'used']);
    expect(resultColumnSet('machine status', 'nothing')).toBeUndefined();
  });
});

describe('reading a row', () => {
  it('fieldAt follows a dotted path and stops at a missing step', () => {
    expect(fieldAt({ disk_space: { used: '5.9G' } }, 'disk_space.used')).toBe('5.9G');
    expect(fieldAt({}, 'disk_space.used')).toBeUndefined();
  });

  it('sizeBytes reads numbers and df-style text in binary units', () => {
    expect(sizeBytes(1024)).toBe(1024);
    expect(sizeBytes('5.9G')).toBe(Math.round(5.9 * 1024 ** 3));
    expect(sizeBytes('12 GiB')).toBe(12 * 1024 ** 3);
    expect(sizeBytes('0')).toBe(0);
    expect(sizeBytes('n/a')).toBeNull();
    expect(sizeBytes(undefined)).toBeNull();
  });
});
