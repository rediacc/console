/**
 * The places of the portal the chat may point at: a FIXED list of our own pages, each with the everyday words people use
 * for it. The chat's search finds a place by them, the model writes its link into the answer, and the page draws a button
 * for a link that is on this list and for no other. So neither the model nor a text it read can send anybody to an
 * address of its own, and nothing opens before the person clicks.
 *
 * Who may open a place is not said here: the portal's navigation knows (`requires` in the web's nav-config.ts), and a test
 * there holds this list against it, so a renamed or a new settings page turns it red.
 */
export interface PortalPlace {
  /**
   * The address, without the origin; `#spot` behind it names one card of the page, which carries it as `data-spot` and is
   * framed for a moment when the page opens on it.
   */
  path: string;
  /** The way there as a person reads it, in English. */
  name: string;
  /** What people call what they look for, in English: the search is asked in English words. */
  words: string;
}

/**
 * The card of open security points. The page draws it in the chat itself, from the checklist the signed-in person may read:
 * the model learns that it was shown and nothing of what is on it (operator ruling of 2026-12-26).
 */
export const SAFETY_TIPS_PATH = '/account/org-security#tips';

const settings = (slug: string, name: string, words: string): PortalPlace => ({
  path: `/account/settings/${slug}`,
  name: `Settings > ${name}`,
  words,
});

export const PORTAL_PLACES: readonly PortalPlace[] = [
  settings(
    'account',
    'Account > Profile',
    'my name, email address, copy of my data, delete my account'
  ),
  settings('account/security', 'Account > Security', 'security of my account, latest activity'),
  settings(
    'account/security#two-factor',
    'Account > Security > Two-factor authentication',
    'turn on two-factor authentication 2fa authenticator app, backup codes'
  ),
  settings('account/security#password', 'Account > Security > Password', 'change my password'),
  settings(
    'account/security#sessions',
    'Account > Security > Sign-ins',
    'active sessions, sign out log out other devices, where am I signed in'
  ),
  settings(
    'account/preferences',
    'Account > Preferences',
    'theme dark light, look of the portal, voice'
  ),
  settings(
    'notifications',
    'Notifications',
    'email notifications emails alerts, switch off turn off mails, push'
  ),
  settings('language', 'Language', 'change the language of the portal, German, Turkish, Spanish'),
  settings(
    'organization',
    'Organization',
    'organization settings, security advisories, team checks, machine key, usage data'
  ),
  settings('usage', 'Usage', 'how much we use, limits, overview of usage'),
  settings(
    'machine-slots',
    'Usage > Machines in your plan',
    'machine slots, machines of the plan, remove a machine from the plan'
  ),
  settings('backup-storage', 'Usage > Storage', 'backup storage space, how much storage is used'),
  settings(
    'ai-credits',
    'Usage > AI',
    'AI credits left, buy AI credits, AI balance, Rediacc AI, consent'
  ),
  settings('eval-licenses', 'Usage > Test licenses', 'test license, trial, evaluation'),
  settings(
    'plan',
    'Plan',
    'subscription, change upgrade downgrade cancel the plan, Business, Enterprise, billing, payment, price'
  ),
  settings('invoices', 'Invoices', 'invoice, bill, receipt, payment history, tax'),
  settings(
    'members#invite',
    'Members > Invite',
    'invite a colleague, add a new member, second admin, add an admin'
  ),
  settings(
    'members',
    'Members',
    'who is a member, owner, roles, change a role, remove a person user, teams'
  ),
  settings(
    'permissions',
    'Permissions',
    'policy, who may change original repositories, allow, deny, AI modes'
  ),
  settings(
    'ai-providers',
    'AI providers',
    'own AI provider key, model, Anthropic, OpenAI, DeepSeek, endpoint'
  ),
  settings(
    'ai-providers#ai-names',
    'AI providers > Tell the AI names',
    'does the AI know my name, tell the AI our names, what the AI is told about me'
  ),
  settings('tokens', 'Tokens', 'create an API token, build server, scopes'),
  settings('certificates', 'Certificates', 'delegation certificate, on-premise server'),
  settings('vault', 'Vault', 'config storage, unlock key, recovery kit, erase an old value, lock'),
  settings(
    'vault/members',
    'Vault > Vault members',
    'who can open the vault, give a member access to the vault'
  ),
  settings(
    'vault/machine-secrets',
    'Vault > Machine secrets',
    'machine secret, device of a colleague'
  ),
  settings(
    'agents',
    'Agents',
    'connect another AI app, Claude, Cursor, ChatGPT, MCP, connected apps, withdraw'
  ),
  {
    path: '/account/org-security',
    name: 'Org security',
    words:
      'security of the organization, security level, security checklist, safer, compliance export',
  },
  {
    path: SAFETY_TIPS_PATH,
    name: 'Safety tips',
    words:
      'what would make us safer, make my account safer more secure, better security of the organization, recommend security, first thing to do to be safer, only one admin, is that a problem, risks',
  },
  {
    path: '/account/org-security#two-factor',
    name: 'Org security > Two-factor authentication',
    words: 'require two-factor authentication 2fa for everybody all members',
  },
  {
    path: '/account/org-security#session',
    name: 'Org security > Session limits',
    words: 'session time idle limit for everybody all members, sign out after',
  },
  {
    path: '/account/org-security#terminal',
    name: 'Org security > Passkey in the terminal',
    words:
      'passkey question of rdc, terminal, command line asks for a passkey, turn it off, script stops',
  },
  {
    path: '/account/org-security#invite-domains',
    name: 'Org security > Invite domains',
    words: 'which email domains may be invited',
  },
  {
    path: '/account/config-storage/keys',
    name: 'Settings > Vault > Key slots',
    words:
      'add a passkey, for signing in too, new recovery kit, change rotate the vault key, unlock key, security key',
  },
  { path: '/account/machines', name: 'Machines', words: 'list of my machines, servers' },
  {
    path: '/account/console/repositories',
    name: 'Console > Repositories',
    words: 'list of repositories, apps',
  },
  {
    path: '/account/console/strategies',
    name: 'Console > Backup strategies',
    words: 'backup plan schedule strategies',
  },
  {
    path: '/account/console/runs',
    name: 'Runs',
    words: 'what ran, history of commands, running jobs',
  },
  { path: '/account/console/audit', name: 'Audit', words: 'who did what, audit log, activity log' },
];

const PLACES_BY_PATH = new Map(PORTAL_PLACES.map((place) => [place.path, place]));

/** The place behind a link of an answer, or undefined: only an address of the list, exactly, without a query or a mark. */
export function portalPlaceOf(href: string | undefined): PortalPlace | undefined {
  return href === undefined ? undefined : PLACES_BY_PATH.get(href);
}

/** An address of the list in its two parts: the page to open, and the card on it to mark. */
export function pageAndSpot(path: string): { page: string; spot?: string } {
  const [page = path, spot] = path.split('#');
  return spot ? { page, spot } : { page };
}
