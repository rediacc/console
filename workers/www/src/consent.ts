/**
 * POST /api/consent: keeps the visitor's answer to the consent window and, unless it is a full yes, removes the
 * cookies of the tools.
 *
 * The page sets and removes the same cookies itself. This handler exists for what a page cannot do: remove a cookie
 * that is HttpOnly, and set one that Safari keeps longer than the seven days it gives to cookies set by a script.
 * DELETE does the removal alone, for a yes that ran out.
 * Nothing is logged or stored here; the cookie on the visitor's device is the record.
 */
import {
  CONSENT_COOKIE,
  CONSENT_DAYS,
  isToolCookie,
  parseAnswer,
} from '../../../packages/www/src/utils/consent.js';

function removals(cookieHeader: string, hostname: string): string[] {
  const names = cookieHeader
    .split(';')
    .map((pair) => pair.split('=')[0].trim())
    .filter(isToolCookie);
  const domains = ['', `; Domain=${hostname}`, `; Domain=${hostname.replace(/^www\./, '')}`];
  return names.flatMap((name) =>
    domains.map((domain) => `${name}=; Path=/${domain}; Max-Age=0; Secure; SameSite=Lax`)
  );
}

export async function handleConsent(request: Request): Promise<Response> {
  const headers = new Headers({ 'cache-control': 'no-store' });
  const reply = (status: number) => new Response(null, { status, headers });
  if (request.method !== 'POST' && request.method !== 'DELETE') {
    headers.set('allow', 'POST, DELETE');
    return reply(405);
  }
  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) return reply(403);
  const removeTools = () => {
    for (const cookie of removals(request.headers.get('cookie') ?? '', url.hostname)) {
      headers.append('set-cookie', cookie);
    }
  };
  if (request.method === 'DELETE') {
    headers.append('set-cookie', `${CONSENT_COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`);
    removeTools();
    return reply(204);
  }
  const value = await request.text();
  const answer = parseAnswer(value);
  if (!answer) return reply(400);
  headers.append(
    'set-cookie',
    `${CONSENT_COOKIE}=${value}; Path=/; Max-Age=${CONSENT_DAYS * 86_400}; Secure; SameSite=Lax`
  );
  if (!answer.statistics || !answer.advertising) removeTools();
  return reply(204);
}
