#!/usr/bin/env node
/**
 * Per-command page generator (PLAN-sma-command-knowledge Design 9).
 *
 * One page per CLI leaf command, in the shape of generate-cli-docs.js: every human string is a
 * `{{t:cli.*}}` key that remark-resolve-translations resolves at build time, so the 13 locale pages are
 * mechanical. Structure comes from the CLI contract (leaves, options, positionals, rules, examples) and
 * the card text from the card build's output (packages/ai-knowledge/generated/command-cards.generated.json).
 *
 * The generator writes no file under src/content. It exports the page data for one static route
 * (PLAN-sma-content-translation CT9). Run as a script it prints a summary and the `docs.commandPage.*`
 * keys the translation wave still owes; `--out <dir>` also writes the markdown to a directory outside
 * src/content, which the tests use.
 *
 *   node packages/www/scripts/generate-cli-command-pages.js [--out <dir>]
 *
 * Card prose (questions, not-for) appears on the English page only; locale pages render translated
 * human strings (description, usage, options, rules, examples, related summaries) and nothing else.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';

/**
 * The monorepo root: the nearest ancestor whose package.json declares `workspaces`. Found by walking up
 * from this module and then from the working directory, because once Astro bundles the module
 * `import.meta.url` points into `dist/.prerender/chunks` and a fixed `../../..` lands in the wrong place.
 */
function findRepoRoot() {
  for (const start of [path.dirname(fileURLToPath(import.meta.url)), process.cwd()]) {
    for (let dir = start; ; dir = path.dirname(dir)) {
      try {
        if (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).workspaces) return dir;
      } catch {
        // no readable package.json here; keep walking
      }
      if (path.dirname(dir) === dir) break;
    }
  }
  throw new Error('repo root not found: no ancestor package.json declares workspaces');
}

const REPO_ROOT = findRepoRoot();

export const DEFAULT_CONTRACT = path.join(
  REPO_ROOT,
  'packages/shared/src/cli-contract/data/contract.json'
);
export const DEFAULT_CARDS = path.join(
  REPO_ROOT,
  'packages/ai-knowledge/generated/command-cards.generated.json'
);

export function cliJsonPath(lang) {
  return path.join(REPO_ROOT, `packages/cli/src/i18n/locales/${lang}/cli.json`);
}

/** Keys this generator adds under `docs.commandPage.*`; the ones English lacks are the translation wave's input. */
export const COMMAND_PAGE_KEYS = [
  'docs.commandPage.usage',
  'docs.commandPage.rules',
  'docs.commandPage.examples',
  'docs.commandPage.related',
  'docs.commandPage.mcpTool',
];

const RULE_TEMPLATE = {
  requires: 'requires',
  excludes: 'excludes',
  shape: 'place',
};

function getNested(obj, dotPath) {
  let current = obj;
  for (const part of dotPath.split('.')) {
    if (current === null || current === undefined || typeof current !== 'object') return undefined;
    current = current[part];
  }
  return current;
}

function yamlQuote(value) {
  return `"${String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

function cell(value) {
  return String(value).replaceAll('|', '\\|');
}

/** The CLI's own spelling of a rule name: an option is `--name`, a positional is `<name>`. */
function displayName(leaf, name) {
  return (leaf.options ?? []).some((o) => o.long === name) ? `--${name}` : `<${name}>`;
}

function displayList(leaf, names) {
  return names.map((n) => `\`${displayName(leaf, n)}\``).join(', ');
}

function interpolate(template, values) {
  return template.replaceAll(/\{\{(\w+)\}\}/g, (whole, key) => values[key] ?? whole);
}

/** Each rule of a leaf as one sentence from the `errors.rules.*` templates of `cliJson`, as the CLI words its refusal. */
export function ruleSentences(leaf, cliJson) {
  const templates = cliJson.errors?.rules ?? {};
  const out = [];
  for (const rule of leaf.rules ?? []) {
    let key;
    let values;
    switch (rule.kind) {
      case 'oneOf':
        key = rule.required ? 'exactlyOne' : 'atMostOne';
        values = { names: displayList(leaf, rule.names) };
        break;
      case 'anyOf':
        key = rule.names.length === 1 ? 'required' : 'atLeastOne';
        values =
          rule.names.length === 1
            ? { name: displayList(leaf, rule.names) }
            : { names: displayList(leaf, rule.names) };
        break;
      case 'requires':
        key = RULE_TEMPLATE.requires;
        values = { name: displayList(leaf, [rule.name]), needs: displayList(leaf, rule.needs) };
        break;
      case 'excludes':
        key = RULE_TEMPLATE.excludes;
        values = {
          name: displayList(leaf, [rule.name]),
          conflict: displayList(leaf, rule.conflicts),
        };
        break;
      case 'shape':
        key = RULE_TEMPLATE.shape;
        values = { name: displayList(leaf, [rule.name]) };
        break;
      default:
        throw new Error(`${leaf.pathKey}: unknown rule kind "${rule.kind}"`);
    }
    const template = templates[key];
    if (typeof template !== 'string') {
      throw new Error(`${leaf.pathKey}: cli.json has no errors.rules.${key} template`);
    }
    out.push(interpolate(template, values));
  }
  return out;
}

