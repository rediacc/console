/**
 * The line that tells the model who writes (shared ai/caller-facts.ts), beside the date on the newest message and never
 * stored with it. Its facts come from the account server with each message and are for explaining only.
 */
import { type AiCaller, isRediaccProfile, type Profile } from '@rediacc/shared/ai';

const ROLES: Record<AiCaller['role'], string> = {
  owner: 'an owner of the organization',
  admin: 'an admin of the organization',
  member: 'a member of the organization',
};

/** The facts this profile's provider may get: none for Rediacc AI while its text in force is not accepted. */
export function callerFor(
  caller: AiCaller | undefined,
  profile: Pick<Profile, 'baseURL' | 'preset'>
): AiCaller | undefined {
  if (!caller) return undefined;
  return isRediaccProfile(profile) && !caller.rediaccAi ? undefined : caller;
}

/** The language of the portal by its English name, or undefined for a code nobody knows. */
function languageName(code: string): string | undefined {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(code);
  } catch {
    return undefined;
  }
}

/** Who writes, in one or two sentences; empty when nothing is told. */
export function callerLine(caller: AiCaller | undefined, language?: string): string {
  if (!caller) return '';
  const { role, leadsTeam, names } = caller;
  const who = names?.person ? `The user, ${names.person},` : 'The user';
  const where = names?.organization ? ` (${names.organization})` : '';
  const leads = role === 'member' && leadsTeam ? ' and an admin of a team' : '';
  const teams = names && names.teams.length > 0 ? ` Their teams: ${names.teams.join(', ')}.` : '';
  const portal = language ? languageName(language) : undefined;
  const speaks = portal
    ? ` Answer in the language of the user's words; when they do not tell it, in ${portal}, the language of the portal.`
    : '';
  return `${who} is ${ROLES[role]}${where}${leads}.${teams}${speaks}`;
}
