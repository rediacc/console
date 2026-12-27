/**
 * The forms besides `KEY=value` in which programs, settings files and logs write a secret beside its name: an entry
 * of an array or a map, a constant, an XML element, a name and a value apart, a sentence, SQL, a command line.
 *
 * Every pattern bounds what it reads between a name and its value, so a long text costs a pass and not a pass for
 * each start.
 */
import {
  type Candidate,
  holdsSecrets,
  isKeptValue,
  keyNamesSecret,
  PRIORITY_CONTEXT,
} from './rules.js';

const NAME = String.raw`[A-Za-z_][A-Za-z0-9_.-]{0,127}`;
/** A quoted text up to its own closing quote: an escaped quote inside belongs to it. */
const QUOTED = String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'`;

/** A form whose match names the secret in the group `name`, or whose very shape says that `value` is one. */
interface WrittenForm {
  pattern: RegExp;
  /** A further test for the value of a form that names a secret by a word of a sentence. */
  accept?: (value: string) => boolean;
}

const form = (source: string, flags = 'dg'): WrittenForm => ({
  pattern: new RegExp(source, flags),
});

/** What stands behind a word such as "token" and is none: a date, an address, a file, a variable's name, a remark. */
const PROSE =
  /^\d{4}-\d{2}-\d{2}|:\/\/|^[\w.-]+\.[a-z]{2,4}(?::\d+)?$|^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$|^[(<[{`]/;

/** The name of a container or a version: `nextcloud-db-1`, `v1.2.3beta`. */
const NAMED_THING = /^[a-z]+(?:[-_][a-z]+)*[-_]\d{1,3}$|^v?\d+(?:\.\d+)+[a-z0-9.-]*$/;

/** Whether a word of a sentence was generated and not written: letters and digits, and none of {@link PROSE}. */
const looksGenerated = (value: string) =>
  /^(?=.*\d)(?=.*[A-Za-z]).{8,}$/.test(value) && !PROSE.test(value) && !NAMED_THING.test(value);

const FORMS: readonly WrittenForm[] = [
  // 'dbpassword' => 'x', :password => "x", password := "x"
  form(`(?:["':])?\\b(?<name>${NAME})["']?[ \\t]*(?:=>|:=)[ \\t]*(?<value>${QUOTED})`),
  // settings['db_password'] = 'x'
  form(`\\[["'](?<name>${NAME})["']\\][ \\t]*=[ \\t]*(?<value>${QUOTED}|[^\\s"',;]+)`),
  // define('DB_PASSWORD', 'x'), config.set("password", "x")
  form(`\\w[ \\t]{0,8}\\([ \\t]{0,8}["'](?<name>${NAME})["'][ \\t]*,[ \\t]*(?<value>${QUOTED})`),
  // "password": "x" with an escaped inner quote
  form(`["'](?<name>${NAME})["'][ \\t]*[:=][ \\t]*(?<value>${QUOTED})`),
  // {\"password\":\"x\"}, JSON inside a JSON text; the value ends at a quote escaped as often as its first one
  form(
    `(?<!\\\\)\\\\{1,7}["'](?<name>${NAME})\\\\{1,7}["'][ \\t]*[:=][ \\t]*(?<esc>\\\\{1,7})"(?<value>(?:(?!(?<!\\\\)\\k<esc>")[^\\n])*)`
  ),
  // <password>x</password>
  form(
    `<(?:[\\w-]{1,64}:)?(?!key>)(?<name>${NAME})(?:\\s[^<>]{0,300})?>(?<value>[^<>\\n]+)</`,
    'dgi'
  ),
  // name: DB_PASSWORD, then value: x, in YAML, JSON and XML
  form(
    `\\b(?:name|key)["']?[ \\t]*[:=][ \\t]*["']?(?<name>${NAME})["']?,?\\s{1,64}["']?value["']?[ \\t]*[:=][ \\t]*(?<value>${QUOTED}|[^\\s"',;]+)`,
    'dgi'
  ),
  // password x, password is x, password for user admin set to x
  {
    ...form(
      `\\b(?:password|passwd|passphrase|passcode|secret|token)(?:[ \\t]+for(?:[ \\t]+user)?[ \\t]+[^\\s]{1,64})?(?:[ \\t]+(?:is|was|now|set|to|as)){0,3}[ \\t]+(?<value>[^\\s"',;)]*[^\\s"',;).])`,
      'dgi'
    ),
    accept: looksGenerated,
  },
  // PASSWORD=ab,c&d in a settings file: the value goes on to the end of the word
  form(
    `^[ \\t]*(?:export[ \\t]+)?(?<name>[A-Z][A-Z0-9_]{0,127})=(?<value>[^\\s"'\\\\[{]\\S*)`,
    'dgm'
  ),
  // password: | and the value on the lines below
  form(
    `^(?<pad>[ \\t]{0,64})(?:- )?["']?(?<name>${NAME})["']?:[ \\t]*[|>][+-]?[ \\t]*\\r?\\n(?<value>(?:\\k<pad>[ \\t]+\\S[^\\n]*(?:\\n|$)){1,200})`,
    'dgm'
  ),
  // ["DB_PASSWORD", "x"]
  form(
    `\\[\\s{0,16}"(?<name>${NAME})"\\s{0,16},\\s{0,16}(?<value>"(?:\\\\.|[^"\\\\\\n])*")\\s{0,16}\\]`
  ),
  // with password 'x', PASSWORD 'x' of SQL
  form(
    `\\b(?:password|passwd|passphrase|passcode)(?:[ \\t]+(?:is|was|now|set|to|as)){0,3}[ \\t]+(?<value>"[^\\s"]{4,}"|'[^\\s']{4,}')`,
    'dgi'
  ),
  form(`\\bidentified[ \\t]+by[ \\t]+(?<value>${QUOTED})`, 'dgi'),
  form(
    `\\b(?:mysql|mysqldump|mysqladmin|mariadb|mariadb-dump|mariadb-admin)\\b(?:[ \\t]+(?!-p)[^\\s|;]+){0,24}[ \\t]+-p(?<value>${QUOTED}|[^\\s"'|;]+)`
  ),
  form(
    `\\b(?:(?:docker|podman|helm registry)[ \\t]+login|mongosh?|mongodump|mongorestore)\\b(?:[ \\t]+(?!-p)[^\\s|;]+){0,24}[ \\t]+-p[ \\t]*(?<value>${QUOTED}|[^\\s"'|;]+)`
  ),
  form(`\\bsshpass[ \\t]+-p[ \\t]*(?<value>${QUOTED}|[^\\s"'|;]+)`),
  form(
    `\\bcurl\\b(?:[ \\t]+(?!-u|--user)[^\\s|;]+){0,24}[ \\t]+(?:-u|--user)[ \\t=]*["']?[^\\s:"']{1,128}:(?<value>[^\\s"']+)`
  ),
  form(
    `\\bredis-cli\\b(?:[ \\t]+(?!-a\\b)[^\\s|;]+){0,24}[ \\t]+-a[ \\t]+(?<value>${QUOTED}|[^\\s"'|;]+)`
  ),
];

/** Whether a value under `name` (or named by the form itself) is a secret and not a word about one. */
function isSecret(
  value: string,
  name: string | undefined,
  secretNames: ReadonlySet<string>
): boolean {
  if (value.trim() === '' || isKeptValue(value, secretNames, name)) return false;
  if (name === undefined) return true;
  // "key" names a column or a cache entry as often as a secret; those are plain words.
  if (
    !holdsSecrets(name) &&
    /^[a-z_-]{1,24}$/i.test(value) &&
    !secretNames.has(name.toLowerCase())
  ) {
    return false;
  }
  return keyNamesSecret(name, value, secretNames);
}

function candidateOf(
  { accept }: WrittenForm,
  match: RegExpExecArray,
  secretNames: ReadonlySet<string>
): Candidate | null {
  const raw = match.groups?.value;
  const at = match.indices?.groups?.value;
  if (!raw || !at) return null;
  const quoted = /^(["']).*\1$/s.test(raw) && raw.length > 1;
  const value = quoted ? raw.slice(1, -1) : raw;
  if (!isSecret(value, match.groups?.name, secretNames)) return null;
  if (accept && !accept(raw)) return null;
  const start = at[0] + (quoted ? 1 : 0);
  return { start, end: start + value.length, label: 'key-value', priority: PRIORITY_CONTEXT };
}

/** Every secret `text` holds in one of the forms above. */
export function writtenFormCandidates(text: string, secretNames: ReadonlySet<string>): Candidate[] {
  return FORMS.flatMap((one) =>
    [...text.matchAll(one.pattern)]
      .map((match) => candidateOf(one, match, secretNames))
      .filter((c): c is Candidate => c !== null)
  );
}
