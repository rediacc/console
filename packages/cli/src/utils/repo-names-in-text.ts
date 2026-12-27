/**
 * Names of repositories in a text of the machine. renet knows a repository by its GUID only, so its sentences carry GUIDs in
 * two roles: in prose, where a person wants the name, and in what is typed or opened, where only the GUID is right.
 */

const REPO_GUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/** What ends a command in a sentence: punctuation before a blank, a bracket, a new line. A dot in a path or an option ends none. */
const COMMAND_END = /[.,;:!?)]['"]?\s|[(\n]/g;

/** The words that begin a command, unless the next one shows a sentence about the program (`renet on m1 is too old`). */
const COMMAND_START =
  /\b(sudo|renet|rdc)\s+(?!(?:on|of|in|to|for|with|and|or|that|which|is|was|has|had|does|did|can|cannot|could|says|said|knows|keeps|left|predates)\b)(?=[a-z-])/g;

/** Commands of rdc where the id is more exact than the name: they mean one disk, or refuse a name that two entries have. */
const TAKES_ID = /^rdc\s+repo\s+(?:admin|delete|deleted|promote|undelete)\b/;

/** The value of an option stands here, `--name <guid>` or `--name=<guid>`. */
const AFTER_OPTION = /(?:^|\s)--?[a-z][\w-]*(?:=|\s+)['"]?$/i;

/** The command that the end of `before` is in: one of rdc takes names, any other one takes GUIDs. */
function commandAround(before: string): 'rdc' | 'other' | undefined {
  const from = [...before.matchAll(COMMAND_END)].at(-1);
  const clause = from ? before.slice(from.index + from[0].length) : before;
  const start = [...clause.matchAll(COMMAND_START)].at(-1);
  if (!start) return undefined;
  const command = clause.slice(start.index);
  // `rdc term connect m1 -c '...'` carries a command of the machine.
  const forMachine = /\s-c\s+['"]/.test(command);
  return start[1] === 'rdc' && !forMachine && !TAKES_ID.test(command) ? 'rdc' : 'other';
}

/** What a GUID is at its place in the text. */
function roleAt(text: string, at: number, length: number): 'prose' | 'rdc' | 'exact' {
  const before = text.slice(0, at);
  const after = text.slice(at + length);
  // A part of a path, a file or a unit: something touches it. A dot at the end of a sentence does not.
  if (/[/.-]$/.test(before) || /^(?:[/=-]|\.\w)/.test(after)) return 'exact';
  // The value of a field in JSON is data.
  if (/"\s*:\s*"$/.test(before)) return 'exact';
  const command = commandAround(before);
  if (command === 'rdc') return 'rdc';
  return command === 'other' || AFTER_OPTION.test(before) ? 'exact' : 'prose';
}

/**
 * The text with a name for every repository GUID that a person reads. A GUID in a path, in a command of the machine or behind
 * an option stays as it is, and so does one that rdc takes better than the name. Any other command of rdc takes the name, or the
 * bare GUID when there is none; `unnamed` says what a GUID
 * without a name reads as in prose.
 */
export function withRepoNames(
  text: string,
  nameOf: (guid: string) => string | undefined,
  unnamed: (guid: string) => string
): string {
  return text.replaceAll(REPO_GUID, (guid: string, at: number) => {
    const role = roleAt(text, at, guid.length);
    if (role === 'exact') return guid;
    return nameOf(guid.toLowerCase()) ?? (role === 'rdc' ? guid : unnamed(guid));
  });
}
