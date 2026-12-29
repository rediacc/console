/** The arguments of this rdc itself. Behind `--` stands the text of a command, such as the words `repo exec` hands on. */
export function ownArgs(argv: string[] = process.argv): string[] {
  const end = argv.indexOf('--');
  return end === -1 ? argv : argv.slice(0, end);
}
