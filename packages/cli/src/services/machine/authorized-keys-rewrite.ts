/**
 * The one shell script that rewrites a machine's authorized_keys for a repo key.
 *
 * Appending to the file or emptying it in place does not survive a power cut: ext4 can keep the new length and lose the bytes, so the file ends in zeros, the next key is glued behind them and sshd refuses it (live 2026-12-24); a cut between the emptying and the write leaves nobody a key.
 */

import { randomBytes } from 'node:crypto';
import { shellQuote } from '../../utils/shell-quote.js';

/**
 * Lock the `.ssh` directory itself on descriptor 9, so no lock file is left there. renet takes the same lock (pkg/sshca). Best effort: `flock` is missing on some systems and refused on some network homes, and then only the comparison before the move stands.
 */
export function lockSshDirectory(dir: string): string {
  return `if command -v flock >/dev/null 2>&1 && exec 9<${dir}; then flock -w 30 9 || true; fi`;
}

/** Flush one file or directory; an older `sync` without arguments flushes everything. */
export const FLUSH_FUNCTION = 'flush() { sync "$1" 2>/dev/null || sync; }';

/** The name of the file `machine access push` uploads beside the keys file; the sweep below knows it by this shape. */
export const accessUploadName = () => `.authorized_keys.rdc-${randomBytes(8).toString('hex')}`;

const alnum = '[0-9A-Za-z]'.repeat(6);
const hex = '[0-9a-f]'.repeat(16);
/**
 * Remove what a power cut left of an earlier rewrite in the directories it is given: the directory `mktemp` makes below, and the file `machine access push` uploads (`accessUploadName`). Both writers sweep `.ssh` and the directory of the real file, which differ when authorized_keys is a symlink: the upload lies in the one, the rewrite works in the other. Each holds a copy of the public keys, and no trap runs when the power goes. Only these exact names, only a real directory or a real file (`find` follows no link), and only after an hour, so a rewrite that is under way keeps its own. Runs under the lock; a failure never stops the rewrite.
 */
export const SWEEP_FUNCTION = `sweep() { for s in "$@"; do [ -z "$s" ] || find "$s/." -maxdepth 1 \\( -type d -name '.authorized_keys.rdc-${alnum}' -o -type f -name '.authorized_keys.rdc-${hex}' \\) -mmin +60 -exec rm -rf {} + 2>/dev/null || true; done; }`;

export interface AuthorizedKeysEdit {
  /** An awk program that prints the new lines. It reads its values from `ENVIRON`, never from the program text. */
  awk: string;
  env: Record<string, string>;
  /** Make the directory and the file when they are missing; without it a missing file is left missing. */
  create: boolean;
}

/**
 * Read, edit, write beside, flush, compare, move, flush the directory.
 *
 * WHAT IS REPAIRED on the way: a run of zero bytes becomes one line end, so a whole key behind it is a line of its own again, and a last line without an end gets one. Nothing is judged and dropped: a cut line stays, sshd skips it, and a key somebody typed without a line end is a good key.
 *
 * WHAT STAYS: every other line byte for byte, and the file's owner, mode (less group and world write, which sshd refuses) and SELinux context. The new file is made inside the directory of the real file, so it carries that directory's context and the move is a rename.
 *
 * TWO WRITERS. The live file is compared with what was read right before the move, and read again when it changed, so a writer that takes no lock (ssh-copy-id, an editor) loses nothing either. What remains is the gap between that comparison and the rename.
 *
 * An edit that changes nothing writes nothing.
 */
export function buildAuthorizedKeysRewrite({ awk, env, create }: AuthorizedKeysEdit): string {
  const values = Object.entries(env).map(([name, value]) => `${name}=${shellQuote(value)}`);
  return [
    'set -e',
    'export LC_ALL=C',
    'fail() { echo "authorized_keys rewrite failed: $1; the file is unchanged" >&2; exit 1; }',
    FLUSH_FUNCTION,
    SWEEP_FUNCTION,
    // cksum is POSIX, so every machine has it; it tells two versions of one file apart, it proves nothing to an attacker.
    'sum() { cksum < "$1" || fail "cksum"; }',
    'd="$HOME/.ssh"',
    create ? 'mkdir -p "$d"; chmod 700 "$d"' : '[ -e "$d/authorized_keys" ] || exit 0',
    lockSshDirectory('"$d"'),
    // The real file: a rename over a symlink would replace the link and leave its target behind.
    'f=$(readlink -f "$d/authorized_keys")',
    'sweep "$d" "${f%/*}"',
    't=$(mktemp -d "${f%/*}/.authorized_keys.rdc-XXXXXX") || fail "no temporary directory"',
    `trap 'rm -rf "$t"' EXIT`,
    'tries=0',
    'while :; do',
    '  tries=$((tries + 1)); [ "$tries" -le 10 ] || fail "it keeps changing"',
    '  if [ -e "$f" ]; then cat "$f" > "$t/seen" || fail "cannot read it"; else : > "$t/seen"; fi',
    // Two steps: only the zeros are squeezed, never the blank lines somebody put there.
    `  tr -s '\\000' < "$t/seen" > "$t/squeezed" || fail "tr"`,
    `  tr '\\000' '\\n' < "$t/squeezed" > "$t/lines" || fail "tr"`,
    `  ${values.join(' ')} awk ${shellQuote(awk)} "$t/lines" > "$t/new" || fail "awk"`,
    '  if [ -e "$f" ]; then',
    '    seen=$(sum "$t/seen"); new=$(sum "$t/new")',
    '    [ "$new" != "$seen" ] || exit 0',
    '    chown --reference="$f" "$t/new" 2>/dev/null || true',
    '    chmod --reference="$f" "$t/new" 2>/dev/null || chmod 600 "$t/new"',
    '    chmod u+rw,go-w "$t/new"',
    '    chcon --reference="$f" "$t/new" 2>/dev/null || true',
    '  else',
    '    seen=$(sum "$t/seen")',
    '    chmod 600 "$t/new"',
    '  fi',
    '  flush "$t/new"',
    '  if [ -e "$f" ]; then live=$(sum "$f"); [ "$live" = "$seen" ] || continue; else [ ! -s "$t/seen" ] || continue; fi',
    '  mv -f "$t/new" "$f" || fail "mv"',
    '  flush "${f%/*}"',
    '  exit 0',
    'done',
  ].join('\n');
}
