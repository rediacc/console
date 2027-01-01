/**
 * A refusal for a network that the environment of a hub user has. An older renet says in it who the user is, in its sentence and in its
 * line of JSON, and where the files of the environment are. That is left out of everything that rdc shows or hands on.
 */

const IN_WORDS = /(\bholder: hub-user)\s[^,\n]*, datastore [^)\n]*/g;
/** The line can lie in another JSON text, which puts a backslash before each quotation mark. */
const IN_DATA =
  /(\\*"kind\\*":\s*\\*"hub-user\\*",\s*\\*"name\\*":\s*\\*")[^"\\\n]*(\\*",\s*\\*"datastore\\*":\s*\\*")[^"\\\n]*/g;

export function withoutHubUser(text: string): string {
  if (!text.includes('hub-user')) return text;
  return text.replaceAll(IN_WORDS, '$1').replaceAll(IN_DATA, '$1$2');
}
