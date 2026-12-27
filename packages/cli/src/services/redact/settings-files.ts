/**
 * The files of a repository that hold passwords and keys and little else. An assistant is not handed their text: a value
 * that stands alone, or under a name nobody knows, cannot be told from any other text.
 *
 * renet withholds the same files from a diff by a list of its own (private/renet/pkg/repodiff); a new name goes into both.
 */

/** Patterns of file names, in lower case; `*` stands for any text. */
const FILES = [
  ...['.env', '.env.*', '*.env', '.npmrc', '.netrc', '.pypirc', '.git-credentials'],
  ...['.htpasswd', 'id_rsa*', 'id_dsa*', 'id_ecdsa*', 'id_ed25519*', '*.pem', '*.key'],
  ...['*.p12', '*.pfx', '*.jks', '*.keystore', 'credentials', 'credentials.json'],
  ...['secrets.*', '*.secret', '*.secrets', 'service-account*.json', 'kubeconfig'],
  ...['.envrc', '.pgpass', '.my.cnf', 'acme.json', '*.kdbx', '*[._-]password'],
  ...['*[._-]password.txt', '.env-*', '*.env-*', 'password', 'passwords', 'password.txt'],
  ...['passwords.*', 'token', 'tokens', 'secret', '.vault_pass*', '.vault-pass*'],
  ...['.env_*', '*.env_*', 'secrets', '*[._-]token', '*[._-]token.txt'],
].map((name) => new RegExp(`^${name.replaceAll('.', '\\.').replaceAll('*', '.*')}$`));

/** Folders whose whole content is secret. */
const FOLDERS = new Set(['.ssh', '.gnupg', 'secrets', '.aws', '.kube', '.docker']);

/** What an editor or a person adds to the name of a copy: `.env~`, `server.key.bak`, `.env.old`. */
const COPY = /(?:~|\.(?:bak|backup|old|orig|save|swp|tmp|\d{1,8}))+$/;

/** A sample that ships with an app holds no value of anybody. */
const SAMPLE = /\.(?:example|sample|template|dist)$/;

/** Whether `path`, as somebody wrote it, names a file of passwords or keys. */
export function isSettingsFile(path: string): boolean {
  const parts: string[] = [];
  for (const part of path.trim().toLowerCase().split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '' && part !== '.') parts.push(part);
  }
  const file = parts.pop() ?? '';
  if (parts.some((folder) => FOLDERS.has(folder))) return true;
  const original = file.replace(COPY, '');
  return !SAMPLE.test(original) && FILES.some((name) => name.test(file) || name.test(original));
}

/** A field by the name of its option, however the caller spells it: `remote-file`, `remote_file` or `remoteFile`. */
export function fieldOf(params: Readonly<Record<string, unknown>>, option: string): unknown {
  const plain = (name: string) => name.replace(/[-_]/g, '').toLowerCase();
  return Object.entries(params).find(([name]) => plain(name) === plain(option))?.[1];
}

/**
 * The settings file whose text a call would print; undefined where it prints none. `repo diff` needs no rule here,
 * since the machine withholds such a file, and `repo cat --stat` prints a size and a date.
 */
export function settingsFileOf(
  pathKey: string,
  params: Readonly<Record<string, unknown>>
): string | undefined {
  if (pathKey !== 'repo cat' || params.stat === true) return undefined;
  const file = fieldOf(params, 'remote-file');
  return typeof file === 'string' && isSettingsFile(file) ? file : undefined;
}

/** The code of a read refused since the file holds secrets; nothing was read. */
export const SETTINGS_FILE = 'SETTINGS_FILE';

/** What an assistant is told in place of the file; `line` is the command for the person. */
export const settingsFileReason = (file: string, line: string): string =>
  `Nothing was read: ${file} is a file for passwords and keys, and its text is shown to the user only, never to an AI. Do not try another way to read it. Give the user this line for their terminal: ${line}`;