export function usageLine(leaf) {
  let line = `rdc ${leaf.path.join(' ')}`;
  for (const p of leaf.positionals ?? []) {
    const name = p.variadic ? `${p.name}...` : p.name;
    line += p.required ? ` <${name}>` : ` [${name}]`;
  }
  if ((leaf.options ?? []).length > 0) line += ' [options]';
  return line;
}

/** The MCP tool a proxy-capable leaf is offered as: the path key with spaces and hyphens as underscores (the card build's own rule). */
export function mcpToolName(leaf) {
  if (!leaf.proxyCapable) return null;
  return leaf.pathKey.replaceAll(' ', '_').replaceAll('-', '_');
}

/** The route segment of a leaf: the path key with spaces as dashes, the form the llms.txt link builder (CK17) uses. */
export function pageSlug(leaf) {
  return leaf.pathKey.replaceAll(' ', '-');
}

export function pageHref(lang, pathKey) {
  return `/${lang}/docs/commands/${pathKey.replaceAll(' ', '-')}`;
}

function optionsTable(leaf) {
  const options = leaf.options ?? [];
  if (options.length === 0) return [];
  const lines = [
    '| {{t:cli.docs.tableHeaders.flag}} | {{t:cli.docs.tableHeaders.description}} | {{t:cli.docs.tableHeaders.required}} | {{t:cli.docs.tableHeaders.default}} |',
    '|------|-------------|----------|---------|',
  ];
  for (const opt of options) {
    const desc = opt.descriptionKey ? `{{t:cli.${opt.descriptionKey}}}` : '—';
    const req = opt.mandatory
      ? '{{t:cli.docs.optionLabels.yes}}'
      : '{{t:cli.docs.optionLabels.no}}';
    const def = opt.defaultValue != null ? `\`${cell(opt.defaultValue)}\`` : '-';
    lines.push(`| \`${cell(opt.flags)}\` | ${desc} | ${req} | ${def} |`);
  }
  return lines;
}

/** One page: `{ frontmatter, body, markdown, keys }`. `keys` are the `cli.*` keys the body references. */
export function generateCommandPage(lang, leaf, ctx) {
  const { leavesByKey, cards, cliJsonFor } = ctx;
  const langJson = cliJsonFor(lang);
  const card = cards[leaf.pathKey] ?? null;
  const english = lang === 'en';

  const summary = getNested(langJson, leaf.summaryKey ?? '') ?? getNested(langJson, leaf.descriptionKey);
  if (typeof summary !== 'string') {
    throw new Error(`${lang}: ${leaf.pathKey} has no string at ${leaf.summaryKey} or ${leaf.descriptionKey}`);
  }
  const title = `rdc ${leaf.path.join(' ')}`;
  const frontmatter = {
    title,
    description: summary,
    category: 'Reference',
    subcategory: 'commands',
    language: lang,
    generated: true,
  };

  const lines = [];
  lines.push('---');
  lines.push(`title: ${yamlQuote(title)}`);
  lines.push(`description: ${yamlQuote(summary)}`);
  lines.push('category: "Reference"');
  lines.push('subcategory: commands');
  lines.push(`language: ${lang}`);
  lines.push('generated: true');
  lines.push('---');
  lines.push('');
  lines.push('<!-- THIS PAGE IS GENERATED. Do not edit manually. -->');
  lines.push('');
  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`{{t:cli.${leaf.descriptionKey}}}`);
  lines.push('');

  if (english && card) {
    lines.push(card.purpose);
    lines.push('');
    if (card.for.length > 0) {
      for (const item of card.for) lines.push(`- ${item}`);
      lines.push('');
    }
    if (card.cliOnly) {
      lines.push(`${card.cliOnly.reason} ${card.cliOnly.line}`);
      lines.push('');
    }
  }

  lines.push('## {{t:cli.docs.commandPage.usage}}');
  lines.push('');
  lines.push('```bash');
  lines.push(usageLine(leaf));
  lines.push('```');
  lines.push('');
  const table = optionsTable(leaf);
  if (table.length > 0) {
    lines.push(...table);
    lines.push('');
  }

  const rules = ruleSentences(leaf, langJson);
  if (rules.length > 0) {
    lines.push('## {{t:cli.docs.commandPage.rules}}');
    lines.push('');
    for (const sentence of rules) lines.push(`- ${sentence}`);
    lines.push('');
  }

  const examples = leaf.examples ?? [];
  if (examples.length > 0) {
    lines.push('## {{t:cli.docs.commandPage.examples}}');
    lines.push('');
    for (const ex of examples) {
      if (ex.descriptionKey) {
        lines.push(`{{t:cli.${ex.descriptionKey}}}`);
        lines.push('');
      }
      lines.push('```bash');
      lines.push(ex.command);
      lines.push('```');
      lines.push('');
    }
  }

  if (card && card.notFor.length > 0) {
    lines.push('## {{t:cli.docs.commandPage.related}}');
    lines.push('');
    for (const n of card.notFor) {
      const target = leavesByKey.get(n.use);
      if (!target) throw new Error(`${leaf.pathKey}: notFor.use "${n.use}" is no contract leaf`);
      const link = `[\`rdc ${target.path.join(' ')}\`](${pageHref(lang, target.pathKey)})`;
      const targetSummary = target.summaryKey ?? target.descriptionKey;
      lines.push(
        english
          ? `- ${link}: ${n.when}`
          : `- ${link}: {{t:cli.${targetSummary}}}`
      );
    }
    lines.push('');
  }

  if (english && card && card.questions.length > 0) {
    lines.push('## Questions this page answers');
    lines.push('');
    for (const q of card.questions) lines.push(`- ${q}`);
    lines.push('');
  }

  const tool = mcpToolName(leaf);
  if (tool) {
    lines.push('## {{t:cli.docs.commandPage.mcpTool}}');
    lines.push('');
    lines.push(`\`${tool}\``);
    lines.push('');
  }

  const body = lines.slice(lines.indexOf('---', 1) + 2).join('\n');
  const markdown = lines.join('\n');
  const keys = [...markdown.matchAll(/\{\{t:cli\.([^}]+)\}\}/g)].map((m) => m[1]);
  return { frontmatter, body, markdown, keys: [...new Set(keys)] };
}

