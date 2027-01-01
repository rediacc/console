/** What the gates over a range of commits share: their arguments, the commit they compare with, and its files. */
import { execFileSync } from 'node:child_process';

/** The output of git in a repository, or null when git fails. */
export function gitIn(root: string, args: readonly string[]): string | null {
  try {
    return execFileSync('git', ['-C', root, ...args], {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

/** Reads the files under a folder as they were in a commit. */
export const readAt =
  (root: string, commit: string) =>
  (file: string): string | null =>
    gitIn(root, ['show', `${commit}:./${file}`]);

/** The first ref that names a commit: the one that was asked for, or else origin/main, or else HEAD. Null when there is none, and then the gate refuses to run. */
export function resolveBase(root: string, explicit: string | null): string | null {
  const candidates = explicit ? [explicit] : ['origin/main', 'HEAD'];
  for (const ref of candidates) {
    try {
      execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
        cwd: root,
        stdio: 'ignore',
      });
      return ref;
    } catch {
      /* try the next candidate */
    }
  }
  return null;
}

export interface RangeArgs {
  base: string | null;
  /** The other flags that were given. */
  flags: Set<string>;
}

/**
 * Reads `--base <ref>`, `--selftest` and the flags a gate knows besides. The selftest runs at once, and the gate goes on
 * after it. A number is an exit code: 1 for a failed selftest, 2 for a wrong argument.
 */
export function rangeArgs(
  argv: readonly string[],
  selftest: () => number,
  known: readonly string[] = []
): RangeArgs | number {
  const out: RangeArgs = { base: null, flags: new Set() };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg === '--base') {
      out.base = argv[++i] ?? null;
      if (out.base === null) {
        process.stderr.write('--base needs a ref\n');
        return 2;
      }
    } else if (arg === '--selftest') {
      const rc = selftest();
      if (rc !== 0) return rc;
    } else if (known.includes(arg)) out.flags.add(arg);
    else {
      process.stderr.write(`unknown argument: ${arg}\n`);
      return 2;
    }
  }
  return out;
}
