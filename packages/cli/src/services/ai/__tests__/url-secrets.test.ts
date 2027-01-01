/** What opens an address stays out of an error text; the address itself is told. */
import type { Profile } from '@rediacc/shared/ai';
import { WK_OPENAI_API_BASE } from '@rediacc/shared/config/well-known.generated';
import { expect, it } from 'vitest';
import { transcription } from '../../serve/ai-transcribe-route.js';
import { withoutProfileSecrets, withoutUrlSecrets } from '../url-secrets.js';

it.each([
  ['no route to https://user:pw@host.test:8443/v1', 'no route to https://host.test:8443/v1'],
  ['GET http://host.test/v1?key=abc&x=1 failed', 'GET http://host.test/v1 failed'],
  ['"https://token@host.test/v1?a=b"', '"https://host.test/v1"'],
  // Controls: an address without a secret, a mail address and a question stay as they are.
  ['no route to https://host.test/v1', 'no route to https://host.test/v1'],
  ['write to help@host.test, will you?', 'write to help@host.test, will you?'],
  ['https://host.test/@scope/name', 'https://host.test/@scope/name'],
])('%s', (text, told) => {
  expect(withoutUrlSecrets(text)).toBe(told);
});

it('cuts out the key and the header values of the profile, also from what the runtime says of a bad header', () => {
  const profile = { key: 'sk-one\nsk-two', headers: { 'x-gateway': 'gw-token-1', 'x-empty': '' } };
  let said = '';
  try {
    new Headers().set('x-api-key', profile.key);
  } catch (error) {
    said = String(error);
  }
  // Control: the runtime does quote the value.
  expect(said).toContain('sk-two');
  const told = withoutProfileSecrets(`${said} at https://u:p@host.test, gw-token-1`, profile);
  expect(told).not.toMatch(/sk-one|sk-two|gw-token|u:p/);
  expect(told).toContain('invalid header value');
});

it('a transcription that is refused repeats no key', async () => {
  const profile = {
    ...{ format: 'openai-chat', baseURL: WK_OPENAI_API_BASE, key: 'sk-spoken' },
    ...{ authScheme: 'bearer', model: 'm' },
    capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
  } as Profile;
  const refused = () =>
    Promise.resolve(Response.json({ error: { message: 'bad key sk-spoken' } }, { status: 401 }));
  const recording = { type: 'audio/webm' as const, profile: undefined, audio: new Uint8Array(4) };
  const answer = await transcription(profile, recording, new AbortController().signal, refused);
  expect(answer.status).toBe(502);
  expect(answer.body.error).toContain('bad key');
  expect(answer.body.error).not.toContain('sk-spoken');
});
