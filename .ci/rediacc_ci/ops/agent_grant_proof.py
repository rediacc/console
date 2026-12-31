"""The live proof of agent grants on a bench (agent/plans/PLAN-rmcp-agent-grants.md, boxes LB-eu and LB-cascade).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.agent_grant_proof rehydrate --config eu-bench
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.agent_grant_proof cascade --config eu-bench [--leg member|key]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.agent_grant_proof check --config eu-bench [--leg member|key]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.agent_grant_proof invite --config eu-bench

The registry checks `agent-grant-rehydrate` and `agent-grant-cascade` (.ci/config/proof-tiers.json `tiers.live.checks`) run these verbs through `rediacc_ci.ops.live_proof record`, which fills `--config` with the bench's rdc config (`eu-bench`, or `us-bench` and `asia-bench` for a `--region` run); the config names the bench region and nothing else.

WHAT IS PROVED, against today's design. A grant is cut the way the portal cuts it (private/account/web/src/lib/agent-grant-create.ts): a slice of the leaf keys of one config, the policy keys of that config and of the org-level config, and the grant's intent key (the key the executor seals the grant's config changes under for approval), wrapped under the slot key the split secret `S` derives (`wrapSliceForAgentGrant`). The server receives that wrap and the hash of the auth tag, never `S`, a content key or the CEK. The grant is used the way a remote MCP client uses it: `tools/call` on the bench MCP Worker (`https://mcp.<bench host>/g/<grantId>`, bearer `rmcp_<grantId>.<S>`), which forwards to the org executor container behind the bench proxy.

  rehydrate (LB-eu): a read-only grant opens (`machine_list` answers) and its row lists a non-zero `leafCount` (a slice, never a content-key wrap); the container is left idle for IDLE_WAIT_S, a minute past its two-minute `sleepAfter` (workers/proxy/src/org-executor.ts), and the next call opens again, so the session was rebuilt from `S` and the wrapped slice alone; the holder revokes the grant (`DELETE /agent-grants/<id>`), the next call is refused (the bare 401 the Worker gives a grant that no longer resolves), and the row reads revoked with reason `user_revoked`.

  cascade (LB-cascade), two legs, both by default or one with `--leg`, each with its own verdict line (PROVEN, FAILED, NOT RUN), each ending in refused calls and rows revoked with the cascade's reason:
    policy: a plain member runs nothing without a rule, so before the member's grant is minted the owner saves one that admits that member to `machine list` alone (THE POLICY below), and puts the policy back once the member leg is judged.
    member: a grant of a second bench member (the BENCH_GRANT_MEMBER_* values: a member of the agent org and of its store, with its own recovery slot, its own password and TOTP) opens; the store owner removes that member from the store (`DELETE /configs/members/<userId>`); the member's grant is refused and reads `member_removed`. The member stays removed, and the next run invites them again (THE MEMBER below).
    key: two grants of the owner open; the owner changes the store key the way the key change wizard does (private/account/web/src/components/config/keys/key-change-client.ts: every config, every archived version and every policy record re-encrypted under a new CEK, the new CEK sealed to every member key, the owner's recovery slot re-wrapped under the new server secret); `POST /configs/key-change/complete` reports at least those two grants ended, both are refused and read `key_rotated`, and the stored recovery code still opens the store afterwards.

THE PASSKEY. The server admits a key change only with a passkey assertion over exactly that change (`X-Console-Approval`), and no switch here or there avoids it. The run enrols a passkey of its own on the owner, approves the begin, the complete and the passkey's own removal with it, and removes it at the end of the key leg or, when the run stops earlier, in the cleanup. The passkey is a software authenticator inside PORTAL_TS (a real P-256 key and real signatures over the server's challenges). The enrolment is the product's own for a person who holds no passkey on any store: an authenticator code and an answer of their member key. A person who holds one can add or remove a passkey only by tapping it, so an owner whose passkey this run does not have stops the run (exit 2) before any change; `bench_store provision` leaves the owner in that state, since it throws its setup passkey away. The enrolment signs the owner's other browser sessions out and mails the owner and the org's admins, as it does for everybody. The private key is kept in `.ci/cache/bench-store/<region>-run-passkey.json` (mode 0600) from before the enrolment until the removal, so the next run or `check` removes a passkey that a SIGKILL left.

THE MEMBER. The member leg needs the second member in the store. `cascade` and `invite` join them when they are not, the way the portal does (the owner's invitation, the member's key and the code made from it, the owner's comparison of that code and the seal, the member's reauth with their authenticator, the member's accept), under the recovery code already stored for them, so no stored value changes. They must be in the agent org already. The key leg needs the owner to be the only member of the store, since it compares no code: the member leg removes the second one before it, and `--leg key` alone stops before the change when they are in.

BEFORE A LEG. The machines, the owner's way to a passkey, the invitation and the enrolment all come before the member is removed or a key changes; `check` runs those reads alone.

THE POLICY. The rule goes into the org-level policy record as the member's own user rule, the way the portal's Permissions page saves one: the document is read, decrypted, changed, sealed under the store key as the next version and sent with `PUT /configs/<id>/policy`. No plaintext mirror (step-up minimum, AI modes) is sent, so neither changes. The changed document is judged with the executor's own evaluation before it is saved: the member and the owner must both be admitted, else the run stops there. A save the server holds for a second approver or for 24 hours is cancelled and stops the run before any mint or removal. After the removal the record is read again and must still admit the member, so the refusal proved is the grant's; a POLICY_DENIED answer passes no expectation. The policy is put back right after the member leg and, when the run stops earlier, in the cleanup (a failure, SIGTERM, SIGINT and SIGHUP included). The restore opens the store afresh, so it works after a member removal and a key change; it writes the earlier document back, or takes out only the member's rule when somebody else changed the record meanwhile, reads the result back and prints the outcome. Record versions only grow. The server has no route that deletes a policy record, so a store that had NONE keeps one afterwards: the document that decides as no record did (`no_policy_equivalent`: owners and admins run everything, members nothing, a grand-repo change stays refused).

WHICH ACCOUNTS. The software passkey is for the made-up accounts of the bench only: it is enrolled only for an org the server names `Agent bench`, and any other org is refused.

WHICH STORE. The one of the agent bench org that `.ci/cache/bench-store/<region>.json` records, never the store or the org of the config `--config` names (that name only picks the region). The key change re-keys every config of that store, so the run refuses an org the server does not name `Agent bench`, a store other than the recorded one and, before the cascade changes anything, a store holding a machine named hostinger or one outside the private address ranges.

WHERE IT RUNS. The bench login user (the `bench-login-<region>` profile; the run re-executes under it as rediacc_ci.ops.bench_store does) signs in with its password and TOTP, accepts the current Terms, and elevates through the reauth mail (`login_bench.elevate`): grant creation, member removal and a key change all need a two-factor, elevated session. The store is the agent bench org's (`.ci/cache/bench-store/<region>.json`, written by `bench_store provision`), opened with BENCH_STORE_RECOVERY_CODE. The portal half (unlock, cut, wrap, key change) runs in a `tsx` child in private/account/e2e, where `@rediacc/shared` resolves: its program is PORTAL_TS below, its secrets reach it through its environment and stdin only, and it answers one JSON line. Another session using the agent org's executor during the idle wait keeps the container awake, and the rehydrate leg then proves only a held session.

Every grant this run creates is revoked before it exits, a failed run and a SIGTERM, SIGINT or SIGHUP included; a revoke that fails exits 1 and names the grant, and only a SIGKILL, which no process can catch, leaves a minted grant live, the member's rule saved and the passkey enrolled. Ids are printed cut to 8 characters; no bearer, secret, code, cookie or seed is printed.

Exit 0: every expectation held, every grant was revoked, the policy was put back and the run's passkey was removed. 1: an expectation failed, a step was refused, or a cleanup revoke, the policy restore or the passkey's removal failed. 128+N: killed by signal N after the cleanup ran. 2: a refusal before a leg changed anything (usage, a missing value, no agent store recorded, an owner whose passkey this run does not hold).
"""

from __future__ import annotations

import copy
import dataclasses
import ipaddress
import json
import os
import shutil
import signal
import subprocess
import sys
import time
import typing
import urllib.error
from collections.abc import Callable, Mapping, Sequence
from urllib.parse import quote, urlsplit

from rediacc_ci import log, paths
from rediacc_ci.core import https
from rediacc_ci.ops import bench_preflight, bench_store, login_bench
from rediacc_ci.ops.login_bench import LoginError

SELF = "rediacc_ci.ops.agent_grant_proof"
VERBS = ("rehydrate", "cascade", "invite", "check")
# The two legs of `cascade`, in the order they run.
MEMBER_LEG, KEY_LEG = LEGS = ("member", "key")
API = "/account/api/v1"
GRANTS_API = API + "/agent-grants"
STORE_MEMBERS_API = API + "/configs/members"
REAUTH_TOTP_API = API + "/auth/reauth/totp"
MEMBERS_API = STORE_MEMBERS_API + "/"
# A read-only proxy tool the default scope admits: it reads the grant's config and contacts no machine.
TOOL = "machine_list"
# The command that tool runs, as a policy rule names it: the one command the member's temporary rule admits.
COMMAND = "machine list"
# The container sleeps after two idle minutes (workers/proxy/src/org-executor.ts `sleepAfter = '2m'`); the wait is a minute past it.
IDLE_WAIT_S = 180
HTTP_TIMEOUT_S = 90
# The most characters of a tool error's own message a failure line carries.
DETAIL_MAX = 160
CHILD_TIMEOUT_S = 1500
HTTP_OK = 200
HTTP_CREATED = 201
HTTP_UNAUTHORIZED = 401
HTTP_NOT_FOUND = 404
HTTP_TOO_MANY = 429
ARGC = 3
ARGC_LEG = 5
# A process killed by signal N exits 128+N by the shell's convention.
EXIT_SIGNAL_BASE = 128
GRANT_ENDED_PREFIX = "REDIACC_GRANT_"
OPENED, REFUSED, ERROR = "opened", "refused", "error"
# The policy refused the call, not the grant: it passes neither expectation.
POLICY = "denied by the policy"
POLICY_CODE = "POLICY_DENIED"
REASON_USER = "user_revoked"
REASON_MEMBER = "member_removed"
REASON_KEY = "key_rotated"
KEY_GRANTS = 2
LABEL = "live-proof %s"
CAUGHT_SIGNALS = (signal.SIGTERM, signal.SIGINT, signal.SIGHUP)
# The server takes five sign-in steps a minute from one address (private/account/src/routes/auth.ts `authLimit`), and two members with two-factor need more, so the second one waits for a new window.
SIGN_IN_WINDOW_S = 65
# A policy save whose answer never came may still land; the restore waits this long before it reads.
SETTLE_S = 15
RESTORE_ATTEMPTS = 3
REAUTH_TEXT = "Re-authentication required"
CONFLICT_TEXTS = ("policy_version_conflict", "stale_cek_generation")
PRIVATE_NETWORKS = tuple(
    ipaddress.ip_network(net) for net in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
)
PROTECTED_MACHINE = "hostinger"
# bench_access binds its own token; one inherited for another job lacks the zone's WAF permission.
CF_CREDENTIAL_NAMES = ("CF_JOB_TOKEN", "CF_MANAGEMENT_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL")
MEMBER_NAMES = (
    "BENCH_GRANT_MEMBER_EMAIL",
    "BENCH_GRANT_MEMBER_PASSWORD",
    "BENCH_GRANT_MEMBER_TOTP_SEED",
    "BENCH_GRANT_MEMBER_RECOVERY_CODE",
)
# The run's passkey, kept in the ignored bench-store cache from before its enrolment until its removal: without its key nothing could remove it after a SIGKILL.
PASSKEY_FILE = "%s-run-passkey.json"
# The portal child's own variables; every secret rides its environment, never argv.
CHILD_ORIGIN_ENV = "AGP_ORIGIN"
CHILD_ORG_ENV = "AGP_ORG_ID"
CHILD_STORE_ENV = "AGP_STORE_ID"
CHILD_COOKIES_ENV = "AGP_COOKIES"
CHILD_CODE_ENV = "AGP_RECOVERY_CODE"

