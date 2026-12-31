#!/usr/bin/env node
/**
 * CLI Documentation Generator
 *
 * Generates cli-application.md per language from the English texts of rdc (cli.json) and the page frame
 * of the website catalogs (`cliReference` in src/i18n/translations/<lang>.json).
 *
 * Usage:
 *   node packages/www/scripts/generate-cli-docs.js
 *
 * The generated files carry {{t:cli.xxx}} slots for the texts of rdc, English on every page, and
 * {{t:cliReference.xxx}} slots for the frame, in the language of the page. src/plugins/translation-keys.mjs fills both.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLI_LOCALES } from '@rediacc/locales';
import { WK_SITE_ORIGIN } from '../../shared/src/config/well-known.generated.ts';
import {
  DEFAULT_LANGUAGE,
  replaceTranslationKeys,
  slotText,
} from '../src/plugins/translation-keys.mjs';
import {
  LOCAL_GROUPS,
  rerootCommands,
  tk,
  toAnchorId,
  toGroupAnchorId,
} from './lib/cli-reference-catalog.js';
import { REPO_ROOT } from './lib/repo-root.js';
import { computeSourceHash } from './validate-translation-freshness.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// All supported languages
const LANGUAGES = CLI_LOCALES;

// Path helpers
const CLI_JSON = 'packages/cli/src/i18n/locales/en/cli.json';

function getOutputPath(lang) {
  return path.resolve(__dirname, `../src/content/docs/${lang}/cli-application.md`);
}

// Command ordering: groups appear in the generated reference in this order.
const COMMAND_ORDER = [...LOCAL_GROUPS];

// i18n-only groups: keys that exist in cli.json commands but are NOT standalone top-level commands. They provide translations used by subcommands of other groups (e.g. "sync" translations are used by "repo sync", "backup" by "repo push/pull").
const I18N_ONLY_GROUPS = new Set([
  'sync',
  'backup',
  'snapshot',
  'proxyBlocked',
  'subscription',
  'credits',
  'containersAside',
]);

// Validate COMMAND_ORDER against actual command groups in cli.json
function validateCommandOrder(commands) {
  const allGroups = new Set(Object.keys(commands));
  const orderedGroups = new Set(COMMAND_ORDER);

  for (const group of allGroups) {
    if (I18N_ONLY_GROUPS.has(group)) continue;
    if (!orderedGroups.has(group)) {
      throw new Error(
        `Command group "${group}" exists in cli.json but is missing from COMMAND_ORDER in generate-cli-docs.js. ` +
          `Add it to COMMAND_ORDER to include it in the generated documentation.`
      );
    }
  }

  for (const group of orderedGroups) {
    if (!allGroups.has(group)) {
      console.warn(
        `Warning: Command group "${group}" is in COMMAND_ORDER but not found in cli.json commands.`
      );
    }
  }
}

// Convert camelCase to kebab-case for CLI command syntax
function toKebab(str) {
  return str.replaceAll(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/**
 * Check if a node in cli.json represents a command (has a "description" key)
 */
function isCommand(node, at) {
  if (!node || typeof node !== 'object') return false;
  if (typeof node.description === 'string') return true;
  // A leaf such as `config seal on` ships only `descriptionShort`. It is a command only when the command tree names it, which keeps hidden helpers like `completion complete` off the page.
  return (
    typeof node.descriptionShort === 'string' &&
    commandTreeDescriptionKeys.has(`commands.${tk(at)}.descriptionShort`)
  );
}

/** The key under a command that carries its text: leaves such as `config seal on` ship only `descriptionShort`. */
function descField(node) {
  return typeof node.description === 'string' ? 'description' : 'descriptionShort';
}

/**
 * Check if a node has sub-commands (nested objects that themselves have descriptions)
 */
function hasSubCommands(node, at) {
  if (!node || typeof node !== 'object') return false;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'description') continue;
    if (isCommand(value, `${at}.${key}`)) return true;
  }
  return false;
}

/**
 * Get the ordered sub-command keys for a node
 */
function getSubCommandKeys(node, at) {
  return Object.keys(node).filter((key) => {
    if (key === 'description') return false;
    return isCommand(node[key], `${at}.${key}`);
  });
}

