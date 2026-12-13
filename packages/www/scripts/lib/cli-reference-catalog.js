import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './repo-root.js';

const LOCAL_GROUPS = [
  'config',
  'datastore',
  'machine',
  'cluster',
  'mcp',
  'repo',
  'job',
  'incident',
  'forensics',
  'backup',
  'vscode',
  'term',
  'shortcuts',
  'auth',
  'plan',
  'notices',
  'vault',
  'provider',
  'server',
  'update',
  'preview',
  'legal',
  'version',
  'doctor',
  'advisory',
  'stack',
  'feedback',
  'tools',
  'ops',
  'serve',
  'completion',
];

// ---------- Renamed command paths ----------
//
// The CLI renamed `legal credits` and `server cert` without moving their locale keys: a renamed command keeps the key path its description and options were written under. DOC_ALIASES maps each renamed doc path to the real key path, and `tk` resolves any doc path to its key path by the longest matching prefix.
const DOC_ALIASES = {};

export function tk(docPath) {
  let best = null;
  for (const prefix of Object.keys(DOC_ALIASES)) {
    if (docPath === prefix || docPath.startsWith(`${prefix}.`)) {
      if (best === null || prefix.length > best.length) best = prefix;
    }
  }
  return best === null ? docPath : DOC_ALIASES[best] + docPath.slice(best.length);
}

/** Rebuild the doc view of cli.json commands under the current command paths, and fill DOC_ALIASES. */
export function rerootCommands(commands) {
  const view = { ...commands };
  const clone = (value) => structuredClone(value);
  const get = (dotPath) => dotPath.split('.').reduce((node, part) => node?.[part], commands);
  const group = (name, children, groupNode = commands[name]) => {
    const node = { description: groupNode.description };
    for (const [docKey, realPath] of Object.entries(children)) {
      node[docKey] = clone(get(realPath));
      DOC_ALIASES[`${name}.${docKey}`] = realPath;
    }
    view[name] = node;
  };

  group('legal', { terms: 'legal', credits: 'credits' });
  view.notices = { description: commands.notices.description };
  DOC_ALIASES['legal.terms'] = 'legal';

  const server = clone(commands.server);
  const licence = server.licence;
  delete server.licence;
  const apply = clone(licence);
  delete apply.mint;
  server.cert = {
    description: commands.server.cert.description,
    apply,
    mint: clone(licence.mint),
  };
  DOC_ALIASES['server.cert.mint'] = 'server.licence.mint';
  DOC_ALIASES['server.cert.apply'] = 'server.licence';
  view.server = server;

  return view;
}

