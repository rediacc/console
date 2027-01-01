/**
 * The values of a sample chat's command line, read without the CLI contract (the constellation player reads them
 * in the browser, where the contract catalog cannot go). The command path comes from the run's own `pathKey`; a
 * test checks every sample chat's reading against scripts/lib/cli-reference-catalog.js `parseRdcCommand`, which
 * reads the same line with the contract (src/components/live/__tests__/command-args.test.ts).
 */

/** The flags of the sample chats' commands that take a value; any other flag is a switch. */
const VALUE_FLAGS: ReadonlySet<string> = new Set([
  '-m',
  '--machine',
  '--as',
  '--at',
  '--to',
  '--from',
  '--tag',
  '--datastore',
  '--config',
]);

export interface CommandArgs {
  /** The positionals after the command path, in order. */
  positionals: string[];
  /** Each value option by the flag as written (`-m`). */
  options: Partial<Record<string, string>>;
}

/**
 * The positionals and value options of `rdc <pathKey> ...`. Undefined when the line is not that command (a
 * different program, or a path that does not match), so a caller never labels a picture from the wrong command.
 */
export function commandArgs(commandLine: string, pathKey: string): CommandArgs | undefined {
  const tokens = commandLine.trim().split(/\s+/);
  const path = pathKey.trim().split(/\s+/);
  if (tokens[0] !== 'rdc') return undefined;
  if (path.some((word, i) => tokens[i + 1] !== word)) return undefined;
  const positionals: string[] = [];
  const options: Partial<Record<string, string>> = {};
  for (let i = path.length + 1; i < tokens.length; i++) {
    const token = tokens[i] as string;
    if (!token.startsWith('-')) {
      positionals.push(token);
      continue;
    }
    const eq = token.indexOf('=');
    if (eq > 0) options[token.slice(0, eq)] = token.slice(eq + 1);
    else if (VALUE_FLAGS.has(token) && i + 1 < tokens.length) {
      options[token] = tokens[i + 1] as string;
      i++;
    }
  }
  return { positionals, options };
}

/** A repo ref `name[:tag]@machine` as its name and machine. */
export function refParts(ref: string): { name: string; machine?: string } {
  const at = ref.lastIndexOf('@');
  if (at <= 0) return { name: ref };
  return { name: ref.slice(0, at), machine: ref.slice(at + 1) };
}

/**
 * The names a run picture may label, read from a command: the repo (`name` of the first `name@machine` ref, else
 * the first positional), its machine (`-m` or the ref's), the restored copy (`--as`), the source and target of a
 * move (`--from` or the ref's machine, `--to`), a fork's parent and name (`name:tag`) and a backup's artifact.
 * A name the command does not carry is left out.
 */
export function commandLabels(args: CommandArgs): Record<string, string> {
  const ref = args.positionals.find((p) => p.includes('@')) ?? args.positionals[0];
  const { name, machine: refMachine } = ref
    ? refParts(ref)
    : { name: undefined, machine: undefined };
  const o = args.options;
  const out: Record<string, string | undefined> = {
    repo: name,
    artifact: name,
    parent: name,
    fork: name && o['--tag'] ? `${name}:${o['--tag']}` : undefined,
    machine: o['-m'] ?? o['--machine'] ?? refMachine,
    as: o['--as'],
    source: o['--from'] ?? refMachine,
    target: o['--to'],
  };
  return Object.fromEntries(
    Object.entries(out).filter(
      (e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''
    )
  );
}