# The portal half, over fetch with the @rediacc/shared primitives the portal itself uses: `mint` is web/src/lib/agent-grant-create.ts with the cut of web/src/api/config-session.ts `cutScopedSlice`, `rotate` is web/src/components/config/keys/key-change-client.ts `runKeyChange`, `probe` is the recovery unlock alone.
PORTAL_TS = r"""
import {
  compareMemberKey, cutSliceKeys, decryptPolicyRecord, deriveAgentIntentKey, deriveAuthTag, derivePolicyKey,
  deriveRecoverySlotSecret, deriveWrappingKey, encryptPolicyRecord, ENVELOPE_VERSION, exportAesKey,
  formatAgentBearer, fromBase64, generateMemberKeyPair, hashAuthTag, importAesKey,
  importMemberPublicKey, keyChangePartsTarget, memberKeySlotRef, newAgentGrantSecret,
  newRecoverySlotParams, openCekSeal, ownMemberCode,
  randomBytes, runSlicePolicyKey, sealCekToMember, toBase64, unwrapCekForSlot, unwrapConfigKey,
  unwrapMemberPrivateKey, VAULT_CLIENT_HEADER, VAULT_CLIENT_VERSION, wrapCekForSlot, wrapMemberPrivateKey, wrapSliceForAgentGrant,
} from '@rediacc/shared/config-crypto';
import * as nodeCrypto from 'node:crypto';
import { hashedStepDigest } from '@rediacc/shared/advisory';
import {
  KEY_CHANGE_APPROVAL_HEADER, KEY_CHANGE_STEP_HEADER, keyChangeStep, stepHeaderValue,
} from '@rediacc/shared/approval';
import {
  distributeNewCek, generateCek, generateServerSecret, reencryptConfig, rotatedConfigKey,
} from '@rediacc/shared/config-crypto/rotation';
import { decryptConfigPullPayload, envelopeConfigKeyWrap, fromFullConfig } from '@rediacc/shared/config-schema';
import { scopedPointers, wireSections } from '@rediacc/shared/config-slices';
import { evaluateEffectivePolicy, mergePolicies, PolicyDocumentSchema } from '@rediacc/shared/policy';

type Any = any;
const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const cut8 = (s: string) => String(s).slice(0, 8);

class Refused extends Error {
  constructor(message: string, readonly newServerToken?: string, readonly code?: string) { super(message); }
}

interface Ctx { origin: string; orgId: string; storeId: string; cookies: string; code: string }

async function call(ctx: Ctx, step: string, path: string, init: Any = {}): Promise<Any> {
  const headers = {
    'Content-Type': 'application/json', 'x-config-envelope': String(ENVELOPE_VERSION),
    'X-Org-Id': ctx.orgId, Cookie: ctx.cookies,
    // By this header a client says that it knows the compared member codes (web/src/api/config.ts).
    [VAULT_CLIENT_HEADER]: String(VAULT_CLIENT_VERSION), ...(init.headers ?? {}),
  };
  const res = await fetch(`${ctx.origin}/account/api/v1${path}`, { ...init, headers });
  let body: Any = {};
  try { body = JSON.parse(await res.text()); } catch { body = {}; }
  if (!res.ok) {
    const named = typeof body?.code === 'string' ? ` ${body.code}` : '';
    const said = typeof body?.error === 'string' ? `: ${body.error.slice(0, 160)}` : '';
    throw new Refused(`${step} answered HTTP ${res.status}${named}${said}`, body?.newServerToken, body?.code);
  }
  return body;
}

/** The config-token plane rotates its token on every call (web/src/lib/config-token-chain.ts). */
class Chain {
  constructor(private ctx: Ctx, private token: string) {}
  async spend(step: string, path: string, init: Any = {}): Promise<Any> {
    try {
      const out = await call(this.ctx, step, path, {
        ...init, headers: { ...(init.headers ?? {}), 'X-Config-Token': this.token },
      });
      this.token = out.newServerToken;
      return out;
    } catch (err) {
      if (err instanceof Refused && err.newServerToken) this.token = err.newServerToken;
      throw err;
    }
  }
}

const teamQuery = (teamId: string | null) => (teamId ? `?teamId=${encodeURIComponent(teamId)}` : '');
const pull = (chain: Chain, configId: string, teamId: string | null) =>
  chain.spend(`GET /configs/${cut8(configId)}`, `/configs/${encodeURIComponent(configId)}${teamQuery(teamId)}`);

function payloadOf(pulled: Any): Any {
  const e = pulled.envelope;
  return {
    envelope: {
      envelopeVersion: e.envelopeVersion, id: e.configId, version: e.version, sdkEpoch: e.sdkEpoch,
      ...(e.teamId ? { teamId: e.teamId } : {}), commitments: e.commitments,
      ...(envelopeConfigKeyWrap(e) ?? {}),
    },
    encryptedBlob: pulled.configData,
    hmac: pulled.hmac,
  };
}

async function unlock(ctx: Ctx): Promise<Any> {
  const boot = await call(ctx, 'POST /configs/bootstrap-session', '/configs/bootstrap-session', {
    method: 'POST', body: JSON.stringify({ storeId: ctx.storeId, method: 'recovery' }),
  });
  const slotSecret = await deriveRecoverySlotSecret(ctx.code, boot.kdfParams);
  const cek = await unwrapCekForSlot(boot.wrappedCek, slotSecret, fromBase64(boot.serverSecret));
  const chain = new Chain(ctx, boot.token);
  const session = await chain.spend('POST /configs/session', '/configs/session', { method: 'POST' });
  return { cek, chain, session, serverSecret: fromBase64(boot.serverSecret), slot: { method: 'recovery', kdfParams: boot.kdfParams, slotSecret } };
}

// Plain JS on purpose (no annotations): the test runs this function alone under node.
// ENVELOPE-FAULT-BEGIN
function envelopeFault(version, current, hasWrap, config) {
  if (hasWrap || version === current) return null;
  if (version < current) {
    // An older envelope may well carry a wrap; no current reader opens it (bench 2026-12-02: the v4 fixture).
    return `config_envelope_stale: config ${config} is stored as envelope v${version} and this client reads v${current} only; bench_store provision reseeds the fixture`;
  }
  // A newer envelope: reseeding would downgrade it, so the remedy is a newer client.
  return `config_envelope_newer: config ${config} is stored as envelope v${version}, newer than the v${current} this client reads; update this client, do not reseed`;
}
// ENVELOPE-FAULT-END

// A software WebAuthn authenticator: a real P-256 key, a real attested credential and real signatures over the server's challenges, which the server verifies like any passkey's. Plain JS on purpose (no annotations): the tests run it alone under node.
// AUTHENTICATOR-BEGIN
const b64u = (bytes) => Buffer.from(bytes).toString('base64url');
const sha256 = (bytes) => nodeCrypto.createHash('sha256').update(bytes).digest();

function newPasskey() {
  const { privateKey } = nodeCrypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { credentialId: b64u(nodeCrypto.randomBytes(16)), jwk: privateKey.export({ format: 'jwk' }) };
}

/** The relying party's hash, refused for a site it does not belong to, as a browser refuses it. */
function rpIdHash(rpId, origin) {
  const host = new URL(origin).hostname;
  if (!rpId || (host !== rpId && !host.endsWith(`.${rpId}`))) throw new Error(`passkey: ${rpId} is not the site ${host}`);
  return sha256(Buffer.from(rpId));
}

const clientData = (type, challenge, origin) =>
  Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));

/** The answer to the server's registration options (attestation `none`, ES256, user verified). */
function registerPasskey(passkey, options, origin) {
  const id = Buffer.from(passkey.credentialId, 'base64url');
  const coord = (v) => Buffer.from(v, 'base64url');
  const cose = Buffer.concat([
    Buffer.from('a5010203262001215820', 'hex'), coord(passkey.jwk.x),
    Buffer.from('225820', 'hex'), coord(passkey.jwk.y),
  ]);
  const authData = Buffer.concat([
    rpIdHash(options.rp.id, origin), Buffer.from([0x45, 0, 0, 0, 0]), Buffer.alloc(16),
    Buffer.from([0, id.length]), id, cose,
  ]);
  const text = (t) => Buffer.concat([Buffer.from([0x60 + t.length]), Buffer.from(t)]);
  const attestation = Buffer.concat([
    Buffer.from([0xa3]), text('fmt'), text('none'), text('attStmt'), Buffer.from([0xa0]),
    text('authData'), Buffer.from([0x58, authData.length]), authData,
  ]);
  return {
    id: passkey.credentialId, rawId: passkey.credentialId, type: 'public-key',
    response: {
      clientDataJSON: b64u(clientData('webauthn.create', options.challenge, origin)),
      attestationObject: b64u(attestation), transports: ['internal'],
    },
    clientExtensionResults: {},
  };
}

/** The assertion over the server's challenge; refused when the server does not ask for this passkey. The counter stays 0, as a synced passkey's does. */
function signWithPasskey(passkey, options, origin) {
  if (!(options.allowCredentials ?? []).some((c) => c.id === passkey.credentialId)) {
    throw new Error('passkey: the server does not accept this passkey for the approval');
  }
  const authData = Buffer.concat([rpIdHash(options.rpId, origin), Buffer.from([0x05, 0, 0, 0, 0])]);
  const client = clientData('webauthn.get', options.challenge, origin);
  const key = nodeCrypto.createPrivateKey({ key: passkey.jwk, format: 'jwk' });
  return {
    id: passkey.credentialId, rawId: passkey.credentialId, type: 'public-key',
    response: {
      clientDataJSON: b64u(client), authenticatorData: b64u(authData),
      signature: b64u(nodeCrypto.sign('sha256', Buffer.concat([authData, sha256(client)]), key)),
    },
    clientExtensionResults: {},
  };
}
// AUTHENTICATOR-END

const postJson = (body: Any) => ({ method: 'POST', body: JSON.stringify(body) });
const storeQuery = (ctx: Ctx) => `?storeId=${encodeURIComponent(ctx.storeId)}`;

/** The keyed wire step of one key change (web/src/api/config.ts keyChangeApprovalStep with no config open): every slot is a readable target, so the key hashes nothing. */
const stepOf = (ctx: Ctx, path: Any, targets: Any): Promise<Any> => keyChangeStep(
  path, { storeId: ctx.storeId, ...targets }, { key: randomBytes(32), configId: ctx.storeId, configKeyVersion: 1 },
);
const OPTIONS = '/configs/key-change-approvals/options';

/** The headers of one approved change: the server's challenge for exactly this change, signed by the passkey (useKeyChangeTap.tsx requestTap). */
async function tap(ctx: Ctx, passkey: Any, path: string, targets: Any = {}): Promise<Any> {
  const step = await stepOf(ctx, path, targets);
  const asked = await call(ctx, `POST ${OPTIONS} (${path})`, OPTIONS, postJson(step));
  const assertion = signWithPasskey(passkey, asked.options, ctx.origin);
  return {
    [KEY_CHANGE_STEP_HEADER]: stepHeaderValue(step),
    [KEY_CHANGE_APPROVAL_HEADER]: b64u(Buffer.from(JSON.stringify({ assertion, nonce: asked.nonce }))),
  };
}

/** The caller's member key as `slot` opens it (web/src/lib/config-session/member-keys.ts openMemberKey). */
async function openMemberKey(ctx: Ctx, slot: Any, extractable = false): Promise<Any> {
  const mine = await call(ctx, 'GET /configs/keys/me', `/configs/keys/me${storeQuery(ctx)}`);
  const slotRef = memberKeySlotRef(slot.kdfParams);
  const wrap = mine.wraps.find((w: Any) => w.slotRef === slotRef);
  if (!mine.memberKey || !wrap) throw new Error('member_key_missing: the recovery code opens no member key in this store');
  const privateKey = await unwrapMemberPrivateKey(wrap.wrappedPrivateKey, slot.slotSecret,
    { storeId: ctx.storeId, userId: mine.userId, slotRef, generation: mine.memberKey.generation }, extractable);
  return { mine, privateKey };
}

/** How the caller could add a passkey now, asked of the server; it changes nothing. `code`: they hold none, so an authenticator code and the member key prove it. `tap`: only a passkey they already hold approves it. */
async function keyCheck(ctx: Ctx): Promise<Any> {
  const slots = await call(ctx, 'GET /configs/slots', `/configs/slots${storeQuery(ctx)}`);
  const bound = slots.boundPasskey?.credentialId ?? null;
  const keys = await call(ctx, 'GET /configs/passkey/approval-key', `/configs/passkey/approval-key${storeQuery(ctx)}`);
  if (keys.requireSeparateApprovalKey) return { way: 'separate', bound };
  try {
    await call(ctx, `POST ${OPTIONS}`, OPTIONS, postJson(await stepOf(ctx, 'vault slot add', { method: 'passkey' })));
    return { way: 'tap', bound };
  } catch (err) {
    if (!(err instanceof Refused) || err.code !== 'FIRST_KEY_PROOF_REQUIRED') throw err;
  }
  await openMemberKey(ctx, (await unlock(ctx)).slot);
  return { way: 'code', bound };
}

/** Enrol the run's passkey the way a member with none does (useKeyChangeTap.tsx sendWithCode, member-keys.ts proveWithMemberKey). Its slot secret is random and dropped: the run never unlocks with it. */
async function passkeyAdd(ctx: Ctx, req: Any): Promise<Any> {
  const { storeId } = ctx;
  const { cek, slot, serverSecret, session } = await unlock(ctx);
  const { mine, privateKey } = await openMemberKey(ctx, slot, true);
  const kdfParams: Any = { method: 'passkey', credentialId: req.passkey.credentialId };
  const slotSecret = randomBytes(32);
  const memberKeyWrap = await wrapMemberPrivateKey(privateKey, slotSecret, {
    storeId, userId: mine.userId, slotRef: memberKeySlotRef(kdfParams), generation: mine.memberKey.generation });
  const wrappedCek = await wrapCekForSlot(cek, slotSecret, serverSecret);
  const options = await call(ctx, 'POST /configs/passkey/register', '/configs/passkey/register', { method: 'POST' });
  const registrationResponse = registerPasskey(req.passkey, options, ctx.origin);
  const step = await stepOf(ctx, 'vault slot add', { method: 'passkey' });
  const asked = await call(ctx, `POST ${OPTIONS}`, OPTIONS, postJson({ ...step, proof: 'member-key' }));
  const shared = await crypto.subtle.deriveBits(
    { name: 'X25519', public: await importMemberPublicKey(asked.serverPublicKey) } as Any, privateKey, 256);
  const message = ['rediacc-first-key-proof-v1', await hashedStepDigest(step), asked.nonce, storeId, mine.userId,
    mine.memberKey.spki, String(mine.memberKey.generation), String(mine.cekGeneration)].join('\0');
  const answer = b64u(nodeCrypto.createHmac('sha256', Buffer.from(shared)).update(message).digest());
  await call(ctx, 'PUT /configs/slots/passkey', '/configs/slots/passkey', {
    method: 'PUT', headers: { [KEY_CHANGE_STEP_HEADER]: stepHeaderValue(step) },
    // The slot names the generation of the vault key that this unlock opened.
    body: JSON.stringify({ storeId, kdfParams, wrappedCek, cekGeneration: session.cekGeneration, memberKeyWrap, registrationResponse,
      firstKeyProof: { code: req.code, nonce: asked.nonce, answer } }),
  });
  return { added: true };
}

/** Remove the run's passkey, approved by itself; a store that does not hold it is left alone. */
async function passkeyRemove(ctx: Ctx, req: Any): Promise<Any> {
  const holds = async () => {
    const now = await call(ctx, 'GET /configs/slots', `/configs/slots${storeQuery(ctx)}`);
    return now.boundPasskey?.credentialId === req.passkey.credentialId ? now : null;
  };
  const held = await holds();
  if (!held) return { removed: false };
  const headers = await tap(ctx, req.passkey, 'vault slot remove', { method: 'passkey' });
  const path = held.slots.some((s: Any) => s.method === 'passkey') ? '/configs/slots/passkey' : '/configs/passkey';
  await call(ctx, `DELETE ${path}`, `${path}${storeQuery(ctx)}`, { method: 'DELETE', headers });
  if (await holds()) throw new Error('the passkey is still bound after its removal');
  return { removed: true };
}

/** The invited member's side, first half (ConfigMemberAccept.tsx registerKey): a member key wrapped under their stored recovery code. */
async function memberKey(ctx: Ctx): Promise<Any> {
  const mine = await call(ctx, 'GET /configs/keys/me', `/configs/keys/me${storeQuery(ctx)}`);
  const pair = await generateMemberKeyPair();
  const kdfParams = newRecoverySlotParams();
  const slotRef = memberKeySlotRef(kdfParams);
  const wrappedPrivateKey = await wrapMemberPrivateKey(pair.privateKey,
    await deriveRecoverySlotSecret(ctx.code, kdfParams), { storeId: ctx.storeId, userId: mine.userId, slotRef, generation: 1 });
  await call(ctx, 'PUT /configs/keys/me', '/configs/keys/me', { method: 'PUT',
    body: JSON.stringify({ storeId: ctx.storeId, spki: pair.spki, wraps: [{ method: 'recovery', slotRef, wrappedPrivateKey }] }) });
  // The code the member reads out, made from their own private key.
  return { spki: pair.spki, memberCode: await ownMemberCode(pair.privateKey, mine.userId, ctx.storeId) };
}

/** The owner's side: the store key sealed to exactly the member key whose code the member read out (web/src/components/config/keys/MemberCodes.tsx). */
async function memberSeal(ctx: Ctx, req: Any): Promise<Any> {
  const { cek, session } = await unlock(ctx);
  const { members } = await call(ctx, 'GET /configs/keys/members', `/configs/keys/members${storeQuery(ctx)}`);
  const member = members.find((m: Any) => m.userId === req.userId);
  if (!member || member.spki !== req.spki) throw new Error('the store lists another member key than the member registered');
  const compared = await compareMemberKey({ userId: member.userId, spki: member.spki }, ctx.storeId, String(req.memberCode));
  if (!compared) throw new Error('the code of the member does not fit the key the store lists');
  const at = { cekGeneration: session.cekGeneration, memberKeyGeneration: member.generation };
  const raw = await exportAesKey(cek);
  let sealedCek: string;
  try { sealedCek = await sealCekToMember(raw, compared, { storeId: ctx.storeId, userId: member.userId, ...at }); } finally { raw.fill(0); }
  await call(ctx, 'POST /configs/keys/seals', '/configs/keys/seals', postJson({ targetUserId: member.userId, ...at, sealedCek }));
  return { sealed: true };
}

/** The invited member's side, second half (openWithRecovery): open the seal, store the recovery slot. */
async function memberAccept(ctx: Ctx): Promise<Any> {
  const { storeId } = ctx;
  const listed = await call(ctx, 'GET /configs/keys/me', `/configs/keys/me${storeQuery(ctx)}`);
  const ref = listed.wraps.find((w: Any) => w.method === 'recovery')?.slotRef;
  if (!ref || !listed.seal) throw new Error('no seal waits for the member');
  const kdfParams: Any = { method: 'recovery', algorithm: 'HKDF-SHA256', salt: ref.slice('recovery:'.length) };
  const slotSecret = await deriveRecoverySlotSecret(ctx.code, kdfParams);
  const { mine, privateKey } = await openMemberKey(ctx, { kdfParams, slotSecret });
  const raw = await openCekSeal(mine.seal.sealedCek, privateKey, { storeId, userId: mine.userId,
    cekGeneration: mine.seal.cekGeneration, memberKeyGeneration: mine.seal.memberKeyGeneration });
  const { serverSecret } = await call(ctx, 'GET /configs/store-secret', `/configs/store-secret${storeQuery(ctx)}`);
  let wrappedCek: string;
  try { wrappedCek = await wrapCekForSlot(await importAesKey(raw), slotSecret, fromBase64(serverSecret)); } finally { raw.fill(0); }
  await call(ctx, 'POST /configs/members/accept', '/configs/members/accept',
    postJson({ storeId, slots: [{ method: 'recovery', kdfParams, wrappedCek }] }));
  return { accepted: true };
}

async function mint(ctx: Ctx, req: Any): Promise<Any> {
  const storeId = ctx.storeId;
  const { cek, chain, session } = await unlock(ctx);
  const cekGeneration: number = session.cekGeneration;
  const listed = await chain.spend('GET /configs', '/configs');
  const configs: Any[] = listed.configs ?? [];
  const entry = configs.find((c) => c.teamId) ?? configs[0];
  if (!entry) throw new Error('the store holds no config to grant');
  const teamId: string | null = entry.teamId ?? null;
  const orgConfig = configs.find((c) => !c.teamId);
  if (teamId !== null && !orgConfig) throw new Error('org_config_missing: the store lists no org-level config');
  const pulled = await pull(chain, entry.configId, teamId);
  const wrap = envelopeConfigKeyWrap(pulled.envelope);
  const fault = envelopeFault(pulled.envelope.envelopeVersion, ENVELOPE_VERSION, Boolean(wrap), cut8(entry.configId));
  if (fault) throw new Error(fault);
  if (!wrap) throw new Error('config_key_missing: the config carries no content key');
  const binding = { storeId, configId: entry.configId, teamId };
  const full = await decryptConfigPullPayload(payloadOf(pulled), {
    cek, sdkDerived: await importAesKey(fromBase64(pulled.sdk_derived)), binding,
  });
  const contentKey = await unwrapConfigKey(wrap.wrappedConfigKey, cek, {
    ...binding, configKeyVersion: wrap.configKeyVersion, cekGeneration: wrap.cekGeneration,
  });
  const leafBinding = { ...binding, configKeyVersion: wrap.configKeyVersion };
  const slice = await cutSliceKeys(contentKey, leafBinding, scopedPointers(wireSections(fromFullConfig(full)), {}));
  const pointers = teamId === null
    ? [{ configId: entry.configId, teamId: null }]
    : [{ configId: entry.configId, teamId }, { configId: orgConfig.configId, teamId: null }];
  const policy = await Promise.all(pointers.map(async (p) => {
    const at = { ...p, cekGeneration };
    return runSlicePolicyKey(at, await derivePolicyKey(cek, { storeId, ...at }));
  }));
  const secret = newAgentGrantSecret();
  const authTagHash = await hashAuthTag(await deriveAuthTag(secret));
  let prefix = '';
  for (let attempt = 0; ; attempt++) {
    const grantId = `${prefix}${Array.from(randomBytes(12), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    const intent = await deriveAgentIntentKey(contentKey, leafBinding, grantId);
    let intentKey: string;
    try { intentKey = toBase64(intent); } finally { intent.fill(0); }
    const wrappedSlice = await wrapSliceForAgentGrant(
      { v: 1, slice, baseVersion: pulled.envelope.version, policy, intentKey }, secret,
      { ...leafBinding, grantId, cekGeneration },
    );
    try {
      const answer = await call(ctx, 'POST /agent-grants', '/agent-grants', {
        method: 'POST',
        body: JSON.stringify({
          grantId, storeId, configId: entry.configId, teamId, label: req.label,
          scope: { readOnly: true }, overrides: { grandRepos: null, clusterOps: null },
          wrappedSlice, leafCount: slice.leaves.length, configKeyVersion: wrap.configKeyVersion,
          authTagHash, cekGeneration, clientKind: 'bearer',
        }),
      });
      return {
        grantId, bearer: formatAgentBearer(grantId, secret),
        leafCount: answer?.grant?.leafCount ?? slice.leaves.length,
      };
    } catch (err) {
      // A server of another region names its prefix once (agent-grant-create.ts mismatchPrefix).
      const message = err instanceof Error ? err.message : '';
      const named = /"([A-Za-z0-9_-]+_)"/.exec(message)?.[1];
      if (attempt === 0 && named && named !== prefix && message.includes('grant_region_mismatch')) {
        prefix = named;
        continue;
      }
      throw err;
    }
  }
}

async function rotate(ctx: Ctx, req: Any): Promise<Any> {
  const storeId = ctx.storeId;
  const snapshot = await call(ctx, 'POST /configs/key-change/begin', '/configs/key-change/begin', {
    method: 'POST', headers: await tap(ctx, req.passkey, 'vault rotate-key begin'),
  });
  // The one who changes the key needs no seal, their slot is wrapped anew; this run compares no other member's code, so anybody else would lose their place.
  const me = (await call(ctx, 'GET /configs/keys/me', `/configs/keys/me${storeQuery(ctx)}`)).userId;
  const others = snapshot.members.filter((m: Any) => m.userId !== me).length;
  if (others > 0) throw new Error(`the key change would leave out ${others} other member(s) of the store; the key stays as it was, and the change that was begun is replaced by the next one`);
  if (snapshot.configs.some((c: Any) => c.labelSealed)) throw new Error('the store holds a labelled config, which this run does not re-seal; the key stays as it was, and the change that was begun is replaced by the next one');
  const generation: number = snapshot.cekGeneration;
  const { cek: oldCek, chain, session, slot } = await unlock(ctx);
  const sdkDerivedForPush = await importAesKey(fromBase64(session.sdk_derived));
  const sdkEpoch = session.sdkEpoch;
  const newCek = await generateCek();
  const newServerSecret = generateServerSecret();
  const configs: Any[] = [];
  const history: Any[] = [];
  for (const ref of snapshot.configs) {
    const current = await pull(chain, ref.configId, ref.teamId ?? null);
    const currentPayload = payloadOf(current);
    const common = {
      oldCek, newCek, newConfigKey: await rotatedConfigKey(currentPayload.envelope, generation),
      sdkDerivedForPush, sdkEpoch, newCekGeneration: generation, storeId,
      configId: ref.configId, teamId: ref.teamId ?? undefined,
    };
    const next = await reencryptConfig({
      ...common, pulled: currentPayload,
      sdkDerivedForPull: await importAesKey(fromBase64(current.sdk_derived)), version: ref.version + 1,
    });
    configs.push({ configId: ref.configId, teamId: ref.teamId, version: ref.version + 1,
      encryptedBlob: next.encryptedBlob, sdkEpoch, envelope: next.envelope });
    for (const h of snapshot.history) {
      if (h.configId !== ref.configId || (h.teamId ?? null) !== (ref.teamId ?? null)) continue;
      const source = h.version === ref.version ? current : await chain.spend(
        `GET /configs/${cut8(h.configId)}/versions/${h.version}`,
        `/configs/${encodeURIComponent(h.configId)}/versions/${h.version}${teamQuery(h.teamId ?? null)}`,
      );
      const again = await reencryptConfig({
        ...common, pulled: payloadOf(source),
        sdkDerivedForPull: await importAesKey(fromBase64(source.sdk_derived)), version: h.version,
      });
      history.push({ configId: h.configId, teamId: h.teamId, version: h.version,
        encryptedBlob: again.encryptedBlob, sdkEpoch, envelope: again.envelope });
    }
  }
  const policies: Any[] = [];
  for (const ref of snapshot.policies) {
    const pulled = await chain.spend(`GET /configs/${cut8(ref.configId)}/policy`,
      `/configs/${encodeURIComponent(ref.configId)}/policy${teamQuery(ref.teamId ?? null)}`);
    if (!pulled.policy) continue;
    const pointer = { storeId, configId: ref.configId, teamId: ref.teamId };
    const document = await decryptPolicyRecord(pulled.policy, oldCek, pointer);
    const resealed = await encryptPolicyRecord(document, newCek, {
      ...pointer, version: ref.version + 1, cekGeneration: generation,
    });
    policies.push({ configId: ref.configId, teamId: ref.teamId, version: resealed.version, blob: resealed.blob });
  }
  const distributed = await distributeNewCek({
    newCek, storeId, cekGeneration: generation, members: [],
    slots: [{ method: slot.method, kdfParams: slot.kdfParams,
      wrappingKey: await deriveWrappingKey(slot.slotSecret, newServerSecret) }],
  });
  // The last tap names the parts of the history sent ahead of it (key-change-client.ts); this run sends none.
  const parts = await keyChangePartsTarget(snapshot.rotationId, []);
  const result = await call(ctx, 'POST /configs/key-change/complete', '/configs/key-change/complete', {
    method: 'POST',
    headers: await tap(ctx, req.passkey, 'vault rotate-key complete', { rotationId: snapshot.rotationId, parts }),
    body: JSON.stringify({ rotationId: snapshot.rotationId, configs, history, policies,
      slots: distributed.slots, seals: distributed.seals, serverSecret: toBase64(newServerSecret) }),
  });
  newServerSecret.fill(0);
  return { agentGrantsEnded: result.agentGrantsEnded, configsRotated: result.configsRotated, cekGeneration: generation };
}

async function probe(ctx: Ctx): Promise<Any> {
  const { session } = await unlock(ctx);
  return { opens: true, cekGeneration: session.cekGeneration };
}

async function openPolicy(ctx: Ctx, chain: Chain, cek: CryptoKey, configId: string, teamId: string | null): Promise<Any> {
  const pulled = await chain.spend(`GET /configs/${cut8(configId)}/policy`,
    `/configs/${encodeURIComponent(configId)}/policy${teamQuery(teamId)}`);
  if (!pulled.policy) return null;
  const document = await decryptPolicyRecord(pulled.policy, cek, { storeId: ctx.storeId, configId, teamId });
  return { version: pulled.policy.version, document };
}

/** The org policy, the policy of the config `mint` grants, and with `survey` the machines of every config. */
async function policyRead(ctx: Ctx, req: Any): Promise<Any> {
  const { cek, chain } = await unlock(ctx);
  const configs: Any[] = (await chain.spend('GET /configs', '/configs')).configs ?? [];
  const org = configs.find((c) => !c.teamId);
  if (!org) throw new Error('org_config_missing: the store lists no org-level config');
  const granted = configs.find((c) => c.teamId);
  const machines: Any[] = [];
  for (const c of req.survey ? configs : []) {
    const teamId = c.teamId ?? null;
    const pulled = await pull(chain, c.configId, teamId);
    const wrap = envelopeConfigKeyWrap(pulled.envelope);
    const fault = envelopeFault(pulled.envelope.envelopeVersion, ENVELOPE_VERSION, Boolean(wrap), cut8(c.configId));
    if (fault) throw new Error(fault);
    const full = await decryptConfigPullPayload(payloadOf(pulled), {
      cek, sdkDerived: await importAesKey(fromBase64(pulled.sdk_derived)),
      binding: { storeId: ctx.storeId, configId: c.configId, teamId },
    });
    // The decrypted payload is flat; only the rebuilt document carries `resources.machines`.
    for (const [name, m] of Object.entries<Any>((fromFullConfig(full) as Any).resources.machines)) {
      machines.push({ name, address: String(m?.ip ?? '') });
    }
  }
  return {
    configId: org.configId, machines,
    policy: await openPolicy(ctx, chain, cek, org.configId, null),
    team: granted ? await openPolicy(ctx, chain, cek, granted.configId, granted.teamId) : null,
  };
}

/** Save the org policy the way web/src/api/config-session.ts `pushPolicy` does, then read it back. */
async function policySave(ctx: Ctx, req: Any): Promise<Any> {
  PolicyDocumentSchema.parse(req.document);
  const { cek, chain, session } = await unlock(ctx);
  const sealed = await encryptPolicyRecord(req.document, cek, {
    storeId: ctx.storeId, configId: req.configId, teamId: null,
    version: req.baseVersion + 1, cekGeneration: session.cekGeneration,
  });
  const saved = await call(ctx, `PUT /configs/${cut8(req.configId)}/policy`,
    `/configs/${encodeURIComponent(req.configId)}/policy`, {
      method: 'PUT',
      body: JSON.stringify({ storeId: ctx.storeId, baseVersion: req.baseVersion,
        cekGeneration: sealed.cekGeneration, blob: sealed.blob }),
    });
  if (saved.status === 'pending') return { held: true, id: saved.id, applyAfter: saved.applyAfter ?? null };
  return { held: false, policy: await openPolicy(ctx, chain, cek, req.configId, null) };
}

/** The executor's own decision (packages/shared/src/policy) over a document not saved yet; no request. */
async function policyDecide(_ctx: Ctx, req: Any): Promise<Any> {
  const parse = (doc: Any) => (doc ? PolicyDocumentSchema.parse(doc) : undefined);
  const policy = mergePolicies(parse(req.document), parse(req.team));
  return { decisions: req.principals.map((p: Any) =>
    evaluateEffectivePolicy(policy, { userEmail: p.email, orgRole: p.role, commandPath: req.command })) };
}

async function main(): Promise<void> {
  const origin = need('AGP_ORIGIN');
  if (!/^https:\/\/bench(-[a-z]+)?\.rediacc\.cloud$/.test(origin)) throw new Error('AGP_ORIGIN is not a bench origin');
  const ctx: Ctx = {
    origin, orgId: need('AGP_ORG_ID'), storeId: need('AGP_STORE_ID'),
    cookies: need('AGP_COOKIES'), code: need('AGP_RECOVERY_CODE'),
  };
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const req = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  const modes: Record<string, (c: Ctx, r: Any) => Promise<Any>> = {
    mint, rotate, probe, 'key-check': keyCheck, 'passkey-new': async () => newPasskey(),
    'passkey-add': passkeyAdd, 'passkey-remove': passkeyRemove,
    'member-key': memberKey, 'member-seal': memberSeal, 'member-accept': memberAccept,
    'policy-read': policyRead, 'policy-save': policySave, 'policy-decide': policyDecide,
  };
  const run = modes[req.mode];
  if (!run) throw new Error(`unknown mode ${String(req.mode)}`);
  console.log(JSON.stringify(await run(ctx, req)));
}

main().catch((err: unknown) => {
  // The message names a step and an HTTP status, never the code, a cookie, a key or S.
  console.error(`agent-grant-proof: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
"""


