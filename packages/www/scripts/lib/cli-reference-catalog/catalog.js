import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../repo-root.js';
import { LOCAL_GROUPS, rerootCommands } from './aliases.js';

export const TARGET_DOC_CATEGORIES = new Set([
  'Guides',
  'Tutorials',
  'Concepts',
  'Reference',
  'Use Cases',
]);
export const SHELL_FENCE_LANGS = new Set(['bash', 'sh', 'shell', 'zsh', 'powershell', 'ps1']);
// Flags always valid on any command. Includes options not exported in command-tree.json but registered globally by the CLI framework (output formatting, confirmations, etc.)
export const GLOBAL_ALWAYS_VALID = new Set([
  '--help',
  '--help-all',
  '-h',
  '--version',
  '-V',
  '--output',
  '-o',
  '--yes',
  '-y',
  '--quiet',
  '-q',
  '--dry-run',
  '--fields',
  '--no-color',
]);
// Subset of GLOBAL_ALWAYS_VALID that accept a value argument but are not listed in command-tree.json root options (so optionExpectsValue misses them).
export const GLOBAL_VALUE_FLAGS = new Set(['--output', '-o']);

const COMMAND_TREE_PATH = path.join(REPO_ROOT, 'packages/cli/scripts/command-tree.json');
const CLI_JSON_PATH = path.join(REPO_ROOT, 'packages/cli/src/i18n/locales/en/cli.json');

const CONTRACT_PATH = path.join(REPO_ROOT, 'packages/shared/src/cli-contract/data/contract.json');

let cachedRules = null;
let cachedTree = null;
let cachedCatalog = null;
let cachedDocumentedPaths = null;

export function getCommandTree() {
  if (cachedTree) return cachedTree;
  cachedTree = JSON.parse(fs.readFileSync(COMMAND_TREE_PATH, 'utf-8'));
  return cachedTree;
}

/** The option rules each command declares (utils/command-rules.ts), read from the generated contract and keyed by command path (`backup restore`). */
export function getCommandRules(commandPath) {
  if (!cachedRules) {
    cachedRules = new Map();
    const contract = JSON.parse(fs.readFileSync(CONTRACT_PATH, 'utf-8'));
    for (const command of Object.values(contract.commands ?? {})) {
      if (Array.isArray(command.rules) && command.rules.length > 0) {
        cachedRules.set(command.path.join(' '), command.rules);
      }
    }
  }
  return cachedRules.get(commandPath) ?? [];
}

// A doc value that is a placeholder (`<ref>`, `$REF`, `{x}`, `[x]`) has no shape to judge.
const PLACEHOLDER_VALUE = /[<>$[\]{}]/;
// `<repo>` and `<repo>:<tag>` name an app and nothing else: whoever fills them in still has no place.
const APP_ALONE = /^<(?:repo|repository|app)>(?::[^@]+)?$/;

function hasPlace(value) {
  if (typeof value !== 'string') return true;
  if (APP_ALONE.test(value)) return false;
  if (PLACEHOLDER_VALUE.test(value)) return true;
  const at = value.indexOf('@');
  return at > 0 && at < value.length - 1;
}

/**
 * The first declared rule a documented call breaks, or null. Mirrors ruleViolation in packages/cli/src/utils/command-rules.ts: `given(name)` is true for an option's long flag (no dashes) or a positional's name.
 */
export function brokenRule(rules, given, valueFor) {
  for (const rule of rules) {
    switch (rule.kind) {
      case 'oneOf': {
        const count = rule.names.filter(given).length;
        const required = rule.required && !(rule.unless && given(rule.unless));
        if (count > 1 || (required && count === 0)) return rule;
        break;
      }
      case 'anyOf':
        if (!rule.names.some(given)) return rule;
        break;
      case 'requires':
        if (given(rule.name) && !rule.needs.every(given)) return rule;
        break;
      case 'excludes':
        if (given(rule.name) && rule.conflicts.some(given)) return rule;
        break;
      case 'shape':
        if (given(rule.name) && rule.shape === 'place' && !hasPlace(valueFor(rule.name)))
          return rule;
        break;
      default:
        break;
    }
  }
  return null;
}

