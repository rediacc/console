/**
 * What a person signs to delete an original at the request of an outside AI. Three parties, and each knows only
 * its part: the executor sets the time and the facts and seals them under a key from the agent's secret; the approve
 * page on the MCP origin computes the challenge from what it draws; the account server relays both and can make
 * neither. The domain is its own, so no other approval stands in for a delete, nor the reverse.
 */

import { parseRef } from '../ref/index.js';

const encoder = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

/** How long a yes may be redeemed after the executor asked. */
export const DELETE_APPROVAL_TTL_MS = 10 * 60_000;
const SEAL_LABEL = 'rediacc-delete-seal-v1';
const CHALLENGE_LABEL = 'rediacc-delete-v1';
const FACTS_LABEL = 'rediacc-delete-facts-v1';

/** What the page tells the person beside the command; made by the executor, never from words of the AI. */
export interface DeleteFacts {
  /** The copies of this original, by full name, in order. */
  copies: string[];
  /** Whether the connection sees only a part of the config, so that there may be more copies. */
  copiesPartial: boolean;
  /** The newest backup whose restore was tested; null when the executor knows of none, and the page says so. */
  backup: { snapshotId: string; provenAt: string } | null;
  /** How many days the machine keeps the disk after the yes. */
  keptDays: number;
  connection: string;
  /** The team of the config, null for the organization's. */
  configTeam: string | null;
}

/** What the request is about: which command, on which repository, asked when. */
export interface DeleteAsk {
  digest: string;
  guid: string;
  /** Epoch milliseconds by the executor's clock. */
  requestedAt: number;
  factsHash: string;
}

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

/** Fields with their length in front, so that moving a border between two of them gives other bytes. */
function framed(label: string, fields: readonly string[]): Bytes {
  const parts = [label, ...fields].map((field) => encoder.encode(field));
  const out = new Uint8Array(parts.reduce((sum, part) => sum + 4 + part.length, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const part of parts) {
    view.setUint32(at, part.length);
    out.set(part, at + 4);
    at += 4 + part.length;
  }
  return out;
}

const sha256 = async (bytes: Bytes): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));

/** The facts as one string per field in a fixed order; a new field needs a new label. */
export async function deleteFactsHash(facts: DeleteFacts): Promise<string> {
  const { copies, copiesPartial, backup, keptDays, connection, configTeam } = facts;
  return base64url(
    await sha256(
      framed(FACTS_LABEL, [
        String(copies.length),
        ...copies,
        copiesPartial ? 'partial' : 'all',
        backup === null ? 'untested' : 'tested',
        backup?.snapshotId ?? '',
        backup?.provenAt ?? '',
        String(keptDays),
        connection,
        configTeam === null ? 'organization' : 'team',
        configTeam ?? '',
      ])
    )
  );
}

const askFields = ({ digest, guid, requestedAt, factsHash }: DeleteAsk): string[] => [
  digest,
  guid,
  String(requestedAt),
  factsHash,
];

async function sealKey(agentSecret: Uint8Array, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  const raw = agentSecret as Bytes;
  const ikm = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
  return await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: encoder.encode(SEAL_LABEL) },
    ikm,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    [usage]
  );
}

/** The executor's seal over its own question. */
export async function sealDeleteAsk(ask: DeleteAsk, agentSecret: Uint8Array): Promise<string> {
  const key = await sealKey(agentSecret, 'sign');
  const mac = await crypto.subtle.sign('HMAC', key, framed(SEAL_LABEL, askFields(ask)));
  return base64url(new Uint8Array(mac));
}

export type AskRefusal = 'seal' | 'too-old' | 'in-the-future';

/** Whether the executor itself asked this, and not too long ago. The seal comes first: an unsealed time says nothing. */
export async function checkDeleteAsk(
  ask: DeleteAsk,
  seal: string,
  agentSecret: Uint8Array,
  now: number
): Promise<{ ok: true } | { ok: false; why: AskRefusal }> {
  let mac: Bytes;
  try {
    const raw = atob(seal.replaceAll('-', '+').replaceAll('_', '/'));
    mac = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  } catch {
    return { ok: false, why: 'seal' };
  }
  const key = await sealKey(agentSecret, 'verify');
  const own = await crypto.subtle.verify('HMAC', key, mac, framed(SEAL_LABEL, askFields(ask)));
  if (!own || !Number.isSafeInteger(ask.requestedAt)) return { ok: false, why: 'seal' };
  if (ask.requestedAt > now) return { ok: false, why: 'in-the-future' };
  return now - ask.requestedAt > DELETE_APPROVAL_TTL_MS
    ? { ok: false, why: 'too-old' }
    : { ok: true };
}

/** The challenge the passkey signs, base64url; page and executor compute it, nobody takes it from the server. */
export async function deleteChallenge(
  ask: DeleteAsk,
  seal: string,
  nonce: string
): Promise<string> {
  return base64url(await sha256(framed(CHALLENGE_LABEL, [...askFields(ask), seal, nonce])));
}

/** What the executor sends beside the step of a delete: the repository's identity, its own clock, the facts and its seal. */
export interface DeleteQuestion {
  guid: string;
  requestedAt: number;
  facts: DeleteFacts;
  seal: string;
}

/** How long the page has, after the tap, for the typed name. */
export const DELETE_NAME_TTL_MS = 2 * 60_000;
/** So many wrong names are a no. */
export const DELETE_NAME_TRIES = 3;

/** The question as the seal and the challenge cover it. */
export async function askOf(digest: string, question: DeleteQuestion): Promise<DeleteAsk> {
  const { guid, requestedAt, facts } = question;
  return { digest, guid, requestedAt, factsHash: await deleteFactsHash(facts) };
}

/** The name a person types for `repo`, a reference with tag and machine; null for one that cannot be read. */
export function deleteNameOf(repo: string | null): string | null {
  if (repo === null) return null;
  try {
    return parseRef(repo).name;
  } catch {
    return null;
  }
}

/** The origin of the page a delete is signed on: the MCP host of the region, which serves no portal code. Null where there is none. */
export function deletePageOrigin(rpId: string | undefined): string | null {
  return rpId !== undefined && /^[a-z0-9-]+\.rediacc\.cloud$/.test(rpId)
    ? `https://mcp.${rpId}`
    : null;
}
