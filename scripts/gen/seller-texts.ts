#!/usr/bin/env tsx
/**
 * seller-texts -- the two hand tools for the legal texts by the country of the company record
 * (packages/www/src/lib/seller-texts.ts). Neither runs in a build. Both read a source
 * folder: in it, a folder named by the country code holds the documents, the short sentences and
 * `check.json`.
 *
 *   preview --from <dir> --entity <file.json> --out <dir>
 *       every document as canonical English text for the company in <file.json>, the same render
 *       gen-legal archives. The output directory must lie outside the repository.
 *   apply --from <dir> [--write]
 *       puts the texts of the country the company record names in force: the documents into
 *       packages/www/src/i18n/seller-texts/<country>/, the short sentences of strings.<lang>.json
 *       into the catalogs and docs. Refused while the catalog texts apply, when the record lacks a
 *       fact or a document its effective date. A sentence whose live text is not the one the new
 *       text was written against is refused by name. Without --write it only lists.
 *
 * Usage: npx tsx scripts/gen/seller-texts.ts preview|apply ...
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import {
  hasEffectiveDate,
  readSellerText,
  SELLER_TEXT_DOCUMENTS,
  sellerTextCountry,
  sellerTextFile,
} from '../../packages/www/src/lib/seller-texts.ts';
import { ENTITY_TOKEN_FIELDS } from '../../packages/www/src/plugins/entity-token-values.mjs';
import { planPriceTokens } from '../../packages/www/src/utils/legal-tokens.ts';
import { sellerTokens } from '../../packages/www/src/utils/seller-tokens.ts';
import {
  recordProblems,
  type SellerRecord,
  type SellerRules,
  type StringEntry,
  type StringPair,
  sellerTextSource,
} from '../lib/seller-texts-check.ts';
import {
  countryName,
  documentPageUrl,
  ENTITY_REL,
  LOCALES,
  readSiteOrigin,
  renderDocument,
  SELLER_TEXTS_REL,
  tokensIn,
} from './gen-legal.ts';

/** The folder of the record's country in FROM; refused when the record cannot carry its texts. */
function countryFolder(from: string, record: SellerRecord): { country: string; dir: string } {
  const country = sellerTextCountry(String(record.countryCode));
  if (!country) {
    throw new Error(
      `the company record names ${String(record.countryCode)}; the catalog texts apply and stay as they are`
    );
  }
  const dir = path.join(from, country);
  if (!fs.existsSync(dir)) throw new Error(`no legal texts for a seller in ${country}`);
  const rules = JSON.parse(fs.readFileSync(path.join(dir, 'check.json'), 'utf8')) as SellerRules;
  const problems = recordProblems(record, rules);
  if (problems.length > 0) {
    throw new Error(`the company record is not complete: ${problems.join('; ')}`);
  }
  return { country, dir };
}

export function preview(root: string, from: string, record: SellerRecord, out: string): string[] {
  const { country } = countryFolder(from, record);
  const inside = path.relative(root, path.resolve(out));
  if (!inside.startsWith('..') && !path.isAbsolute(inside)) {
    throw new Error('--out must lie outside the repository');
  }
  // tree-write: mode preview the output directory lies outside the repository, checked above
  fs.mkdirSync(out, { recursive: true });
  const written: string[] = [];
  for (const doc of SELLER_TEXT_DOCUMENTS) {
    if (doc === 'legalInformation') continue; // a page of labels, not a text with an archive
    const text = readSellerText(sellerTextFile(from, country, doc, 'en'));
    const page = doc.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const file = path.join(out, `${page}.txt`);
    // tree-write: mode preview the output directory lies outside the repository, checked above
    fs.writeFileSync(
      file,
      renderDocument(
        { pages: { [doc]: text } },
        doc,
        record as Record<string, string>,
        documentPageUrl(readSiteOrigin(root), page),
        planPriceTokens()
      )
    );
    written.push(file);
  }
  return written;
}

/** The parsed JSON with the string at a dotted path replaced; a missing path is refused. */
function setAt(tree: unknown, key: string, value: string): string {
  const parts = key.split('.');
  const last = parts.pop() as string;
  const parent = parts.reduce<unknown>(
    (cur, p) => (cur as Record<string, unknown> | undefined)?.[p],
    tree
  ) as Record<string, unknown> | undefined;
  if (typeof parent?.[last] !== 'string') throw new Error(`no string at ${key}`);
  const before = parent[last];
  parent[last] = value;
  return before;
}

export interface ApplyResult {
  files: Map<string, string>;
  /** Sentences a person or a program change must bring in. */
  left: string[];
  problems: string[];
}