export function loadContractLeaves(contractPath = DEFAULT_CONTRACT) {
  const contract = JSON.parse(fs.readFileSync(contractPath, 'utf8'));
  const leaves = contract.commands.filter((c) => !c.hasSubcommands);
  if (leaves.length === 0) throw new Error(`${contractPath}: no contract leaves`);
  return leaves;
}

/** The card build's output, cards keyed by path key; a missing file is an error, an empty card set is not. */
export function loadGeneratedCards(cardsPath = DEFAULT_CARDS) {
  const parsed = JSON.parse(fs.readFileSync(cardsPath, 'utf8'));
  if (parsed.schema !== 1 || typeof parsed.cards !== 'object' || parsed.cards === null) {
    throw new Error(`${cardsPath}: not a command-cards file of schema 1`);
  }
  return parsed.cards;
}

/**
 * The page data of every leaf in every locale, for the static route: `pages[i].langs[lang]` is the page
 * of `pages[i].pathKey` in that locale. `newDocsKeys` are the `docs.commandPage.*` keys English lacks.
 */
export function buildCommandPages({
  contractPath = DEFAULT_CONTRACT,
  cardsPath = DEFAULT_CARDS,
  languages = SITE_LOCALES,
  cliJsonFor: cliJsonOverride,
} = {}) {
  const leaves = loadContractLeaves(contractPath);
  const cards = loadGeneratedCards(cardsPath);
  const cache = new Map();
  const cliJsonFor =
    cliJsonOverride ??
    ((lang) => {
      if (!cache.has(lang)) cache.set(lang, JSON.parse(fs.readFileSync(cliJsonPath(lang), 'utf8')));
      return cache.get(lang);
    });
  const leavesByKey = new Map(leaves.map((l) => [l.pathKey, l]));
  const ctx = { leavesByKey, cards, cliJsonFor };

  for (const key of Object.keys(cards)) {
    if (!leavesByKey.has(key)) throw new Error(`card "${key}" is no contract leaf`);
  }

  const pages = leaves.map((leaf) => {
    const langs = {};
    for (const lang of languages) langs[lang] = generateCommandPage(lang, leaf, ctx);
    return { slug: pageSlug(leaf), pathKey: leaf.pathKey, path: leaf.path, langs };
  });

  const en = cliJsonFor('en');
  const newDocsKeys = COMMAND_PAGE_KEYS.filter((k) => typeof getNested(en, k) !== 'string');
  return { pages, newDocsKeys };
}

/** Write each page's markdown under `dir/<lang>/<slug>.md`; refuses a directory inside src/content. */
export function writePages(result, dir) {
  const target = path.resolve(dir);
  const content = path.join(REPO_ROOT, 'packages/www/src/content');
  if (target === content || target.startsWith(content + path.sep)) {
    throw new Error(`${dir}: the command pages are served by a route; nothing is written under src/content`);
  }
  let count = 0;
  for (const page of result.pages) {
    for (const [lang, data] of Object.entries(page.langs)) {
      const file = path.join(target, lang, `${page.slug}.md`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, data.markdown, 'utf8');
      count++;
    }
  }
  return count;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMainModule) {
  const result = buildCommandPages();
  const outIndex = process.argv.indexOf('--out');
  if (outIndex >= 0) {
    const dir = process.argv[outIndex + 1];
    if (!dir) {
      console.error('--out needs a directory');
      process.exit(2);
    }
    console.log(`wrote ${writePages(result, dir)} page(s) to ${dir}`);
  }
  console.log(`${result.pages.length} command page(s) x ${SITE_LOCALES.length} locale(s)`);
  if (result.newDocsKeys.length > 0) {
    console.log('new docs keys for the translation wave:');
    for (const k of result.newDocsKeys) console.log(`  cli.${k}`);
  }
}