class ProofError(RuntimeError):
    """A failed expectation or a refused step; `rc` is the exit status. The message never carries a secret."""

    def __init__(self, message: str, rc: int = 1) -> None:
        super().__init__(message)
        self.rc = rc


@dataclasses.dataclass(frozen=True)
class Grant:
    grant_id: str
    bearer: str = dataclasses.field(repr=False)
    leaf_count: int = 0


class Portal(login_bench.AccountApi):
    """The bench account under one cookie store, with the DELETE the revocation routes take."""

    def __init__(self, server: str) -> None:
        super().__init__(server)
        self.server = server

    def delete(self, route: str) -> tuple[int, dict]:
        return self._call("DELETE", route, None)

    def cookie_header(self) -> str:
        return "; ".join("%s=%s" % kv for kv in self.cookies.items())


@dataclasses.dataclass(frozen=True)
class Seat:
    """One signed-in bench identity: its elevated session and the recovery code of its own slot in the store."""

    account: Portal
    code: str = dataclasses.field(repr=False)
    label: str = "owner"
    email: str = dataclasses.field(default="", repr=False)


def cut(value: object) -> str:
    return str(value)[:8]


def usage(verbs: Sequence[str] = VERBS, prog: str = "agent_grant_proof") -> str:
    legs = " [--leg %s (cascade, check)]" % "|".join(LEGS) if tuple(verbs) == VERBS else ""
    return "usage: %s %s --config <bench config>%s" % (prog, "|".join(verbs), legs)