/**
 * Append one supplement block, plus the blank line that separates it, when the English
 * website catalog carries that key. No-op otherwise.
 */
function pushSupplement(lines, commandPath, type) {
  const supplement = emitSupplement(commandPath, type);
  if (supplement) {
    lines.push(supplement.trim());
    lines.push('');
  }
}

/**
 * Emit supplement content using {{t:}} keys for a given command path and type.
 * Only emits if the English website catalog has the text under cliReference.supplements.
 */
function emitSupplement(commandPath, type) {
  // e.g. commandPath="config.init", type="afterDescription" -> "config.init.afterDescription"
  const slotKey = `cliReference.supplements.${tk(commandPath)}.${type}`;
  if (slotText(slotKey, DEFAULT_LANGUAGE) === null) return '';

  const tKey = `{{t:${slotKey}}}`;

  switch (type) {
    case 'tip':
      return `\n> **{{t:cliReference.admonitions.tip}}**: ${tKey}\n`;
    case 'warning':
      return `\n> **{{t:cliReference.admonitions.warning}}**: ${tKey}\n`;
    case 'note':
      return `\n> **{{t:cliReference.admonitions.note}}**: ${tKey}\n`;
    case 'afterDescription':
      return `\n${tKey}\n`;
    default:
      return '';
  }
}

/**
 * Build CLI command syntax string from a command path
 * e.g., ['auth', 'token', 'list'] -> 'rdc auth token list'
 */
function buildCommandSyntax(group, ...subParts) {
  // Shortcuts special case: "rdc run" not "rdc shortcuts run"
  if (group === 'shortcuts') {
    return `rdc ${subParts.map(toKebab).join(' ')}`;
  }
  const parts = [group, ...subParts].map(toKebab);
  return `rdc ${parts.join(' ')}`;
}

// ---------- Command tree enrichment ----------

const COMMAND_TREE_PATH = path.resolve(__dirname, '../../cli/scripts/command-tree.json');
let commandTreeLookup = {};
const commandTreeDescriptionKeys = new Set();
try {
  const tree = JSON.parse(fs.readFileSync(COMMAND_TREE_PATH, 'utf-8'));
  commandTreeLookup = buildCommandLookup(tree);
  for (const node of Object.values(commandTreeLookup)) {
    if (node.descriptionKey) commandTreeDescriptionKeys.add(node.descriptionKey);
  }
} catch {
  /* graceful fallback — tables simply won't be emitted */
}

function buildCommandLookup(tree, prefix = '') {
  const lookup = {};
  const recurse = (node, p) => {
    for (const sub of node.subcommands ?? []) {
      const key = p ? `${p}.${sub.name}` : sub.name;
      lookup[key] = sub;
      recurse(sub, key);
    }
  };
  recurse(tree, prefix);
  return lookup;
}

function getCommandTreeKey(group, ...subKeys) {
  return [group, ...subKeys].map(toKebab).join('.');
}

function buildEnrichedSyntax(group, ...subParts) {
  const base = buildCommandSyntax(group, ...subParts);
  const key = getCommandTreeKey(group, ...subParts);
  const node = commandTreeLookup[key];
  if (!node) return base;
  let suffix = '';
  for (const arg of node.arguments ?? []) {
    if (arg.variadic) {
      suffix += arg.required ? ` <${arg.name}...>` : ` [${arg.name}...]`;
    } else {
      suffix += arg.required ? ` <${arg.name}>` : ` [${arg.name}]`;
    }
  }
  if (node.options && node.options.length > 0) suffix += ' [options]';
  return base + suffix;
}

/** True when the command-tree node of this path takes arguments or options of its own, so a group with sub-commands is also a command. */
function hasOwnInvocation(group, ...subParts) {
  const node = commandTreeLookup[getCommandTreeKey(group, ...subParts)];
  return (node?.arguments?.length ?? 0) > 0 || (node?.options?.length ?? 0) > 0;
}

