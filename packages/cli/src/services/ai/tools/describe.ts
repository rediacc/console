/** The read-only `describe_command` tool: the CLI contract's `--help` text, served from the bundled contract. */

import { CLI_CONTRACT, type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import { tool } from 'ai';
import { z } from 'zod';

/** The read-only tool that serves the CLI contract's `--help` text (R19 of PLAN-ui-findings-docs-proof). */
export const DESCRIBE_COMMAND_TOOL = 'describe_command';

/** The tool reads the bundled contract and runs nothing, so it carries the severity of a read. */
export const DESCRIBE_COMMAND_SEVERITY = 'none' as const;

const DESCRIBE_COMMAND_DESCRIPTION =
  'Returns the `--help` text of a CLI command or command group from the CLI contract: usage, options, examples and the group line. For a group it lists the commands under it; for an unknown path it names the nearest group, otherwise it lists every group. Runs nothing and reads no machine.';

const DescribeCommandInputSchema = z.strictObject({ path: z.string().min(1).max(200) });

/** What `describe_command` answers: the kind of path it found and its help text. */
export interface DescribeAnswer {
  status: 'ok';
  kind: 'command' | 'group' | 'unknown';
  /** The normalized path asked for (without the leading `rdc`). */
  path: string;
  /** The help text the model reads. */
  text: string;
}

const pathTokens = (path: string): string[] =>
  path
    .trim()
    .split(/\s+/)
    .filter((token) => token !== '');

/** The usage line of a command: `rdc <path> <required> [optional] [options]`. */
function usageOf(command: ContractCommand): string {
  const positionals = command.positionals.map((p) => {
    const name = `${p.name}${p.variadic ? '...' : ''}`;
    return p.required ? `<${name}>` : `[${name}]`;
  });
  const options = command.options.length > 0 ? ['[options]'] : [];
  return ['rdc', ...command.path, ...positionals, ...options].join(' ');
}

/** The group line of a top-level group: its short form and the longer form. */
function groupLineOf(name: string): string {
  const group = CLI_CONTRACT.groups.find((g) => g.name === name);
  return group ? `${group.groupDescriptionShort}\n${group.groupDescription}` : '';
}

/** A titled block of indented lines; empty when there are none. */
function section(title: string, rows: string[]): string[] {
  return rows.length > 0 ? ['', `${title}:`, ...rows.map((row) => `  ${row}`)] : [];
}

function commandText(command: ContractCommand): string {
  const group = groupLineOf(command.path[0]);
  return [
    usageOf(command),
    '',
    command.summary,
    command.label,
    ...section(
      'Arguments',
      command.positionals.map((p) => `${p.name}  ${p.label}`)
    ),
    ...section(
      'Options',
      command.options.map((o) => `${o.flags}  ${o.label}`)
    ),
    ...section(
      'Examples',
      (command.examples ?? []).map((e) => `${e.command}  (${e.label})`)
    ),
    ...(group ? ['', `Group ${command.path[0]}: ${group}`] : []),
  ].join('\n');
}

/** The commands under a path prefix, each with its summary. */
function childrenOf(prefix: string[]): ContractCommand[] {
  const key = `${prefix.join(' ')} `;
  return CLI_CONTRACT.commands.filter((c) => c.pathKey.startsWith(key));
}

function groupText(prefix: string[], children: ContractCommand[]): string {
  const lines: string[] = [];
  const line = groupLineOf(prefix[0]);
  if (line) lines.push(line, '');
  lines.push(`Commands under rdc ${prefix.join(' ')}:`);
  for (const c of children) lines.push(`  ${usageOf(c)}  ${c.summary}`);
  return lines.join('\n');
}

/** Edit distance, for the nearest group of a misspelt first word. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/** The longest leading part of the path that has commands under it, else the closest group name. */
function nearestPrefix(tokens: string[]): string[] | undefined {
  for (let n = tokens.length; n >= 1; n--) {
    const prefix = tokens.slice(0, n);
    if (childrenOf(prefix).length > 0) return prefix;
  }
  const first = tokens[0]?.toLowerCase() ?? '';
  const ranked = CLI_CONTRACT.groups
    .map((g) => ({ name: g.name, d: distance(first, g.name) }))
    .sort((a, b) => a.d - b.d);
  const best = ranked[0];
  return best && best.d <= Math.max(2, Math.floor(first.length / 3)) ? [best.name] : undefined;
}

/**
 * The `--help` text of a command or group path, read from the bundled CLI contract: a command's
 * usage, options and examples with its group line, a group's line with its commands, or, for an
 * unknown path, the nearest group (else the list of groups).
 */
export function describeCommand(path: string): DescribeAnswer {
  const tokens = pathTokens(path);
  if (tokens[0] === 'rdc') tokens.shift();
  const key = tokens.join(' ');
  const command = getCommand(key);
  if (command) return { status: 'ok', kind: 'command', path: key, text: commandText(command) };
  const children = tokens.length > 0 ? childrenOf(tokens) : [];
  if (children.length > 0) {
    return { status: 'ok', kind: 'group', path: key, text: groupText(tokens, children) };
  }
  const nearest = tokens.length > 0 ? nearestPrefix(tokens) : undefined;
  const nearestChildren = nearest ? childrenOf(nearest) : [];
  if (nearest && nearestChildren.length > 0) {
    const lead = `There is no "rdc ${key}" command. The nearest group is "${nearest.join(' ')}".`;
    return {
      status: 'ok',
      kind: 'unknown',
      path: key,
      text: `${lead}\n\n${groupText(nearest, nearestChildren)}`,
    };
  }
  const groups = CLI_CONTRACT.groups.map((g) => `  ${g.name}  ${g.groupDescriptionShort}`);
  return {
    status: 'ok',
    kind: 'unknown',
    path: key,
    text: `There is no "rdc ${key}" command or group. The groups are:\n${groups.join('\n')}`,
  };
}

/** The AI SDK tool serving {@link describeCommand}; it runs no command and needs no policy decision. */
export function describeCommandTool() {
  return tool({
    description: DESCRIBE_COMMAND_DESCRIPTION,
    inputSchema: DescribeCommandInputSchema,
    execute: ({ path }) => Promise.resolve(describeCommand(path)),
  });
}
