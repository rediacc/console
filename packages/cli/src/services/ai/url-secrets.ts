/**
 * An address in an error text can carry what opens it: a name and password in front of the host, a key behind the question
 * mark. The profile's own key is cut out elsewhere; this leaves the address, since it is what a person can act on.
 */
export function withoutUrlSecrets(text: string): string {
  return text
    .replace(/(https?:\/\/)[^\s/@?#]*@/gi, '$1')
    .replace(/(https?:\/\/[^\s?#"']*)\?[^\s"']*/gi, '$1');
}