function emitOptionsTable(group, ...subParts) {
  const key = getCommandTreeKey(group, ...subParts);
  const node = commandTreeLookup[key];
  if (!node?.options || node.options.length === 0) return [];
  const tableLines = [];
  tableLines.push('');
  tableLines.push(
    '| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} | {{t:cliReference.tableHeaders.required}} | {{t:cliReference.tableHeaders.default}} |'
  );
  tableLines.push('|------|-------------|----------|---------|');
  for (const opt of node.options) {
    const flags = `\`${opt.flags}\``;
    const desc = opt.descriptionKey ? `{{t:cli.${opt.descriptionKey}}}` : '\u2014';
    const req = opt.mandatory
      ? '{{t:cliReference.optionLabels.yes}}'
      : '{{t:cliReference.optionLabels.no}}';
    const def = opt.defaultValue != null ? `\`${opt.defaultValue}\`` : '-';
    tableLines.push(`| ${flags} | ${desc} | ${req} | ${def} |`);
  }
  tableLines.push('');
  return tableLines;
}

/**
 * YAML-safe quote: wraps value in double quotes, escaping inner double quotes
 */
function yamlQuote(value) {
  return `"${value.replaceAll('"', '\\"')}"`;
}

/**
 * Generate the markdown content for a given language.
 * Uses the English cli.json for structural discovery (command tree)
 * and the website catalog of the target language for the title and the description.
 * Body content is identical across all languages (uses {{t:}} keys).
 */
export const DEFAULT_CARDS = path.join(
  REPO_ROOT,
  'packages/ai-knowledge/generated/command-cards.generated.json'
);

/** The card build's output, keyed by command path key (`repo fork`); an empty card set is valid. */
export function loadGeneratedCards(cardsPath = DEFAULT_CARDS) {
  const parsed = JSON.parse(fs.readFileSync(cardsPath, 'utf-8'));
  if (parsed.schema !== 1 || typeof parsed.cards !== 'object' || parsed.cards === null) {
    throw new Error(`${cardsPath}: not a command-cards file of schema 1`);
  }
  return parsed.cards;
}

/**
 * One command's card as an anchored block under its section (ruling R60: no per-command pages). The
 * card prose is English on every locale; only the labels are `{{t:}}` keys.
 */
function emitCard(card, anchor, ownAnchorFor) {
  const lines = [`<a id="${anchor}-card"></a>`, ''];
  if (card.questions?.length > 0) {
    lines.push('**{{t:cliReference.cardLabels.questions}}**', '');
    for (const q of card.questions) lines.push(`- ${q}`);
    lines.push('');
  }
  if (card.for?.length > 0) {
    lines.push('**{{t:cliReference.cardLabels.for}}**', '');
    for (const f of card.for) lines.push(`- ${f}`);
    lines.push('');
  }
  if (card.notFor?.length > 0) {
    lines.push('**{{t:cliReference.cardLabels.notFor}}**', '');
    for (const n of card.notFor) {
      lines.push(
        `- ${n.when} {{t:cliReference.cardLabels.useInstead}}: [\`rdc ${n.use}\`](#${ownAnchorFor(n.use)})`
      );
    }
    lines.push('');
  }
  return lines;
}

/**
 * @param {string} lang
 * @param {any} cliJsonEn
 * @param {{ sourceHash?: string, cards?: Record<string, any>, rendered?: Set<string> }} [options]
 */
