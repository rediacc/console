import type { Profile } from '@rediacc/shared/ai';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';

/**
 * An address in an error text can carry what opens it: a name and password in front of the host, a key behind the question
 * mark. The profile's own key goes with {@link withoutProfileSecrets}; this leaves the address, since it is what a person can act on.
 */
export function withoutUrlSecrets(text: string): string {
  return text
    .replace(/(https?:\/\/)[^\s/@?#]*@/gi, '$1')
    .replace(/(https?:\/\/[^\s?#"']*)\?[^\s"']*/gi, '$1');
}

/** An error text of a provider without what the profile sends it: some answer a refused key by quoting it. */
export function withoutProfileSecrets(
  text: string,
  { key, headers }: Pick<Profile, 'key' | 'headers'>
): string {
  const sent = [key, ...Object.values(headers ?? {})].filter((value) => value !== undefined);
  const told = sent
    .filter((value) => value !== '')
    .reduce((out, value) => out.replaceAll(value, '[redacted]'), text);
  return withoutUrlSecrets(told);
}

/** An event of a turn as it may leave: only the error of a provider can hold what the profile sent it. */
export const keylessEvent = (event: AiEvent, profile: Profile): AiEvent =>
  event.type === 'error'
    ? { ...event, message: withoutProfileSecrets(event.message, profile) }
    : event;