export function apply(
  root: string,
  from: string,
  record: SellerRecord = JSON.parse(
    fs.readFileSync(path.join(root, ENTITY_REL), 'utf8')
  ) as SellerRecord,
  locales: readonly string[] = LOCALES
): ApplyResult {
  const { country, dir } = countryFolder(from, record);
  const read = <T>(name: string) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as T;
  const index = read<Record<string, StringEntry>>('strings.index.json');
  const files = new Map<string, string>();
  const left: string[] = [];
  const problems: string[] = [];
  for (const [id, entry] of Object.entries(index)) {
    if (id.startsWith('$')) continue;
    if (entry.apply !== 'file') left.push(`${id} (${entry.apply}): ${entry.file}`);
  }
  for (const lang of locales) {
    for (const doc of SELLER_TEXT_DOCUMENTS) {
      const file = sellerTextFile(from, country, doc, lang);
      if (!fs.existsSync(file)) {
        problems.push(`${doc}.${lang}.json is missing`);
        continue;
      }
      const text = readSellerText(file);
      if (!hasEffectiveDate(text)) problems.push(`${doc}.${lang}.json has no effective date`);
      files.set(`${SELLER_TEXTS_REL}/${country}/${doc}.${lang}.json`, sellerTextSource(text));
    }
    if (!fs.existsSync(path.join(dir, `strings.${lang}.json`))) {
      problems.push(`strings.${lang}.json is missing`);
      continue;
    }
    const facts: Record<string, string> = {
      ...sellerTokens(record, lang),
      country: countryName(country, lang),
    };
    const pairs = read<Record<string, StringPair>>(`strings.${lang}.json`);
    for (const [id, entry] of Object.entries(index)) {
      if (id.startsWith('$') || entry.apply !== 'file') continue;
      const pair = pairs[id];
      const rel = entry.file.replace('{lang}', lang);
      if (!pair) {
        problems.push(`${lang} ${id}: no text`);
        continue;
      }
      const text = files.get(rel) ?? fs.readFileSync(path.join(root, rel), 'utf8');
      try {
        if (entry.key) {
          const tree = JSON.parse(text) as unknown;
          const before = setAt(tree, entry.key, pair.new);
          if (before !== pair.today && before !== pair.new) {
            problems.push(`${rel} ${entry.key}: the live text is not the one ${id} replaces`);
            continue;
          }
          files.set(rel, `${JSON.stringify(tree, null, 2)}\n`);
        } else {
          // A docs page has no key, and its plugin knows only ENTITY_TOKEN_FIELDS: every other token becomes words here.
          const next = pair.new.replace(/\{\{(\w+)\}\}/g, (m, name: string) =>
            ENTITY_TOKEN_FIELDS.includes(name) ? m : (facts[name] ?? m)
          );
          const unknown = tokensIn(next).filter((name) => !ENTITY_TOKEN_FIELDS.includes(name));
          if (unknown.length > 0)
            problems.push(
              `${rel} ${id}: the company record gives no value for ${unknown.join(', ')}`
            );
          if (text.includes(next)) continue;
          if (pair.today === null || text.split(pair.today).length !== 2) {
            problems.push(`${rel}: the line ${id} replaces is not there exactly once`);
            continue;
          }
          files.set(
            rel,
            text.replace(pair.today, () => next)
          );
        }
      } catch (err) {
        problems.push(`${rel} ${id}: ${(err as Error).message}`);
      }
    }
  }
  return { files, left, problems };
}

function main(argv: string[]): number {
  const root = path.resolve(import.meta.dirname, '..', '..');
  const value = (flag: string) => {
    const at = argv.indexOf(flag);
    return at > 0 ? argv[at + 1] : undefined;
  };
  const from = value('--from');
  try {
    if (argv[0] === 'preview') {
      const entity = value('--entity');
      const out = value('--out');
      if (!from || !entity || !out) {
        throw new Error('preview needs --from <dir>, --entity <file.json> and --out <dir>');
      }
      const record = JSON.parse(fs.readFileSync(entity, 'utf8')) as SellerRecord;
      for (const file of preview(root, from, record, out)) console.log(`wrote ${file}`);
      return 0;
    }
    if (argv[0] === 'apply') {
      if (!from) throw new Error('apply needs --from <dir>, the source folder of the texts');
      const { files, left, problems } = apply(root, from);
      for (const line of problems) console.error(`refused: ${line}`);
      if (problems.length > 0) return 1;
      for (const [rel, text] of files) {
        if (argv.includes('--write')) {
          // tree-write: mode --write the seller texts, and the catalogs and docs strings.index.json names
          fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
          // tree-write: mode --write the seller texts, and the catalogs and docs strings.index.json names
          fs.writeFileSync(path.join(root, rel), text);
        }
        console.log(`${argv.includes('--write') ? 'wrote' : 'would write'} ${rel}`);
      }
      for (const line of left) console.log(`by hand: ${line}`);
      console.log(
        'then: npx biome format --write <the catalogs above>, npx tsx scripts/gen/gen-legal.ts --write, npm run i18n:generate-client -w @rediacc/www, npm run i18n:generate-hashes'
      );
      return 0;
    }
  } catch (err) {
    console.error(`seller-texts: ${(err as Error).message}`);
    return 1;
  }
  console.error(
    'usage: seller-texts.ts preview --from <dir> --entity <file.json> --out <dir> | apply --from <dir> [--write]'
  );
  return 2;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