export function generate(
  lang,
  cliJsonEn,
  { sourceHash, cards = loadGeneratedCards(), rendered } = {}
) {
  const scope = 'local';
  const cardLines = (group, ...subParts) => {
    const key = [group, ...subParts.map(toKebab)].join(' ');
    const card = cards[key];
    if (!card) return [];
    rendered?.add(key);
    return emitCard(card, toAnchorId(scope, key), (use) => toAnchorId(scope, use));
  };

  validateCommandOrder(cliJsonEn.commands);
  const commands = rerootCommands(cliJsonEn.commands);
  const errors = cliJsonEn.errors;
  const lines = [];

  const fill = (slot) => replaceTranslationKeys(slot, lang, `${lang}/cli-application.md`);

  // --- Frontmatter: title and description in the language of the page ---
  //
  // `category` and `subcategory` are schema enums of src/content.config.ts, not display text: a localized value fails the content collection and takes the whole build down.
  lines.push('---');
  lines.push(`title: ${yamlQuote(fill('{{t:cliReference.frontmatter.title}}'))}`);
  lines.push(`description: ${yamlQuote(fill('{{t:cliReference.frontmatter.description}}'))}`);
  lines.push('category: "Reference"');
  lines.push('subcategory: commands');
  lines.push('order: 2');
  lines.push(`language: ${lang}`);
  lines.push('generated: true');
  lines.push(`generatedFrom: ${CLI_JSON}`);
  if (sourceHash) {
    lines.push(`sourceHash: "${sourceHash}"`);
  }
  lines.push('---');
  lines.push('');

  // --- Auto-generated comment ---
  lines.push('<!-- THIS FILE IS AUTO-GENERATED. Do not edit manually. -->');
  lines.push('<!-- To regenerate: npm run generate:cli-docs -w @rediacc/www -->');
  lines.push('');

  // --- Title ---
  lines.push('# {{t:cliReference.pageTitle}}');
  lines.push('');

  // --- Overview ---
  lines.push('## {{t:cliReference.overview.heading}}');
  lines.push('');
  lines.push('{{t:cliReference.overview.text}}');
  lines.push('');

  // --- Installation & Global Options ---
  lines.push('### {{t:cliReference.installation.heading}}');
  lines.push('');
  lines.push('{{t:cliReference.installation.text}}');
  lines.push('');
  lines.push('```bash');
  lines.push('# macOS / Linux');
  lines.push(`curl -fsSL ${WK_SITE_ORIGIN} | sh`);
  lines.push('');
  lines.push('# Or use the packaged binary directly');
  lines.push('./rdc --help');
  lines.push('```');
  lines.push('');

  lines.push('### {{t:cliReference.globalOptions.heading}}');
  lines.push('');
  lines.push('{{t:cliReference.globalOptions.intro}}');
  lines.push('');
  lines.push(
    '| {{t:cliReference.tableHeaders.flag}} | {{t:cliReference.tableHeaders.description}} |'
  );
  lines.push('|------|-------------|');
  lines.push('| `--output` | {{t:cli.options.output}} |');
  lines.push('| `--config` | {{t:cli.options.config}} |');
  lines.push('| `--lang` | {{t:cli.options.lang}} |');
  lines.push('| `--force` | {{t:cli.options.force}} |');
  lines.push('');
  lines.push('---');
  lines.push('');

  // --- Command sections ---
  let sectionNum = 0;

  for (const group of COMMAND_ORDER) {
    const groupData = commands[group];
    if (!groupData) continue;

    sectionNum++;

    // H2 for command group — use {{t:}} key for section title
    lines.push(`<a id="${toGroupAnchorId(scope, group)}"></a>`);
    lines.push(`## ${sectionNum}. {{t:cliReference.sectionTitles.${group}}}`);
    lines.push('');

    // Group description
    if (groupData.description) {
      lines.push(
        `{{t:cli.commands.${group === 'legal' ? 'legal.groupDescription' : `${tk(group)}.description`}}}`
      );
      lines.push('');
    }

    // after_description supplement for group
    const groupAfter = emitSupplement(group, 'afterDescription');
    if (groupAfter) {
      lines.push(groupAfter.trim());
      lines.push('');
    }

    // Process sub-commands
    const subKeys = getSubCommandKeys(groupData, group);
    let subNum = 0;

    // Standalone command (no sub-commands, e.g., update, doctor)
    if (subKeys.length === 0) {
      lines.push(`<a id="${toAnchorId(scope, group)}"></a>`);
      lines.push('```bash');
      lines.push(buildEnrichedSyntax(group));
      lines.push('```');
      lines.push(...emitOptionsTable(group), ...cardLines(group));
      lines.push('');
    }

    for (const subKey of subKeys) {
      const subData = groupData[subKey];
      subNum++;

      if (hasSubCommands(subData, `${group}.${subKey}`)) {
        lines.push(`<a id="${toAnchorId(scope, `${group} ${toKebab(subKey)}`)}"></a>`);
        // This is a sub-group (e.g., auth.tfa, auth.token, team.member, permission.group, organization.vault)
        lines.push(`### ${sectionNum}.${subNum} ${toKebab(subKey)}`);
        lines.push('');
        lines.push(`{{t:cli.commands.${tk(`${group}.${subKey}`)}.description}}`);
        lines.push('');

        // after_description supplement
        const subGroupAfter = emitSupplement(`${group}.${subKey}`, 'afterDescription');
        if (subGroupAfter) {
          lines.push(subGroupAfter.trim());
          lines.push('');
        }

        // A sub-group that is also invocable on its own (e.g. `server licence <domain>`, `repo replicate <ref>`) keeps its usage line and option table beside its sub-commands
        if (hasOwnInvocation(group, subKey)) {
          lines.push('```bash');
          lines.push(buildEnrichedSyntax(group, subKey));
          lines.push('```');
          lines.push(...emitOptionsTable(group, subKey), ...cardLines(group, subKey));
          lines.push('');
        }

        // Nested sub-commands
        const nestedKeys = getSubCommandKeys(subData, `${group}.${subKey}`);
        for (const nestedKey of nestedKeys) {
          const nestedData = subData[nestedKey];

          if (hasSubCommands(nestedData, `${group}.${subKey}.${nestedKey}`)) {
            // 3rd level nesting (e.g., ceph.cluster.vault.get)
            lines.push(`#### ${toKebab(nestedKey)}`);
            lines.push('');
            lines.push(`{{t:cli.commands.${tk(`${group}.${subKey}.${nestedKey}`)}.description}}`);
            lines.push('');

            const level3Keys = getSubCommandKeys(nestedData, `${group}.${subKey}.${nestedKey}`);
            for (const l3Key of level3Keys) {
              const commandPath = `${group}.${subKey}.${nestedKey}.${l3Key}`;
              lines.push(
                `<a id="${toAnchorId(scope, `${group} ${toKebab(subKey)} ${toKebab(nestedKey)} ${toKebab(l3Key)}`)}"></a>`
              );
              lines.push(`**${toKebab(l3Key)}:**`);
              lines.push('');
              lines.push(`{{t:cli.commands.${tk(commandPath)}.${descField(nestedData[l3Key])}}}`);
              lines.push('');
              lines.push('```bash');
              lines.push(buildEnrichedSyntax(group, subKey, nestedKey, l3Key));
              lines.push('```');
              lines.push(
                ...emitOptionsTable(group, subKey, nestedKey, l3Key),
                ...cardLines(group, subKey, nestedKey, l3Key)
              );
              lines.push('');

              // Supplements for deeply nested
              pushSupplement(lines, commandPath, 'tip');
              pushSupplement(lines, commandPath, 'warning');
              pushSupplement(lines, commandPath, 'note');
            }
          } else {
            // Leaf command within a sub-group
            const commandPath = `${group}.${subKey}.${nestedKey}`;
            lines.push(
              `<a id="${toAnchorId(scope, `${group} ${toKebab(subKey)} ${toKebab(nestedKey)}`)}"></a>`
            );
            lines.push(`#### ${toKebab(nestedKey)}`);
            lines.push('');
            lines.push(`{{t:cli.commands.${tk(commandPath)}.${descField(nestedData)}}}`);
            lines.push('');

            // after_description supplement
            const nestedAfter = emitSupplement(commandPath, 'afterDescription');
            if (nestedAfter) {
              lines.push(nestedAfter.trim());
              lines.push('');
            }

            lines.push('```bash');
            lines.push(buildEnrichedSyntax(group, subKey, nestedKey));
            lines.push('```');
            lines.push(
              ...emitOptionsTable(group, subKey, nestedKey),
              ...cardLines(group, subKey, nestedKey)
            );
            lines.push('');

            // Supplements
            pushSupplement(lines, commandPath, 'tip');
            pushSupplement(lines, commandPath, 'warning');
            pushSupplement(lines, commandPath, 'note');
          }
        }
      } else {
        // Leaf command directly under group (e.g., auth.login, machine.list)
        const commandPath = `${group}.${subKey}`;
        lines.push(`<a id="${toAnchorId(scope, `${group} ${toKebab(subKey)}`)}"></a>`);
        lines.push(`### ${sectionNum}.${subNum} ${toKebab(subKey)}`);
        lines.push('');
        lines.push(`{{t:cli.commands.${tk(commandPath)}.${descField(subData)}}}`);
        lines.push('');

        // after_description supplement
        const cmdAfter = emitSupplement(commandPath, 'afterDescription');
        if (cmdAfter) {
          lines.push(cmdAfter.trim());
          lines.push('');
        }

        lines.push('```bash');
        lines.push(buildEnrichedSyntax(group, subKey));
        lines.push('```');
        lines.push(...emitOptionsTable(group, subKey), ...cardLines(group, subKey));
        lines.push('');

        // Supplements
        pushSupplement(lines, commandPath, 'tip');
        pushSupplement(lines, commandPath, 'warning');
        pushSupplement(lines, commandPath, 'note');
      }
    }

    // Group-level tip/warning supplements (applied after all sub-commands)
    pushSupplement(lines, group, 'tip');
    pushSupplement(lines, group, 'warning');

    lines.push('---');
    lines.push('');
  }

  // --- Common Error Messages & Output Formats ---
  lines.push('## {{t:cliReference.errors.heading}}');
  lines.push('');
  lines.push('{{t:cliReference.errors.intro}}');
  lines.push('');
  lines.push('| {{t:cliReference.tableHeaders.error}} | {{t:cliReference.tableHeaders.meaning}} |');
  lines.push('|-------|---------|');

  // Pick the most important/common flat error keys
  const errorKeys = [
    'authRequired',
    'noActiveConfig',
    'permissionDenied',
    'machineRequired',
    'regionRequired',
  ];

  for (const key of errorKeys) {
    if (errors[key]) {
      lines.push(`| {{t:cli.errors.${key}}} | {{t:cliReference.errors.meanings.${key}}} |`);
    }
  }

  lines.push('');
  lines.push('---');
  lines.push('');

  lines.push('## {{t:cliReference.outputFormats.heading}}');
  lines.push('');
  lines.push('{{t:cliReference.outputFormats.text}}');
  lines.push('');
  lines.push('```bash');
  lines.push('rdc machine list --output json');
  lines.push('rdc machine list --output yaml');
  lines.push('rdc machine list --output csv');
  lines.push('rdc machine list --output table   # default');
  lines.push('```');
  lines.push('');
  lines.push('{{t:cliReference.outputFormats.closing}}');
  lines.push('');

  return lines.join('\n');
}