const TARGET_DOC_CATEGORIES = new Set([
  'Guides',
  'Tutorials',
  'Concepts',
  'Reference',
  'Use Cases',
]);
const SHELL_FENCE_LANGS = new Set(['bash', 'sh', 'shell', 'zsh', 'powershell', 'ps1']);
// Flags always valid on any command. Includes options not exported in command-tree.json but registered globally by the CLI framework (output formatting, confirmations, etc.)
const GLOBAL_ALWAYS_VALID = new Set([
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
const GLOBAL_VALUE_FLAGS = new Set(['--output', '-o']);

const COMMAND_TREE_PATH = path.join(REPO_ROOT, 'packages/cli/scripts/command-tree.json');
const CLI_JSON_PATH = path.join(REPO_ROOT, 'packages/cli/src/i18n/locales/en/cli.json');

const CONTRACT_PATH = path.join(REPO_ROOT, 'packages/shared/src/cli-contract/data/contract.json');

let cachedRules = null;
let cachedTree = null;
let cachedCatalog = null;
let cachedDocumentedPaths = null;

function getCommandTree() {
  if (cachedTree) return cachedTree;
  cachedTree = JSON.parse(fs.readFileSync(COMMAND_TREE_PATH, 'utf-8'));
  return cachedTree;
}

/** The option rules each command declares (utils/command-rules.ts), read from the generated contract and keyed by command path (`backup restore`). */
function getCommandRules(commandPath) {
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

function hasPlace(value) {
  if (typeof value !== 'string' || PLACEHOLDER_VALUE.test(value)) return true;
  const at = value.indexOf('@');
  return at > 0 && at < value.length - 1;
}

/**
 * The first declared rule a documented call breaks, or null. Mirrors ruleViolation in packages/cli/src/utils/command-rules.ts: `given(name)` is true for an option's long flag (no dashes) or a positional's name.
 */
export function brokenRule(rules, given, valueOf) {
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
        if (given(rule.name) && rule.shape === 'place' && !hasPlace(valueOf(rule.name)))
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

function extractFlagNames(flags) {
  return String(flags)
    .split(',')
    .map((part) => part.trim().split(/\s+/)[0])
    .filter(Boolean);
}

function optionExpectsValue(flag, optionDefs) {
  for (const option of optionDefs ?? []) {
    const names = extractFlagNames(option.flags);
    if (!names.includes(flag)) continue;
    return /<.+?>/.test(option.flags) || /\[.+?\]/.test(option.flags);
  }
  return false;
}

function optionIsVariadic(flag, optionDefs) {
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

function getCliReferenceCatalog() {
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

function findCommand(tokensAfterRoot) {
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

function parseShellTokens(text) {
  const tokens = [];
  let current = '';
  let quote = null;
  let escaped = false;

  for (const char of text) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }

    if (char === '\\') {
      escaped = true;
      continue;
    }

    if (quote) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }

    if (/\s/.test(char)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
      continue;
    }

    current += char;
  }

  if (current) tokens.push(current);
  return tokens;
}

function stripInlineComment(text) {
  let inQuote = null;
  for (let ci = 0; ci < text.length; ci++) {
    const ch = text[ci];
    if (ch === '\\') {
      ci++;
      continue;
    }
    if ((ch === '"' || ch === "'") && !inQuote) {
      inQuote = ch;
      continue;
    }
    if (ch === inQuote) {
      inQuote = null;
      continue;
    }
    if (ch === '#' && !inQuote && (ci === 0 || /\s/.test(text[ci - 1]))) {
      return text.slice(0, ci).trimEnd();
    }
    // A shell operator ends the rdc command; everything after it belongs to the
    // shell, not to rdc. Without this, `rdc config audit log --since 1h > out.json` parsed `>` and `out.json` as two positional args and reported a spurious "excess positional" error -- a false positive, and a noisy gate is the failure mode that gets gates suppressed. `>` must be WHITESPACE-PRECEDED to count as a redirect. Docs are full of `<ref>` / `<source>` / `<machine-name>`
    // placeholders whose closing bracket
    // is preceded by a letter; treating those as redirects truncated the command
    // mid-placeholder and made every mandatory option after it look missing.
    if (!inQuote && ch === '>' && ci > 0 && /\s/.test(text[ci - 1])) {
      return text.slice(0, ci).trimEnd();
    }
    if (!inQuote && (ch === '|' || ch === ';')) {
      return text.slice(0, ci).trimEnd();
    }
    if (!inQuote && ch === '&' && text[ci + 1] === '&') {
      return text.slice(0, ci).trimEnd();
    }
  }
  return text;
}

/**
 * The command path of an `rdc …` invocation, resolved against the real command
 * tree: `rdc machine add machine-11 --ip …` -> `machine add`.
 *
 * Callers must not infer this by scanning for the first `-`/`<` token. That
 * heuristic was correct only while every target was a flag (`--name foo`). Once
 * targets became positional refs, a CONCRETE value (`machine-11`) was
 * indistinguishable from a subcommand, while a `<placeholder>` still stopped the
 * scan -- so a storyboard and the cast recording of the very same command
 * resolved to different paths and compared unequal.
 *
 * Returns null when the text is not an `rdc` command (shell tools, etc.), so the
 * caller can fall back to its own handling.
 */
export function rdcCommandPath(commandText) {
  const tokens = parseShellTokens(stripInlineComment(String(commandText).trim()));
  if (tokens[0] !== 'rdc') return null;

  // Skip global options (and their values) before the subcommand path begins.
  const rootOptionDefs = getCommandTree().options ?? [];
  let index = 1;
  while (index < tokens.length && tokens[index].startsWith('-')) {
    const token = tokens[index];
    const flag = token.includes('=') ? token.split('=')[0] : token;
    if (
      !token.includes('=') &&
      (optionExpectsValue(flag, rootOptionDefs) || GLOBAL_VALUE_FLAGS.has(flag))
    ) {
      index += 1;
    }
    index += 1;
  }

  return findCommand(tokens.slice(index)).commandPath;
}

export function parseRdcCommand(commandText) {
  const tokens = parseShellTokens(stripInlineComment(commandText.trim()));
  if (tokens[0] !== 'rdc') {
    return { ok: false, reason: 'not-rdc' };
  }

  const tree = getCommandTree();
  const rootOptionDefs = tree.options ?? [];
  const rootFlags = new Set([...GLOBAL_ALWAYS_VALID]);
  for (const option of rootOptionDefs) {
    for (const name of extractFlagNames(option.flags)) rootFlags.add(name);
  }

  let index = 1;
  while (index < tokens.length && tokens[index].startsWith('-')) {
    const token = tokens[index];
    const flag = token.includes('=') ? token.split('=')[0] : token;

    if (!rootFlags.has(flag)) {
      return { ok: false, reason: 'unknown-global-option', flag, commandText };
    }

    if (
      !token.includes('=') &&
      (optionExpectsValue(flag, rootOptionDefs) || GLOBAL_VALUE_FLAGS.has(flag))
    ) {
      index += 1;
    }

    index += 1;
  }

  if (index >= tokens.length) {
    return { ok: true, rootOnly: true, commandText };
  }

  const tokensAfterRoot = tokens.slice(index);
  const found = findCommand(tokensAfterRoot);
  if (!found.node) {
    return {
      ok: false,
      reason: 'unknown-command',
      near: tokensAfterRoot[0] || '',
      commandText,
    };
  }

  const commandOptionDefs = found.node.options ?? [];
  const validFlags = new Set([...GLOBAL_ALWAYS_VALID]);
  for (const option of rootOptionDefs) {
    for (const name of extractFlagNames(option.flags)) validFlags.add(name);
  }
  for (const option of commandOptionDefs) {
    for (const name of extractFlagNames(option.flags)) validFlags.add(name);
  }

  const args = found.node.arguments ?? [];
  const variadicIndex = args.findIndex((arg) => arg.variadic);

  let positionals = 0;
  const seenFlags = new Set();
  const positionalValues = [];
  const optionValues = new Map();
  let i = index + found.consumed;
  while (i < tokens.length) {
    const token = tokens[i];
    const flagName = token.includes('=') ? token.split('=')[0] : token;
    // A variadic positional swallows dash-prefixed tokens (`rdc repo exec mail ls -la`), but only those the command does NOT define. A defined flag is still a flag: otherwise `rdc backup download mail@prod --to /mnt/usb` (variadic `refs` at index 0) read `--to` as a ref and reported its mandatory option missing.
    const canConsumeVariadic =
      variadicIndex !== -1 && positionals >= variadicIndex && !validFlags.has(flagName);

    if (token.startsWith('-') && !canConsumeVariadic) {
      const flag = flagName;
      seenFlags.add(flag);
      if (!validFlags.has(flag)) {
        return {
          ok: false,
          reason: 'unknown-option',
          flag,
          commandPath: found.commandPath,
          commandText,
        };
      }

      if (
        !token.includes('=') &&
        (optionExpectsValue(flag, rootOptionDefs) ||
          optionExpectsValue(flag, commandOptionDefs) ||
          GLOBAL_VALUE_FLAGS.has(flag))
      ) {
        const isVariadic =
          optionIsVariadic(flag, rootOptionDefs) || optionIsVariadic(flag, commandOptionDefs);
        i += 1;
        optionValues.set(flag, tokens[i]);
        if (isVariadic) {
          // Variadic options (e.g. --local <paths...>) consume everything up to the next flag
          while (i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
            i += 1;
          }
        }
      }
    } else {
      positionals += 1;
      positionalValues.push(token);
    }

    i += 1;
  }

  const requiredArgs = args.filter((arg) => arg.required).length;
  if (positionals < requiredArgs) {
    return {
      ok: false,
      reason: 'missing-required-args',
      commandPath: found.commandPath,
      requiredArgs,
      positionals,
      commandText,
    };
  }

  const maxPositionals = variadicIndex !== -1 ? Infinity : args.length;
  if (positionals > maxPositionals) {
    return {
      ok: false,
      reason: 'excess-positional-args',
      commandPath: found.commandPath,
      expected: args.length,
      actual: positionals,
      commandText,
    };
  }

  for (const option of commandOptionDefs) {
    if (!option.mandatory) continue;
    const names = extractFlagNames(option.flags);
    if (!names.some((name) => seenFlags.has(name))) {
      return {
        ok: false,
        reason: 'missing-mandatory-option',
        commandPath: found.commandPath,
        flag: option.flags,
        commandText,
      };
    }
  }

  const rules = getCommandRules(found.commandPath);
  if (rules.length > 0) {
    const longs = new Map();
    for (const option of commandOptionDefs) {
      const names = extractFlagNames(option.flags);
      const long = names.find((n) => n.startsWith('--'));
      if (long) longs.set(long.slice(2), names);
    }
    const argNames = args.map((arg) => arg.name);
    const optionHit = (name) => {
      const names = longs.get(name);
      return names?.find((n) => seenFlags.has(n));
    };
    const given = (name) => {
      if (longs.has(name)) return optionHit(name) !== undefined;
      const at = argNames.indexOf(name);
      return at !== -1 && positionalValues.length > at;
    };
    const valueOf = (name) => {
      if (longs.has(name)) return optionValues.get(optionHit(name));
      return positionalValues[argNames.indexOf(name)];
    };
    const rule = brokenRule(rules, given, valueOf);
    if (rule) {
      return {
        ok: false,
        reason: 'rule-violation',
        commandPath: found.commandPath,
        rule,
        commandText,
      };
    }
  }

  const catalog = getCliReferenceCatalog();
  const entry = catalog.get(found.commandPath);
  if (!entry) {
    return {
      ok: false,
      reason: 'missing-reference-entry',
      commandPath: found.commandPath,
      commandText,
    };
  }
  if (!entry.documented) {
    return {
      ok: false,
      reason: 'missing-reference-entry',
      commandPath: found.commandPath,
      commandText,
    };
  }

  return {
    ok: true,
    rootOnly: false,
    commandPath: found.commandPath,
    entry,
    commandText,
    // The values as read: positionals in order, and each value option by the flag as written (`-m`). The site's
    // run labels read the same values from a sample chat's command (src/components/live/command-args.ts).
    positionals: positionalValues,
    options: Object.fromEntries(optionValues),
  };
}

export function mergeContinuationLines(lines, startIndex) {
  let command = lines[startIndex].trim();
  let endIndex = startIndex;
  while (command.endsWith('\\') && endIndex + 1 < lines.length) {
    command = `${command.slice(0, -1).trimEnd()} ${lines[endIndex + 1].trim()}`;
    endIndex += 1;
  }
  return { command, endIndex };
}

export { LOCAL_GROUPS, SHELL_FENCE_LANGS, TARGET_DOC_CATEGORIES };
