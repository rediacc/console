/**
 * The dedicated-command detector (PLAN-sma-guardrails GR15, rulings R18, R19).
 *
 * A free-form shell command that only wraps a read with a dedicated rdc
 * command is refused, naming that command: file readers name `rdc repo cat`,
 * container log readers `rdc repo logs`, and the listings with a typed read
 * `rdc machine status`. Commands without a dedicated equivalent (a DB console,
 * an application's own upgrade tool) are left to the R17 allow-list.
 *
 * The detector normalises before it matches, so a spelling cannot hide the
 * program: quotes and backslash escapes, ANSI-C strings, brace expansion and
 * `$IFS`, env and command prefixes (env, sudo, nice, timeout, xargs, find
 * -exec, watch, busybox), absolute and globbed program paths, shell wrappers
 * (`sh -c`, `eval`, `su -c`, here-documents and here-strings), command and
 * process substitution, variables, `set --`, aliases and functions, text piped
 * to a shell after echo, printf, base64, xxd, rev or tr, and interpreter
 * one-liners that open a file or run a shell string. Reads through redirects
 * count too: `< file`, descriptors opened with `exec N<file`, a redirect onto a
 * group, subshell or print-only `while read` loop, and paths reached through
 * `cd`, /proc/self/cwd, /dev/fd/N or a copy, move or link made earlier in the
 * same command. Input it cannot reduce
 * (an unknown variable as the program, a script file, a download piped to a
 * shell, an unreadable token) is `opaque`: never refused on a guess, and never
 * read-only (`classifyShellCommand` makes it read-write).
 *
 * File reads name `rdc repo cat` only for paths inside the repository: a
 * relative path, or one under the repository mount. A host path such as
 * `/etc/os-release`, a pseudo file under /dev, /proc or /sys, or a home path has
 * no dedicated equivalent and is allowed here. Inside a container
 * (`context: 'container'`, and the inner command of `docker exec`) the files
 * are the container's, so file readers are not refused there.
 */

export { classifyShellCommand, detectDedicated } from './dedicated/dispatch.js';
export type {
  DedicatedContext,
  DedicatedOptions,
  DedicatedVerdict,
  ShellClassification,
} from './dedicated/state.js';