// When run as a script (not imported), write all languages to disk
const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMainModule) {
  const cliJsonEn = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, CLI_JSON), 'utf-8'));
  const matter = await import('gray-matter');

  // Generate English first (without sourceHash) to compute the hash
  // `--cards <file>` renders from another card file and `--check` only verifies that every card found its section, writing nothing (the exit-code control drives both).
  const flag = (name) => process.argv.indexOf(name);
  const cardsAt = flag('--cards');
  const cardsFile = cardsAt > 0 ? process.argv[cardsAt + 1] : undefined;
  if (cardsAt > 0 && (!cardsFile || cardsFile.startsWith('--'))) {
    console.error('--cards needs a card file path');
    process.exit(2);
  }
  const cards = loadGeneratedCards(cardsFile);
  const rendered = new Set();
  const enContent = generate('en', cliJsonEn, { cards, rendered });
  const parsed = matter.default(enContent);
  const hash = computeSourceHash(parsed.data, parsed.content);

  // Now generate all languages with sourceHash included
  for (const lang of flag('--check') > 0 ? [] : LANGUAGES) {
    const content = generate(lang, cliJsonEn, { sourceHash: hash, cards });
    fs.writeFileSync(getOutputPath(lang), content, 'utf-8');
    console.log(
      `\x1b[32m✓\x1b[0m Generated ${lang}/cli-application.md (${content.split('\n').length} lines, sourceHash: ${hash})`
    );
  }

  const missing = Object.keys(cards).filter((k) => !rendered.has(k));
  if (missing.length > 0) {
    console.error(`cards with no command section on the page: ${missing.join(', ')}`);
    process.exit(1);
  }
}
