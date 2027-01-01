import fs from 'node:fs';
import path from 'node:path';

import { REPO_ROOT } from './repo-root.js';

// The English commands section of llms-full.txt and the per-command link list of llms.txt (PLAN-sma-command-knowledge CK17). Both are built from the CLI contract and the generated command cards (packages/ai-knowledge/generated/command-cards.generated.json, written by build-cards.ts); card prose is AI-facing and English only.

export const CONTRACT_PATH = path.join(
  REPO_ROOT,
  'packages/shared/src/cli-contract/data/contract.json'
);
export const CARDS_PATH = path.join(
  REPO_ROOT,
  'packages/ai-knowledge/generated/command-cards.generated.json'
);

/** Characters per token measured with the Gemma 4 12B tokenizer at worst (see AI_DESCRIPTION_MAX_CHARS in ai-knowledge). */
export const CHARS_PER_TOKEN = 3.43;
export const DEFAULT_BUDGET_TOKENS = 60000;

export function loadContract(file = CONTRACT_PATH) {
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

export function loadCards(file = CARDS_PATH) {
  return JSON.parse(fs.readFileSync(file, 'utf-8')).cards;
}

export function estimateTokens(text) {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

export function leavesOf(contract) {
  return contract.commands.filter((c) => !c.hasSubcommands);
}

function usageLine(cmd) {
  const args = cmd.positionals.map((p) => {
    const name = p.variadic ? `${p.name}...` : p.name;
    return p.required ? `<${name}>` : `[${name}]`;
  });
  return ['rdc', cmd.pathKey, ...args, ...(cmd.options.length > 0 ? ['[options]'] : [])].join(' ');
}

function optionLine(opt) {
  return `- \`${opt.flags}\`: ${opt.label}`;
}

function ruleLines(cmd) {
  const rules = Array.isArray(cmd.rules) ? cmd.rules : [];
  return rules.map(
    (r) => `- ${typeof r === 'string' ? r : (r.text ?? r.message ?? JSON.stringify(r))}`
  );
}

function commandBlock(cmd, card) {
  const lines = [`### rdc ${cmd.pathKey}`, ''];
  lines.push(card?.purpose ?? cmd.summary, '');
  lines.push('```bash', usageLine(cmd), '```', '');
  if (card) {
    lines.push('Use it for:', ...card.for.map((f) => `- ${f}`), '');
    if (card.notFor.length > 0) {
      lines.push(
        'Not for:',
        ...card.notFor.map((n) => `- ${n.when} Use \`rdc ${n.use}\` instead.`),
        ''
      );
    }
  }
  if (cmd.options.length > 0) lines.push('Options:', ...cmd.options.map(optionLine), '');
  const rules = ruleLines(cmd);
  if (rules.length > 0) lines.push('Rules:', ...rules, '');
  if (card) {
    const asked = card.questions.filter((_, i) => !card.heldOut.includes(i));
    if (asked.length > 0) lines.push('Questions it answers:', ...asked.map((q) => `- ${q}`), '');
  }
  return lines.join('\n');
}

/** Throws on a card that names no contract leaf, a section holding an unresolved `{{t:` placeholder, or one over the token budget. */
export function buildCommandsSection({ contract, cards, budgetTokens = DEFAULT_BUDGET_TOKENS }) {
  const leaves = leavesOf(contract);
  const known = new Set(leaves.map((c) => c.pathKey));
  for (const key of Object.keys(cards)) {
    if (!known.has(key)) throw new Error(`llms-commands: card "${key}" is no contract leaf`);
  }
  const body = leaves.map((cmd) => commandBlock(cmd, cards[cmd.pathKey])).join('\n');
  const section = `## Commands\n\nEvery leaf command of the rdc CLI, one block each.\n\n${body}`;
  const unresolved = section.indexOf('{{t:');
  if (unresolved !== -1) {
    throw new Error(
      `llms-commands: unresolved placeholder near "${section.slice(unresolved, unresolved + 40)}"`
    );
  }
  const tokens = estimateTokens(section);
  if (tokens > budgetTokens) {
    throw new Error(
      `llms-commands: the commands section is about ${tokens} tokens, over the budget of ${budgetTokens}`
    );
  }
  return section;
}

export function commandSlug(pathKey) {
  return pathKey.replace(/ /g, '-');
}

/** One line per leaf for llms.txt: a link to the command's page and the card's one-line purpose (the contract summary when it has no card). */
export function buildCommandLinkList({
  contract,
  cards,
  urlFor = (key) => `/en/docs/commands/${commandSlug(key)}`,
}) {
  const lines = leavesOf(contract).map((cmd) => {
    const text = cards[cmd.pathKey]?.aiDescription ?? cmd.summary;
    return `- [rdc ${cmd.pathKey}](${urlFor(cmd.pathKey)}): ${text}`;
  });
  return `## Commands\n\n${lines.join('\n')}\n`;
}