class Args(typing.NamedTuple):
    verb: str
    region: str
    legs: tuple[str, ...] = LEGS


def parse_args(
    argv: Sequence[str], verbs: Sequence[str] = VERBS, prog: str = "agent_grant_proof"
) -> Args:
    """`<verb> --config <name>`, and for `cascade` and `check` an optional `--leg member|key`; a ProofError (rc 2) for anything else. `verbs` and `prog` let a sibling module (`rediacc_ci.ops.live_proof_checks_mcp`) reuse the config-to-region rule with its own verbs."""
    args = list(argv)
    legs: tuple[str, ...] = LEGS
    if len(args) == ARGC_LEG and args[0] in ("cascade", "check") and args[3] == "--leg":
        if args[4] not in LEGS:
            raise ProofError(usage(verbs, prog), rc=2)
        legs = (args[4],)
        args = args[:ARGC]
    if len(args) != ARGC or args[0] not in verbs or args[1] != "--config":
        raise ProofError(usage(verbs, prog), rc=2)
    by_config = {config: region for region, config in login_bench.REGION_CONFIGS.items()}
    region = by_config.get(args[2])
    if region is None:
        raise ProofError(
            "%s names no bench config (one of %s)" % (args[2], ", ".join(sorted(by_config))), rc=2
        )
    return Args(args[0], region, legs)


