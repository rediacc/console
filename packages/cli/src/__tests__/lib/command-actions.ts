/**
 * Which source each rdc command runs: the unit of the `.action(...)` callback it was registered with.
 *
 * The command tree is the real one (`createCli`), so an alias, a loop or a shared register function needs no rule here. While the tree is built, `Command.action` records the line it was called from, and that line names the unit. A command whose callback is not written or named at that line has no unit, which the caller must treat as an error.
 */
import { Command } from 'commander';
import { type AstNode, type CallGraph, lineAt, type Unit } from './call-graph.js';

function callerOf(stack: string, root: string): { file: string; line: number } | undefined {
  for (const text of stack.split('\n')) {
    const found = /(\/[^():]+\.ts):(\d+):\d+\)?$/.exec(text.trim());
    const file = found?.[1]?.startsWith(`${root}/`) ? found[1].slice(root.length + 1) : undefined;
    if (file && !file.includes('__tests__')) return { file, line: Number(found?.[2]) };
  }
  return undefined;
}

function unitAt(graph: CallGraph, file: string, line: number): Unit | undefined {
  const module = graph.modules.get(file);
  const action = module?.actions.find(({ start, end, unit }) => {
    const property = Number(unit.id.split('@')[1]);
    return (
      property === line ||
      (lineAt(module.source, start) <= line &&
        lineAt(module.source, end) >= line &&
        property >= line)
    );
  });
  if (!module || !action) return undefined;
  const handler = (action.call.arguments as AstNode[])[0];
  const named = handler?.type === 'Identifier' ? (handler.name as string) : undefined;
  return named && !graph.local(module, named) ? undefined : action.unit;
}

/** The action unit of each command that has one, by command path; undefined where the source could not be told. */
export function commandActions(
  graph: CallGraph,
  create: () => Command
): Map<string, Unit | undefined> {
  const own = Command.prototype.action;
  const seen: { command: Command; unit: Unit | undefined }[] = [];
  Command.prototype.action = function record(this: Command, fn: Parameters<typeof own>[0]) {
    const at = callerOf(new Error('at').stack ?? '', graph.root);
    seen.push({ command: this, unit: at && unitAt(graph, at.file, at.line) });
    return own.call(this, fn);
  };
  try {
    create();
  } finally {
    Command.prototype.action = own;
  }
  return new Map(
    seen.map(({ command, unit }) => {
      const words: string[] = [];
      for (let at: Command = command; at.parent; at = at.parent) words.unshift(at.name());
      return [words.join(' '), unit];
    })
  );
}
