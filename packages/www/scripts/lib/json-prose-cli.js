/**
 * English translation prose: the rdc commands and bare `--flag` tokens a marketing string
 * mentions, pulled out of every string value of en.json (not only `command` keys).
 *
 * Feeds two rules in validate-content-accuracy.js:
 * - json-prose-cli-invalid: a command named in prose must parse (unknown command or option).
 * - json-prose-flag-unknown: a flag named on its own must exist somewhere in the command tree.
 *
 * Where a command is taken from:
 * - inside <code>...</code> or backticks, when the span starts with `rdc `;
 * - plain prose `rdc <word> ...`, when <word> is a real root command, or when the `rdc` stands
 *   in a command position (string start, after "Run", "run", "via", "use" or a colon). That
 *   keeps "every rdc command", "rdc commands on AWS" and "Why rdc is built" out, while
 *   "Run rdc retention report" is still checked even though `retention` is not a root.
 * A plain prose command stops at a sentence end, a closing quote or paren, a comma, or an
 * HTML tag.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRdcCommand } from './cli-reference-catalog.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
// The catalog keeps its tree private, so the option names are read from the same export it parses.
const COMMAND_TREE_PATH = path.join(REPO_ROOT, 'packages/cli/scripts/command-tree.json');

// Only real HTML tag names count as tags, so a placeholder such as <snapshot> stays in the command.
const HTML_TAG_RE =
  /<\/?(?:a|abbr|b|br|code|em|i|kbd|li|mark|ol|p|pre|s|small|span|strong|sub|sup|u|ul)\b[^<>]*>/gi;
const CODE_SPAN_RE = /<code\b[^>]*>([\s\S]*?)<\/code>|`([^`]+)`/gi;
// A private-use stop marker that never occurs in copy: every removed span or tag becomes one, so a command never runs across it.
const STOP = '\uE000';
const FLAG_RE = /(?<![\w-])--[a-z][a-z0-9-]*/g;
const PLAIN_RDC_RE = /\brdc\s+([^\s\uE000]+)/g;
const COMMAND_CUE_RE = /(?:^|\b(?:[Rr]un|via|[Uu]se)\s+|:\s+)$/;
const COMMAND_WORD_RE = /^[a-z][a-z0-9-]*$/;
// Where a plain prose command ends: a sentence end, a closing quote or paren, a comma or colon before a space, or a stop marker.
const PLAIN_END_RE = /[.!?](?=\s+[A-Z]|\s*$)|[)"'”’\]]|[,:]\s|\uE000/;

const ENTITIES = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'" };
const decodeEntities = (s) => s.replace(/&(?:lt|gt|amp|quot|#39);/g, (e) => ENTITIES[e]);

const rootCache = new Map();
/** A word is a root when it is command-shaped and the parser accepts `rdc <word>` as a command path start. */
export function isRootCommand(word) {
  if (!rootCache.has(word)) {
    const parsed = parseRdcCommand(`rdc ${word}`);
    const isCommand = parsed.reason !== 'unknown-command' && !parsed.rootOnly;
    rootCache.set(word, COMMAND_WORD_RE.test(word) && isCommand);
  }
  return rootCache.get(word);
}

let tree = null;
const commandTree = () => {
  tree ??= JSON.parse(fs.readFileSync(COMMAND_TREE_PATH, 'utf-8'));
  return tree;
};

/** True when the command path names a group: a node with subcommands of its own. */
export function isGroupCommand(commandPath) {
  let node = commandTree();
  for (const name of String(commandPath).split(' ')) {
    node = (node.subcommands ?? []).find((sub) => sub.name === name);
    if (!node) return false;
  }
  return (node.subcommands ?? []).length > 0;
}

/** Prose reports what the docs rule reports, plus extra words after a GROUP: that is an invented subcommand. Extra words after a leaf are prose. */
export function proseReportable(parsed, inlineReasons) {
  if (inlineReasons.has(parsed.reason)) return true;
  return parsed.reason === 'excess-positional-args' && isGroupCommand(parsed.commandPath);
}

let knownFlags = null;
function collectOptionNames(node, out) {
  for (const option of node.options ?? []) {
    for (const part of String(option.flags).split(',')) {
      const name = part.trim().split(/\s+/)[0];
      if (name) out.add(name);
    }
  }
  for (const sub of node.subcommands ?? []) collectOptionNames(sub, out);
}

/** True when the flag is a global option or an option of any command in the tree. */
export function isKnownFlag(flag) {
  if (!knownFlags) {
    knownFlags = new Set();
    collectOptionNames(commandTree(), knownFlags);
  }
  if (knownFlags.has(flag)) return true;
  // Framework-wide flags (--help-all, --output, --dry-run) are known to the parser only.
  return parseRdcCommand(`rdc ${flag}`).reason !== 'unknown-global-option';
}

function pushFlags(text, flags) {
  for (const m of text.matchAll(FLAG_RE)) flags.push(m[0]);
}

/** The commands and bare flags one prose string names. */
export function extractProse(value) {
  const commands = [];
  const flags = [];
  const outside = value.replace(CODE_SPAN_RE, (_, code, tick) => {
    const span = decodeEntities((code ?? tick).replace(HTML_TAG_RE, '')).trim();
    if (/^rdc\s/.test(span)) commands.push(span);
    else pushFlags(span, flags);
    return STOP;
  });
  let prose = decodeEntities(outside.replace(HTML_TAG_RE, STOP));
  const plain = [];
  for (const m of prose.matchAll(PLAIN_RDC_RE)) {
    const word = m[1];
    const cued = COMMAND_CUE_RE.test(prose.slice(0, m.index));
    if (!(isRootCommand(word) || (cued && COMMAND_WORD_RE.test(word)))) continue;
    const rest = prose.slice(m.index);
    const end = rest.search(PLAIN_END_RE);
    const text = (end === -1 ? rest : rest.slice(0, end)).trim();
    commands.push(text);
    plain.push(text);
  }
  for (const text of plain) prose = prose.replace(text, STOP);
  pushFlags(prose, flags);
  return { commands, flags };
}

function* stringValues(node, keyPath) {
  if (typeof node === 'string') yield { key: keyPath.join('.'), value: node };
  else if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) yield* stringValues(node[i], [...keyPath, String(i)]);
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) yield* stringValues(v, [...keyPath, k]);
  }
}

/** Every prose command and bare flag of a translation JSON text, with its line and key path. */
export function scanJsonProse(jsonText, file) {
  const commands = [];
  const flags = [];
  let cursor = 0;
  for (const { key, value } of stringValues(JSON.parse(jsonText), [])) {
    const at = jsonText.indexOf(JSON.stringify(value), cursor);
    if (at !== -1) cursor = at;
    const line = at === -1 ? 0 : jsonText.slice(0, at).split('\n').length;
    const found = extractProse(value);
    for (const text of found.commands) commands.push({ text, line, file, key });
    for (const flag of found.flags) flags.push({ flag, line, file, key });
  }
  return { commands, flags };
}