def mcp_url(server: str, grant_id: str) -> str:
    """The bench MCP Worker's grant URL: `mcp.` before the bench account host, the rule rediacc_ci.deploy.deploy_mcp renders the bench routes by."""
    return "https://mcp.%s/g/%s" % (urlsplit(server).netloc, quote(grant_id, safe="_-"))


def tool_call_body(tool: str, request_id: int) -> bytes:
    return json.dumps(
        {
            "jsonrpc": "2.0",
            "id": request_id,
            "method": "tools/call",
            "params": {"name": tool, "arguments": {}},
        }
    ).encode()


def _message(body: str) -> object:
    """The JSON-RPC message of a JSON answer, or of the last `data:` line of an event stream."""
    text = body.strip()
    if not text.startswith("{"):
        lines = [ln[5:].strip() for ln in text.splitlines() if ln.startswith("data:")]
        text = lines[-1] if lines else ""
    try:
        return json.loads(text)
    except ValueError:
        return None


def _error_detail(content: object) -> str:
    """` (executorCode X, executorStatus N: message)` from a tool error's structured content, or "" when it carries none of them. A bare `SERVER_ERROR` has seven origins in packages/shared/src/mcp-host/call.ts (no capacity, a relocated executor, an executor refusal or failure, an unknown answer shape, the rate limiter, a missing binding, no answer), and the code alone names none of them: the message and the executor's own code and status do."""
    if not isinstance(content, dict):
        return ""
    parts = [
        "%s %s" % (key, content[key])
        for key in ("executorCode", "executorStatus")
        if content.get(key) is not None
    ]
    message = content.get("message")
    said = " ".join(message.split())[:DETAIL_MAX] if isinstance(message, str) else ""
    detail = ", ".join(parts)
    if said:
        detail = "%s: %s" % (detail, said) if detail else said
    return " (%s)" % detail if detail else ""


def call_outcome(status: int, body: str) -> tuple[str, str]:
    """(`opened` | `refused` | `error`, a short why) for one `tools/call` answer of the MCP Worker.

    A grant that no longer resolves (revoked, cascaded, unknown) gets the bare 401 (packages/shared/src/mcp-host/transport.ts); a grant the Worker still resolves but that stopped serving answers a tool result whose code starts `REDIACC_GRANT_`. A tool result that is not an error is the grant opening. A POLICY_DENIED tool error is the policy refusing, not the grant (`POLICY`). Everything else (a JSON-RPC error, a tool error, another status, an unreadable body) is an error. Neither of those two passes an expectation."""
    if status == HTTP_UNAUTHORIZED:
        return REFUSED, "HTTP 401"
    if status != HTTP_OK:
        return ERROR, "HTTP %d" % status
    message = _message(body)
    if not isinstance(message, dict):
        return ERROR, "an unreadable answer"
    if "error" in message:
        err = message.get("error")
        return ERROR, "JSON-RPC error %s" % (err.get("code") if isinstance(err, dict) else err)
    result = message.get("result")
    if not isinstance(result, dict):
        return ERROR, "no result"
    content = result.get("structuredContent")
    code = content.get("code") if isinstance(content, dict) else None
    if isinstance(code, str) and code.startswith(GRANT_ENDED_PREFIX):
        return REFUSED, code
    if code == POLICY_CODE:
        said = content.get("message") if isinstance(content, dict) else None
        return POLICY, "%s: %s" % (code, said) if isinstance(said, str) and said else code
    if result.get("isError"):
        return ERROR, "tool error %s%s" % (code or "without a code", _error_detail(content))
    return OPENED, "a tool result"


def find_grant(listing: dict, grant_id: str) -> dict | None:
    grants = listing.get("grants")
    if not isinstance(grants, list):
        return None
    return next((g for g in grants if isinstance(g, dict) and g.get("id") == grant_id), None)


def judge_row(row: dict | None, grant_id: str, reason: str | None) -> str | None:
    """Why the grant row breaks the expectation (live with leaf keys when `reason` is None, else revoked for `reason`), or None."""
    if row is None:
        return "grant %s is not in the store's listing" % cut(grant_id)
    if reason is None:
        if row.get("revokedAt") is not None:
            return "grant %s reads revoked (%s)" % (cut(grant_id), row.get("revokedReason"))
        leaves = row.get("leafCount")
        if not isinstance(leaves, int) or isinstance(leaves, bool) or leaves < 1:
            return "grant %s carries no leaf keys (leafCount %r)" % (cut(grant_id), leaves)
        return None
    if row.get("revokedAt") is None:
        return "grant %s still reads live, expected revoked for %s" % (cut(grant_id), reason)
    if row.get("revokedReason") != reason:
        return "grant %s reads revoked for %r, expected %s" % (
            cut(grant_id),
            row.get("revokedReason"),
            reason,
        )
    return None


# ── the policy ───────────────────────────────────────────────────────────


@dataclasses.dataclass
class PolicyEdit:
    """The temporary rule of one run. `original` is the document found (None: no record), `saved` the one with the rule, `answered` whether the save's outcome is known."""

    config_id: str
    email: str = dataclasses.field(repr=False)
    original: dict | None = dataclasses.field(repr=False)
    baseline: dict = dataclasses.field(repr=False)
    saved: dict = dataclasses.field(repr=False)
    answered: bool = False


def no_policy_equivalent(members: Sequence[dict]) -> dict:
    """The document that decides as a missing record does (packages/shared/src/policy/evaluate.ts MISSING_POLICY_DEFAULT): each present owner and admin runs everything, everyone else nothing. `allowGrandRepos` stays unset, since the executor refuses a grand-repo change with no record (cli services/serve/policy.ts `noPolicyGrandRefusal`)."""
    full = {"commands": {"allow": ["*"]}, "allowClusterOps": True}
    return {
        "version": 1,
        "defaults": {"commands": {"allow": []}},
        "users": {
            m["email"]: copy.deepcopy(full) for m in members if m.get("role") in ("owner", "admin")
        },
    }


def with_member_rule(document: dict, email: str) -> dict:
    """`document` with COMMAND added to the allow list of `email`'s own rule; every other key as it was."""
    out = copy.deepcopy(document)
    rule = out.setdefault("users", {}).setdefault(email, {})
    allow = rule.setdefault("commands", {"allow": []})["allow"]
    if COMMAND not in allow:
        allow.append(COMMAND)
    return out


def without_member_rule(current: dict, edit: PolicyEdit) -> dict:
    """The document to write back over `current`: the baseline when nobody else changed the record, else `current` with only the member's rule put back. A ProofError when that rule itself was changed."""
    if current == edit.saved:
        return copy.deepcopy(edit.baseline)
    users = current.get("users") or {}
    if users.get(edit.email) != edit.saved["users"][edit.email]:
        raise ProofError("the member's rule was changed by someone else during the run")
    out = copy.deepcopy(current)
    before = (edit.baseline.get("users") or {}).get(edit.email)
    if before is None:
        del out["users"][edit.email]
        if not out["users"] and "users" not in edit.baseline:
            del out["users"]
    else:
        out["users"][edit.email] = copy.deepcopy(before)
    return out


def refuse_real_machines(machines: object) -> None:
    """A ProofError when the store holds a machine the key change must never touch: one named hostinger, or one whose address is not a private IP."""
    if not isinstance(machines, list) or not machines:
        # The agent store's fixture always holds machines, so none means the survey did not see them.
        raise ProofError("the store survey found no machine, so it cannot tell whose store this is")
    for machine in machines:
        name, address = str(machine.get("name")), str(machine.get("address"))
        try:
            ip = ipaddress.ip_address(address)
            private = any(ip in net for net in PRIVATE_NETWORKS)
        except ValueError:
            private = False
        if PROTECTED_MACHINE in name.lower() or not private:
            raise ProofError(
                "the store holds machine %r, which is not a bench fixture on a private address; "
                "this check changes the store key and never runs on a store of real machines"
                % name,
                rc=2,
            )


def refuse_foreign_store(orgs: Sequence[dict], state: Mapping[str, object], store_id: str) -> str:
    """The server's name of the recorded org; a ProofError (rc 2) unless it is an `Agent bench` one and its store is the recorded one."""
    org = next((o for o in orgs if o.get("id") == state.get("orgId")), None)
    name = str(org.get("name") or "") if org else ""
    if not bench_store.AGENT_ORG_PATTERN.match(name):
        raise ProofError(
            "org %s is not an agent bench org by the server's own name for it; this check changes "
            "the store key and runs on the agent store only" % cut(state.get("orgId")),
            rc=2,
        )
    if state.get("store") != cut(store_id):
        raise ProofError(
            "the agent org's store %s is not the recorded store %s"
            % (cut(store_id), state.get("store")),
            rc=2,
        )
    return name


# ── the run's passkey ────────────────────────────────────────────────────


@dataclasses.dataclass
class RunPasskey:
    """The passkey this run enrols on the owner. `key` is its private half, `answered` whether the enrolment's outcome is known."""

    key: dict = dataclasses.field(repr=False)
    answered: bool = False