function toKebab(str) {
  return String(str)
    .replaceAll(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

function isCommandNode(node) {
  return node && typeof node === 'object' && typeof node.description === 'string';
}

function collectDocumentedPaths(node, parts, out) {
  for (const [key, value] of Object.entries(node ?? {})) {
    if (key === 'description') continue;
    if (!isCommandNode(value)) continue;
    const next = [...parts, toKebab(key)];
    out.add(next.join(' '));
    collectDocumentedPaths(value, next, out);
  }
}

function getDocumentedReferencePaths() {
  if (cachedDocumentedPaths) return cachedDocumentedPaths;
  const cliJson = JSON.parse(fs.readFileSync(CLI_JSON_PATH, 'utf-8'));
  const documented = new Set();
  const commands = rerootCommands(cliJson.commands);

  for (const group of LOCAL_GROUPS) {
    documented.add(group);
    collectDocumentedPaths(commands[group], [group], documented);
  }

  cachedDocumentedPaths = documented;
  return documented;
}

function getGroupScope() {
  return 'local';
}

function getReferenceSlug() {
  return 'cli-application';
}

export function toAnchorId(scope, commandPath) {
  return `cli-${scope}-${commandPath.replaceAll(' ', '-').replaceAll('.', '-')}`;
}

export function toGroupAnchorId(scope, group) {
  return `cli-${scope}-group-${group}`;
}

export function extractFlagNames(flags) {
  return String(flags)
    .split(',')
    .map((part) => part.trim().split(/\s+/)[0])
    .filter(Boolean);
}

export function optionExpectsValue(flag, optionDefs) {
  for (const option of optionDefs ?? []) {
    const names = extractFlagNames(option.flags);
    if (!names.includes(flag)) continue;
    return /<.+?>/.test(option.flags) || /\[.+?\]/.test(option.flags);
  }
  return false;
}

export function optionIsVariadic(flag, optionDefs) {
  for (const option of optionDefs ?? []) {
    const names = extractFlagNames(option.flags);
    if (!names.includes(flag)) continue;
    return /<[^>]*\.\.\.>|\[[^\]]*\.\.\.\]/.test(option.flags);
  }
  return false;
}

function walkCommands(node, pathParts, out) {
  const commandPath = pathParts.join(' ');
  if (commandPath) {
    const group = pathParts[0];
    const scope = getGroupScope();
    const rootOptionDefs = getCommandTree().options ?? [];
    const commandOptionDefs = node.options ?? [];
    const allowedFlags = new Set([...GLOBAL_ALWAYS_VALID]);

    for (const option of rootOptionDefs) {
      for (const name of extractFlagNames(option.flags)) allowedFlags.add(name);
    }
    for (const option of commandOptionDefs) {
      for (const name of extractFlagNames(option.flags)) allowedFlags.add(name);
    }

    out.set(commandPath, {
      commandPath,
      group,
      scope,
      slug: getReferenceSlug(),
      anchorId: toAnchorId(scope, commandPath),
      node,
      rootOptionDefs,
      commandOptionDefs,
      allowedFlags,
      args: node.arguments ?? [],
    });
  }

  for (const sub of node.subcommands ?? []) {
    walkCommands(sub, [...pathParts, sub.name], out);
  }
}

export function getCliReferenceCatalog() {
  if (cachedCatalog) return cachedCatalog;
  const map = new Map();
  const documentedPaths = getDocumentedReferencePaths();
  const tree = getCommandTree();
  for (const sub of tree.subcommands ?? []) {
    walkCommands(sub, [sub.name], map);
  }
  for (const [key, entry] of map.entries()) {
    entry.documented = documentedPaths.has(key);
  }
  cachedCatalog = map;
  return map;
}

export function findCommand(tokensAfterRoot) {
  const tree = getCommandTree();
  let node = { subcommands: tree.subcommands ?? [] };
  const matched = [];

  for (const token of tokensAfterRoot) {
    const next = (node.subcommands ?? []).find((sub) => sub.name === token);
    if (!next) break;
    matched.push(token);
    node = next;
  }

  return {
    node: matched.length > 0 ? node : null,
    consumed: matched.length,
    commandPath: matched.join(' '),
  };
}