def write_passkey(path: str, store_id: str, key: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump({"storeId": store_id, "passkey": key}, fh)


def read_passkey(path: str, store_id: str) -> dict | None:
    """The passkey an earlier run left recorded for this store, None when there is none; a ProofError (rc 2) for a record of another store or an unreadable one, which is never dropped."""
    try:
        with open(path, encoding="utf-8") as fh:
            record = json.load(fh)
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        record = None
    if not isinstance(record, dict) or record.get("storeId") != store_id:
        raise ProofError("%s holds no passkey of this store; look at it first" % path, rc=2)
    return record["passkey"]


# Why the owner cannot get a passkey for this run, by the server's own answer (PORTAL_TS keyCheck).
NO_PASSKEY_WAY = {
    "tap": "the bench owner already holds a passkey%s, and the server lets another one in, or the old one out, only with a tap of a passkey already held. This run does not hold it, so it cannot approve a key change",
    "separate": "the organization requires a separate approval key%s, which this run does not enrol",
}


class Mcp:
    """`tools/call` on the bench MCP Worker under one grant's bearer."""

    def __init__(self, server: str) -> None:
        self.server = server
        self.sequence = 0

    def call(self, grant: Grant) -> tuple[str, str]:
        self.sequence += 1
        request = https.build_request(
            mcp_url(self.server, grant.grant_id),
            data=tool_call_body(TOOL, self.sequence),
            method="POST",
            headers={
                "Authorization": "Bearer " + grant.bearer,
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream",
            },
        )
        try:
            with https.urlopen(request, timeout=HTTP_TIMEOUT_S) as resp:
                return call_outcome(resp.status, resp.read().decode("utf-8", "replace"))
        except urllib.error.HTTPError as exc:
            with exc:
                return call_outcome(exc.code, exc.read().decode("utf-8", "replace"))
        except OSError as exc:
            return ERROR, "no answer (%s)" % type(exc).__name__


PortalChild = Callable[[Seat, str, str, dict], dict]


def _run_group(
    argv: Sequence[str], cwd: str, env: Mapping[str, str], stdin: str
) -> subprocess.CompletedProcess[str]:
    """Run `argv` in its own process group and kill the whole group when the wait ends early: tsx runs node as its child, and a node left behind could still save a policy after the restore."""
    with subprocess.Popen(
        list(argv),
        cwd=cwd,
        env=dict(env),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        start_new_session=True,
    ) as proc:
        try:
            out, err = proc.communicate(stdin, timeout=CHILD_TIMEOUT_S)
        except BaseException:
            os.killpg(proc.pid, signal.SIGKILL)
            raise
    return subprocess.CompletedProcess(list(argv), proc.returncode, out, err)


def portal_child(seat: Seat, org_id: str, store_id: str, request: dict) -> dict:
    """Run PORTAL_TS for one request; its last stdout line is the JSON answer. The secrets ride the child's environment, the request its stdin."""
    root = paths.repo_root()
    tsx = root.joinpath(*bench_store.TSX_PARTS)
    if not tsx.exists() or not shutil.which("node"):
        raise ProofError("the portal child needs node and %s (npm ci in private/account)" % tsx)
    env = login_bench.base_env(os.environ)
    env.update(
        {
            CHILD_ORIGIN_ENV: seat.account.server,
            CHILD_ORG_ENV: org_id,
            CHILD_STORE_ENV: store_id,
            CHILD_COOKIES_ENV: seat.account.cookie_header(),
            CHILD_CODE_ENV: seat.code,
        }
    )
    mode = request["mode"]
    try:
        done = _run_group(
            [str(tsx), "-e", PORTAL_TS],
            str(root.joinpath(*bench_store.E2E_PARTS)),
            env,
            json.dumps(request),
        )
    except subprocess.TimeoutExpired:
        raise ProofError("the portal child (%s) ran past %d s" % (mode, CHILD_TIMEOUT_S)) from None
    if done.returncode != 0:
        why = (done.stderr.strip().splitlines() or ["exit %d" % done.returncode])[-1]
        raise ProofError("the portal child (%s, %s) failed: %s" % (mode, seat.label, why))
    lines = done.stdout.strip().splitlines()
    try:
        answer = json.loads(lines[-1]) if lines else None
    except ValueError:
        answer = None
    if not isinstance(answer, dict):
        raise ProofError("the portal child (%s) answered no JSON line" % mode)
    return answer


def _elevate(seat: Seat, region: str) -> None:
    login_bench.elevate(
        seat.account,
        seat.email,
        login_bench.base_env(os.environ),
        login_bench._subprocess_capture,
        region=region,
    )


@dataclasses.dataclass
class Bench:
    """The collaborators of one run; the tests replace each."""

    region: str
    org_id: str
    store_id: str
    owner: Seat
    mcp: Mcp
    child: PortalChild = portal_child
    sleep: Callable[[float], None] = time.sleep
    member: Seat | None = None
    elevate: Callable[[Seat, str], None] = _elevate
    policy: PolicyEdit | None = None
    # A fresh authenticator code of the owner, which the enrolment spends.
    owner_code: Callable[[], str] | None = None
    # The same of the second member, whose join takes a session raised with it.
    member_code: Callable[[], str] | None = None
    # The name the server gives the org of the store; the run's passkey is made for an agent bench org only.
    org_name: str = ""
    member_email: str = dataclasses.field(default="", repr=False)
    passkey_path: str = ""
    passkey: RunPasskey | None = None
    minted: list[tuple[Seat, Grant]] = dataclasses.field(default_factory=list)
    ended: set[str] = dataclasses.field(default_factory=set)

    def mint(self, seat: Seat, label: str) -> Grant:
        answer = self.child(
            seat, self.org_id, self.store_id, {"mode": "mint", "label": LABEL % label}
        )
        grant_id, bearer = str(answer.get("grantId") or ""), str(answer.get("bearer") or "")
        if not grant_id or not bearer.startswith("rmcp_%s." % grant_id):
            raise ProofError("the mint (%s) answered no grant id and bearer" % seat.label)
        leaves = answer.get("leafCount")
        grant = Grant(grant_id, bearer, leaves if isinstance(leaves, int) else 0)
        self.minted.append((seat, grant))
        log.step(
            "minted grant %s (%s, %d leaf keys)" % (cut(grant_id), seat.label, grant.leaf_count)
        )
        return grant

    def ask(self, mode: str, **request: object) -> dict:
        """One request of the owner's portal child."""
        return self.child(self.owner, self.org_id, self.store_id, {"mode": mode, **request})

    def org_members(self) -> list[dict]:
        members: list[dict] = []
        cursor = ""
        while True:
            status, page = self.owner.account.get(
                "%smembers?limit=100%s"
                % (bench_store.ORG_API, "&cursor=" + quote(cursor, safe="") if cursor else "")
            )
            if status != HTTP_OK or not isinstance(page.get("members"), list):
                raise ProofError("GET /portal/org/members answered HTTP %d" % status)
            members += [m for m in page["members"] if isinstance(m, dict)]
            cursor = str(page.get("nextCursor") or "")
            if not cursor:
                return members

    def decisions(self, document: object, team: object, principals: Sequence[dict]) -> list[dict]:
        """The executor's evaluation of COMMAND for each principal under `document` (None: no record)."""
        answer = self.ask(
            "policy-decide",
            document=document,
            team=team,
            command=COMMAND,
            principals=[{"email": p["email"], "role": p["role"]} for p in principals],
        ).get("decisions")
        if not isinstance(answer, list) or len(answer) != len(principals):
            raise ProofError("the policy evaluation answered no decision per principal")
        return answer

    def save_policy(self, config_id: str, document: dict, base_version: int) -> dict:
        """Save the org policy; one fresh elevation when the ten-minute one ran out."""
        request = {"configId": config_id, "document": document, "baseVersion": base_version}
        try:
            return self.ask("policy-save", **request)
        except ProofError as exc:
            if REAUTH_TEXT not in str(exc):
                raise
        self.elevate(self.owner, self.region)
        return self.ask("policy-save", **request)

    def allow_member(self) -> None:
        """Save the rule that lets the member run COMMAND, recording first what the restore needs."""
        if self.member is None:
            raise ProofError("no member to write a rule for")
        found = self.ask("policy-read")
        members = self.org_members()
        wanted = self.member.email.strip().lower()
        member = next((m for m in members if str(m.get("email")).lower() == wanted), None)
        owner = next(
            (m for m in members if str(m.get("email")).lower() == self.owner.email.strip().lower()),
            None,
        )
        if member is None or owner is None:
            raise ProofError("the owner or the second member is not in the agent org")
        record = found.get("policy")
        original = record["document"] if isinstance(record, dict) else None
        version = record["version"] if isinstance(record, dict) else 0
        team = found["team"]["document"] if isinstance(found.get("team"), dict) else None
        baseline = original if original is not None else no_policy_equivalent(members)
        saved = with_member_rule(baseline, member["email"])
        people = (("member", member), ("owner", owner))
        for (who, _), decision in zip(
            people, self.decisions(saved, team, [p for _, p in people]), strict=True
        ):
            if decision.get("allowed") is not True:
                raise ProofError(
                    'the store\'s policy keeps "%s" from the %s even with the rule (%s); nothing was changed'
                    % (COMMAND, who, decision.get("reason"))
                )
        if saved == original:
            log.warn(
                'the member already has a rule for "%s" (a killed run may have left it); it stays'
                % COMMAND
            )
            return
        edit = PolicyEdit(str(found["configId"]), member["email"], original, baseline, saved)
        self.policy = edit
        answer = self.save_policy(edit.config_id, saved, version)
        edit.answered = True
        if answer.get("held"):
            self._cancel_held(answer)
        if (answer.get("policy") or {}).get("document") != saved:
            raise ProofError("the saved policy does not read back as it was written")
        log.step('the policy admits the member to "%s"' % COMMAND)

    def _cancel_held(self, answer: dict) -> typing.NoReturn:
        """The organization's security level held the save: withdraw it, so it cannot apply later, and stop."""
        change = str(answer.get("id") or "")
        when = answer.get("applyAfter")
        status, _ = self.owner.account.post(
            "%ssecurity/changes/%s/cancel" % (bench_store.ORG_API, quote(change, safe=""))
        )
        raise ProofError(
            "the organization's security level holds a policy change %s, so the member's rule is not "
            "in force; nothing was removed. The held change %s %s"
            % (
                "until %s" % when if when else "for a second approver",
                cut(change),
                "was cancelled"
                if status == HTTP_OK
                else "could NOT be cancelled (HTTP %d): cancel it on the org security page"
                % status,
            )
        )

    def expect_rule_stands(self) -> None:
        """The stored policy still admits the member, so a refused call is the grant's end and not a missing rule."""
        if self.member is None:
            raise ProofError("no member whose rule could stand")
        found = self.ask("policy-read")
        document = (found.get("policy") or {}).get("document")
        team = (found.get("team") or {}).get("document")
        email = self.policy.email if self.policy else self.member.email.strip().lower()
        (decision,) = self.decisions(document, team, [{"email": email, "role": "member"}])
        if decision.get("allowed") is not True:
            raise ProofError(
                "the policy no longer admits the member (%s), so the refused call does not prove "
                "that the grant ended" % decision.get("reason")
            )
        log.success("the policy still admits the member, so the refusal is the grant's")

    def restore_policy(self) -> None:
        """Put the policy back and print the outcome; a ProofError when it could not be. Safe to repeat."""
        edit = self.policy
        if edit is None:
            return
        if not edit.answered:
            self.sleep(SETTLE_S)
        for attempt in range(RESTORE_ATTEMPTS):
            record = self.ask("policy-read").get("policy")
            if record is None and edit.original is None:
                outcome = "the store has no policy record, as before"
                break
            if not isinstance(record, dict):
                raise ProofError("the policy record is gone")
            if record["document"] == edit.original:
                outcome = "the record reads as before (v%s)" % record["version"]
                break
            if edit.original is None and record["document"] == edit.baseline:
                outcome = "the rule is out (v%s)" % record["version"]
                break
            target = without_member_rule(record["document"], edit)
            try:
                answer = self.save_policy(edit.config_id, target, record["version"])
            except ProofError as exc:
                moved = any(text in str(exc) for text in CONFLICT_TEXTS)
                if moved and attempt + 1 < RESTORE_ATTEMPTS:
                    continue
                raise
            if answer.get("held"):
                self._cancel_held(answer)
            now = answer.get("policy") or {}
            if now.get("document") != target:
                raise ProofError("the restored policy does not read back as it was written")
            outcome = (
                "the record reads as before (v%s)" % now.get("version")
                if target == edit.original
                else "only the member's rule was taken out (v%s)" % now.get("version")
            )
            break
        self.policy = None
        log.success("policy restored: %s" % outcome)
        if edit.original is None and record is not None:
            log.warn(
                "the store had no policy record and the server deletes none: the one left behind "
                "decides as none did (owners and admins run everything, members nothing)"
            )

    def policy_left(self) -> bool:
        """The cleanup's restore: True when the policy could not be put back (the failure is logged)."""
        try:
            self.restore_policy()
        except (ProofError, LoginError, OSError, LookupError, TypeError, AttributeError) as exc:
            log.error("cleanup: restoring the policy failed: %s" % (exc or type(exc).__name__))
            return True
        return False

    def survey(self) -> None:
        """Refuse a store that holds a real machine, before anything in it changes."""
        refuse_real_machines(self.ask("policy-read", survey=True).get("machines"))

    def check_key_leg(self) -> None:
        """A ProofError unless the owner can enrol a passkey for this run; one an earlier run left is removed first."""
        left = read_passkey(self.passkey_path, self.store_id)
        if left is not None:
            log.warn("an earlier run left its passkey behind: removing it")
            self.passkey = RunPasskey(left, answered=True)
            self.remove_passkey()
        state = self.ask("key-check")
        way, bound = state.get("way"), state.get("bound")
        if way != "code":
            where = " in this store" if bound else " in another store" if way == "tap" else ""
            why = NO_PASSKEY_WAY.get(str(way), "the server names no way to add a passkey%s")
            raise ProofError(
                "the key leg cannot run: %s; nothing was changed" % (why % where), rc=2
            )
        log.success(
            "the owner holds no passkey, so this run can enrol one with an authenticator code"
        )

    def enrol_passkey(self) -> None:
        if not bench_store.AGENT_ORG_PATTERN.match(self.org_name):
            raise ProofError(
                "org %s is not an agent bench org; the software passkey is for the made-up accounts "
                "of the bench only" % cut(self.org_id),
                rc=2,
            )
        if self.owner_code is None:
            raise ProofError("no authenticator code to enrol a passkey with")
        key = self.ask("passkey-new")
        write_passkey(self.passkey_path, self.store_id, key)
        self.passkey = RunPasskey(key)
        self.ask("passkey-add", passkey=key, code=self.owner_code())
        self.passkey.answered = True
        log.step("enrolled a passkey for this run on the bench owner")

    def remove_passkey(self) -> None:
        """Remove the run's passkey and print the outcome; a ProofError when it could not be. Safe to repeat."""
        held = self.passkey
        if held is None:
            return
        if not held.answered:
            self.sleep(SETTLE_S)
        try:
            answer = self.ask("passkey-remove", passkey=held.key)
        except ProofError as exc:
            if REAUTH_TEXT not in str(exc):
                raise
            self.elevate(self.owner, self.region)
            answer = self.ask("passkey-remove", passkey=held.key)
        self.passkey = None
        os.unlink(self.passkey_path)
        log.success(
            "the run's passkey was removed from the bench owner"
            if answer.get("removed")
            else "the store holds no passkey of this run"
        )

    def passkey_left(self) -> bool:
        """The cleanup's removal: True when the passkey may still be enrolled (the failure is logged)."""
        try:
            self.remove_passkey()
        except (ProofError, LoginError, OSError, LookupError, TypeError, AttributeError) as exc:
            log.error(
                "cleanup: removing the run's passkey failed: %s" % (exc or type(exc).__name__)
            )
            return True
        return False

    def member_id(self) -> str:
        """The second member's user id in the agent org; a ProofError when they are not in it."""
        wanted = self.member_email.strip().lower()
        for person in self.org_members():
            if wanted and str(person.get("email")).lower() == wanted:
                return str(person["userId"])
        raise ProofError(
            "the second bench member is not in the agent org; invite them on the portal's "
            "organization members page first (this tool joins them to the store only)",
            rc=2,
        )

    def in_store(self, user_id: str) -> bool:
        status, answer = self.owner.account.get(
            "%s?storeId=%s" % (STORE_MEMBERS_API, quote(self.store_id))
        )
        if status != HTTP_OK or not isinstance(answer.get("members"), list):
            raise ProofError("GET /configs/members answered HTTP %d" % status)
        return any(m.get("userId") == user_id for m in answer["members"])

    def remove_member(self, user_id: str) -> None:
        status, _ = self.owner.account.delete(
            "%s%s?storeId=%s" % (MEMBERS_API, quote(user_id, safe=""), quote(self.store_id))
        )
        if status != HTTP_OK:
            raise ProofError("DELETE /configs/members/%s answered HTTP %d" % (cut(user_id), status))

    def of_member(self, mode: str) -> dict:
        if self.member is None:
            raise ProofError("no second member is signed in")
        return self.child(self.member, self.org_id, self.store_id, {"mode": mode})

    def raise_member(self) -> None:
        """The member's session raised with their authenticator: joining a store takes it, and the reauth mail is not enough (private/account/src/middleware/elevated.ts `joinRefusal`)."""
        if self.member is None or self.member_code is None:
            raise ProofError("no authenticator code to raise the member's session with")
        log.step("waiting %d s, so the member's reauth keeps the server's limit" % SIGN_IN_WINDOW_S)
        self.sleep(SIGN_IN_WINDOW_S)
        status, _ = self.member.account.post(REAUTH_TOTP_API, {"code": self.member_code()})
        if status == HTTP_TOO_MANY:
            raise ProofError(
                "POST /auth/reauth/totp answered HTTP 429: too many tries, wait and rerun"
            )
        if status != HTTP_OK:
            raise ProofError("POST /auth/reauth/totp answered HTTP %d" % status)

    def join_member(self) -> None:
        """The second member in the store with a slot their stored recovery code opens: nothing to do when it does, else a fresh invitation, the owner's seal and the member's accept."""
        user_id = self.member_id()
        if self.in_store(user_id):
            try:
                self.of_member("probe")
            except ProofError as exc:
                log.warn(
                    "the member's recovery code does not open the store (%s): inviting again" % exc
                )
                self.remove_member(user_id)
            else:
                log.success("the second member is in the store and opens it")
                return
        status, _ = self.owner.account.post(
            STORE_MEMBERS_API, {"storeId": self.store_id, "targetUserId": user_id}
        )
        if status != HTTP_CREATED:
            raise ProofError("POST /configs/members answered HTTP %d" % status)
        made = self.of_member("member-key")
        self.ask(
            "member-seal", userId=user_id, spki=made.get("spki"), memberCode=made.get("memberCode")
        )
        self.raise_member()
        self.of_member("member-accept")
        self.of_member("probe")
        log.success("the second member was invited, accepted and opens the store")

    def expect_call(self, grant: Grant, wanted: str, when: str) -> None:
        outcome, why = self.mcp.call(grant)
        if outcome != wanted:
            raise ProofError(
                "%s: the call under grant %s was %s (%s), expected %s"
                % (when, cut(grant.grant_id), outcome, why, wanted)
            )
        log.success("%s: grant %s %s (%s)" % (when, cut(grant.grant_id), outcome, why))

    def row(self, grant: Grant) -> dict | None:
        """The grant's row in the org listing the owner reads (`GET /agent-grants/org`, owners and admins)."""
        status, listing = self.owner.account.get(
            "%s/org?storeId=%s&limit=100" % (GRANTS_API, quote(self.store_id))
        )
        if status != HTTP_OK:
            raise ProofError("GET /agent-grants/org answered HTTP %d" % status)
        return find_grant(listing, grant.grant_id)

    def expect_row(self, grant: Grant, reason: str | None) -> None:
        why = judge_row(self.row(grant), grant.grant_id, reason)
        if why is not None:
            raise ProofError(why)
        if reason is not None:
            self.ended.add(grant.grant_id)
        log.success(
            "grant %s row reads %s" % (cut(grant.grant_id), reason or "live with its leaf keys")
        )

    def revoke(self, seat: Seat, grant: Grant) -> int:
        status, _ = seat.account.delete(
            "%s/%s?storeId=%s"
            % (GRANTS_API, quote(grant.grant_id, safe="_-"), quote(self.store_id))
        )
        return status

    def cleanup(self) -> list[str]:
        """Revoke every grant this run minted and did not see end. Returns the cut ids of the grants it could not revoke (each failure is logged), so the caller fails the run rather than reporting it held."""
        left: list[str] = []
        for seat, grant in self.minted:
            if grant.grant_id in self.ended:
                continue
            try:
                status = self.revoke(seat, grant)
            except LoginError as exc:
                log.error("cleanup: revoking grant %s failed: %s" % (cut(grant.grant_id), exc))
                left.append(cut(grant.grant_id))
                continue
            if status not in (HTTP_OK, HTTP_NOT_FOUND):
                log.error(
                    "cleanup: revoking grant %s answered HTTP %d" % (cut(grant.grant_id), status)
                )
                left.append(cut(grant.grant_id))
        return left


def rehydrate(bench: Bench) -> None:
    grant = bench.mint(bench.owner, "agent-grant-rehydrate")
    bench.expect_row(grant, None)
    bench.expect_call(grant, OPENED, "a fresh grant")
    log.step("leaving the executor idle for %d s, past its two-minute sleepAfter" % IDLE_WAIT_S)
    bench.sleep(IDLE_WAIT_S)
    bench.expect_call(grant, OPENED, "after the container slept")
    status = bench.revoke(bench.owner, grant)
    if status != HTTP_OK:
        raise ProofError("DELETE /agent-grants/%s answered HTTP %d" % (cut(grant.grant_id), status))
    bench.expect_call(grant, REFUSED, "after the revoke")
    bench.expect_row(grant, REASON_USER)


def _member_user_id(bench: Bench, grant: Grant) -> str:
    row = bench.row(grant)
    user_id = row.get("userId") if isinstance(row, dict) else None
    if not isinstance(user_id, str) or not user_id:
        raise ProofError("the member's grant %s names no user" % cut(grant.grant_id))
    return user_id


def _require_member(bench: Bench) -> None:
    if bench.member is None:
        raise ProofError(
            "the member leg needs a second bench member (%s)" % ", ".join(MEMBER_NAMES), rc=2
        )


def member_leg(bench: Bench) -> None:
    _require_member(bench)
    bench.allow_member()
    member_grant = bench.mint(typing.cast("Seat", bench.member), "agent-grant-cascade member")
    bench.expect_call(member_grant, OPENED, "the member's grant")
    bench.remove_member(_member_user_id(bench, member_grant))
    bench.expect_call(member_grant, REFUSED, "after the member was removed")
    bench.expect_row(member_grant, REASON_MEMBER)
    bench.expect_rule_stands()
    bench.restore_policy()


def key_leg(bench: Bench) -> None:
    if bench.passkey is None:
        raise ProofError("no passkey was enrolled to approve the key change")
    grants = [bench.mint(bench.owner, "agent-grant-cascade key %d" % n) for n in range(KEY_GRANTS)]
    for grant in grants:
        bench.expect_call(grant, OPENED, "before the key change")
    # An elevation that ends between the change's begin and its complete would leave a pending change that blocks the next one.
    log.step("waiting %d s, so a fresh elevation keeps the server's limit" % SIGN_IN_WINDOW_S)
    bench.sleep(SIGN_IN_WINDOW_S)
    bench.elevate(bench.owner, bench.region)
    answer = bench.ask("rotate", passkey=bench.passkey.key)
    ended = answer.get("agentGrantsEnded")
    if not isinstance(ended, int) or isinstance(ended, bool) or ended < len(grants):
        raise ProofError(
            "the key change ended %r agent grants, expected at least %d" % (ended, len(grants))
        )
    log.success(
        "the key change to generation %s ended %d agent grants"
        % (answer.get("cekGeneration"), ended)
    )
    for grant in grants:
        bench.expect_call(grant, REFUSED, "after the key change")
        bench.expect_row(grant, REASON_KEY)
    if bench.ask("probe").get("opens") is not True:
        raise ProofError("the stored recovery code no longer opens the store after the key change")
    log.success("the stored recovery code still opens the store")
    bench.remove_passkey()


def prepare(bench: Bench, legs: Sequence[str]) -> None:
    """Everything that can stop the run, before a leg removes or changes anything: the machines, the owner's way to a passkey, the member's place in the store, and last the enrolment itself."""
    if MEMBER_LEG in legs:
        _require_member(bench)
    bench.survey()
    if KEY_LEG in legs:
        bench.check_key_leg()
    if MEMBER_LEG in legs:
        bench.join_member()
    if KEY_LEG in legs:
        bench.enrol_passkey()


def cascade(bench: Bench, legs: Sequence[str] = LEGS) -> None:
    """The legs in order, stopping at the first that fails; one verdict line per leg whatever happens."""
    verdicts = dict.fromkeys(legs, "NOT RUN")
    try:
        prepare(bench, legs)
        for leg in legs:
            verdicts[leg] = "FAILED"
            (member_leg if leg == MEMBER_LEG else key_leg)(bench)
            verdicts[leg] = "PROVEN"
    finally:
        for leg, verdict in verdicts.items():
            (log.success if verdict == "PROVEN" else log.error)(
                "verdict: %s leg %s" % (leg, verdict)
            )


def invite(bench: Bench) -> None:
    _require_member(bench)
    bench.survey()
    bench.join_member()


def check(bench: Bench, legs: Sequence[str] = LEGS) -> None:
    """What a cascade would meet. The only change it can make is to finish removing a passkey an earlier run left."""
    bench.survey()
    if MEMBER_LEG in legs:
        inside = bench.in_store(bench.member_id())
        log.success(
            "the second member is in the agent org and %s"
            % ("in the store" if inside else "not in the store; cascade and invite join them")
        )
    if KEY_LEG in legs:
        bench.check_key_leg()


# ── entry ────────────────────────────────────────────────────────────────


def _sign_in(
    server: str, values: Mapping[str, str], region: str, label: str, org_id: str | None = None
) -> Portal:
    account = Portal(server)
    bench_store.sign_in(account, values, org_id=org_id)
    login_bench.accept_terms(account)
    _elevate(Seat(account, "", label, values[login_bench.EMAIL_ENV]), region)
    log.step("%s holds an elevated two-factor session" % label)
    return account


def member_values(env: Mapping[str, str]) -> dict[str, str] | None:
    """The second member's sign-in values under login_bench's names, plus its recovery code under `code`; None when none is set, a ProofError (rc 2) when only some are."""
    present = [n for n in MEMBER_NAMES if env.get(n) and env.get(n) != login_bench.PLACEHOLDER]
    if not present:
        return None
    if len(present) != len(MEMBER_NAMES):
        missing = sorted(set(MEMBER_NAMES) - set(present))
        raise ProofError(
            "the member values are only partly set; missing %s" % ", ".join(missing), rc=2
        )
    email, password, seed, code = (env[n] for n in MEMBER_NAMES)
    return {
        login_bench.EMAIL_ENV: email,
        login_bench.PW_ENV: password,
        login_bench.TOTP_SEED_ENV: seed,
        "code": code,
    }


def access_env(env: Mapping[str, str]) -> dict[str, str]:
    """The environment of the allowlist refresh, without an inherited Cloudflare credential: bench_access uses any it finds instead of binding its own profile, and one minted for another job is refused (bench 2026-12-23, `Authentication error`)."""
    child = login_bench._with_ci_path(login_bench.base_env(env))
    for name in CF_CREDENTIAL_NAMES:
        child.pop(name, None)
    return child


def _member_seat(
    server: str,
    member: Mapping[str, str],
    region: str,
    sleep: Callable[[float], None] = time.sleep,
) -> Seat:
    """The second member, signed in once the owner's sign-in steps have left the server's window."""
    log.step("waiting %d s, so the second sign-in keeps the server's limit" % SIGN_IN_WINDOW_S)
    sleep(SIGN_IN_WINDOW_S)
    return Seat(
        _sign_in(server, member, region, "the member"),
        member["code"],
        "member",
        member[login_bench.EMAIL_ENV],
    )


def _authenticator_code(seed: str) -> str:
    """A code of a bench identity's authenticator no sign-in on this host has spent."""
    with login_bench.root_login_lock() as held:
        code, window = login_bench.unspent_code(seed, held, time.time, time.sleep)
        held.record(seed, window)
        return code


def open_bench(verb: str, region: str, env: Mapping[str, str], legs: Sequence[str] = LEGS) -> Bench:
    """Every refusal that needs no request first, then the allowlist, the sign-ins and the store lookup."""
    target = login_bench.target_for(region)
    values = login_bench.read_values(env, region)
    code = env.get(bench_store.CODE_ENV) or ""
    if not code or code == login_bench.PLACEHOLDER:
        raise ProofError(
            "%s is not set: `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_store provision "
            "--region %s` provisions the agent store and records its code"
            % (bench_store.CODE_ENV, region),
            rc=2,
        )
    state = bench_store.read_state(region, bench_store.state_dir())
    if state is None:
        raise ProofError(
            "no agent store is recorded for %s: `PYTHONPATH=.ci python3 -m "
            "rediacc_ci.ops.bench_store provision --region %s` records one" % (region, region),
            rc=2,
        )
    wanted = verb == "invite" or (verb in ("cascade", "check") and MEMBER_LEG in legs)
    member = member_values(env) if wanted else None
    if wanted and member is None:
        raise ProofError(
            "the member leg needs a second bench member: %s" % ", ".join(MEMBER_NAMES), rc=2
        )
    subprocess.run(
        [sys.executable, "-m", "rediacc_ci.ops.bench_access", "add-current"],
        env=access_env(env),
        check=False,
    )
    owner = Seat(
        _sign_in(target.server, values, region, "the owner", state["orgId"]),
        code,
        "owner",
        values[login_bench.EMAIL_ENV],
    )
    store_id = bench_store.store_of(owner.account, state["orgId"])
    if store_id is None:
        raise ProofError(
            "org %s recorded for %s has no store" % (cut(state["orgId"]), region), rc=2
        )
    org_name = refuse_foreign_store(bench_store.list_orgs(owner.account), state, store_id)
    seat = None
    if member is not None and verb != "check":
        seat = _member_seat(target.server, member, region)
    return Bench(
        region,
        state["orgId"],
        store_id,
        owner,
        Mcp(target.server),
        member=seat,
        owner_code=lambda: _authenticator_code(values[login_bench.TOTP_SEED_ENV]),
        member_code=(lambda: _authenticator_code(member[login_bench.TOTP_SEED_ENV]))
        if member
        else None,
        org_name=org_name,
        member_email=member[login_bench.EMAIL_ENV] if member else "",
        passkey_path=os.path.join(bench_store.state_dir(), PASSKEY_FILE % region),
    )


def _reexec(argv: Sequence[str], region: str, module: str = SELF) -> int | None:
    """MODULE's entry point (this one unless a sibling passes its own) under REGION's login profile; None when it is already bound."""
    bound = [p for p in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",") if p]
    role = bench_store.PROFILE_ROLE
    foreign = bench_preflight.foreign_profiles(role, region, bound)
    if foreign:
        raise ProofError(
            "%s for %s refuses to run under %s: that profile binds another bench's "
            "credentials" % (module.rsplit(".", 1)[-1], region, ", ".join(foreign)),
            rc=2,
        )
    profile = bench_preflight.profile_for(role, region)
    if profile in bound:
        return None
    return _run_forwarding(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "exec",
            "--profile",
            profile,
            "--",
            sys.executable,
            "-m",
            module,
            *argv,
        ],
        login_bench._with_ci_path(os.environ),
    )


def _run_forwarding(argv: Sequence[str], env: Mapping[str, str]) -> int:
    """Run the re-executed entry point and pass every caught signal on to it: it holds the cleanup, so this process waits for it instead of killing it."""
    with subprocess.Popen(list(argv), env=dict(env)) as proc:
        previous = {
            sig: signal.signal(sig, lambda signum, _frame: proc.send_signal(signum))
            for sig in CAUGHT_SIGNALS
        }
        try:
            rc = proc.wait()
        finally:
            for sig, handler in previous.items():
                signal.signal(sig, handler)
    return rc if rc >= 0 else EXIT_SIGNAL_BASE - rc


def _terminated(signum: int, _frame: object) -> typing.NoReturn:
    """A caught signal as an exception, so `main`'s cleanup runs before the process dies; the next ones are ignored, so none cuts that cleanup short."""
    for sig in CAUGHT_SIGNALS:
        signal.signal(sig, signal.SIG_IGN)
    raise ProofError("terminated by signal %d" % signum, rc=EXIT_SIGNAL_BASE + signum)


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0
    bench = None
    rc = 0
    left: list[str] = []
    policy_left = passkey_left = False
    previous = {sig: signal.signal(sig, _terminated) for sig in CAUGHT_SIGNALS}
    try:
        verb, region, legs = parse_args(args)
        rebound = _reexec(args, region)
        if rebound is not None:
            return rebound
        bench = open_bench(verb, region, os.environ, legs)
        if verb == "rehydrate":
            rehydrate(bench)
        elif verb == "invite":
            invite(bench)
        else:
            (cascade if verb == "cascade" else check)(bench, legs)
    except (ProofError, LoginError) as exc:
        log.error(str(exc))
        rc = exc.rc
    finally:
        for sig in CAUGHT_SIGNALS:
            signal.signal(sig, signal.SIG_IGN)
        try:
            if bench is not None:
                policy_left = bench.policy_left()
                left = bench.cleanup()
                passkey_left = bench.passkey_left()
        finally:
            for sig, handler in previous.items():
                signal.signal(sig, handler)
    if policy_left:
        log.error(
            "agent-grant %s: the member's temporary rule may still be in the %s agent store's "
            "policy; remove it on the portal's Permissions page" % (verb, region)
        )
        rc = rc or 1
    if passkey_left:
        log.error(
            "agent-grant %s: the run's passkey may still be enrolled on the %s bench owner. Its key "
            "is kept in %s, so `check --leg key` removes it; do not delete that file"
            % (verb, region, bench.passkey_path if bench else "")
        )
        rc = rc or 1
    if left:
        log.error(
            "agent-grant %s: grant(s) %s may still be live on the %s bench: the revoke in the "
            "cleanup failed" % (verb, ", ".join(left), region)
        )
        return rc or 1
    if rc:
        return rc
    only = "" if legs == LEGS else " (%s leg only)" % legs[0]
    log.success("agent-grant %s%s held on the %s bench" % (verb, only, region))
    return 0


if __name__ == "__main__":
    sys.exit(main())
