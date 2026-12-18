"""The live proof of agent grants on a bench (agent/plans/PLAN-rmcp-agent-grants.md, boxes LB-eu and LB-cascade).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.agent_grant_proof rehydrate --config eu-bench
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.agent_grant_proof cascade --config eu-bench

The registry checks `agent-grant-rehydrate` and `agent-grant-cascade` (.ci/config/proof-tiers.json `tiers.live.checks`) run these verbs through `rediacc_ci.ops.live_proof record`, which fills `--config` with the bench's rdc config (`eu-bench`, or `us-bench` and `asia-bench` for a `--region` run); the config names the bench region and nothing else.

WHAT IS PROVED, against today's design. A grant is cut the way the portal cuts it (private/account/web/src/lib/agent-grant-create.ts): a slice of the leaf keys of one config, the policy keys of that config and of the org-level config, and the grant's intent key (the key the executor seals the grant's config changes under for approval), wrapped under the slot key the split secret `S` derives (`wrapSliceForAgentGrant`). The server receives that wrap and the hash of the auth tag, never `S`, a content key or the CEK. The grant is used the way a remote MCP client uses it: `tools/call` on the bench MCP Worker (`https://mcp.<bench host>/g/<grantId>`, bearer `rmcp_<grantId>.<S>`), which forwards to the org executor container behind the bench proxy.

  rehydrate (LB-eu): a read-only grant opens (`machine_list` answers) and its row lists a non-zero `leafCount` (a slice, never a content-key wrap); the container is left idle for IDLE_WAIT_S, a minute past its two-minute `sleepAfter` (workers/proxy/src/org-executor.ts), and the next call opens again, so the session was rebuilt from `S` and the wrapped slice alone; the holder revokes the grant (`DELETE /agent-grants/<id>`), the next call is refused (the bare 401 the Worker gives a grant that no longer resolves), and the row reads revoked with reason `user_revoked`.

  cascade (LB-cascade), two legs, each ending in refused calls and rows revoked with the cascade's reason:
    member: a grant of a second bench member (the BENCH_GRANT_MEMBER_* values: a member of the agent org and of its store, with its own recovery slot, its own password and TOTP) opens; the store owner removes that member from the store (`DELETE /configs/members/<userId>`); the member's grant is refused and reads `member_removed`. The member stays removed: the next run needs it joined to the store again through the portal's Members invite, and until then its mint is refused and the run fails at that step.
    key: two grants of the owner open; the owner changes the store key the way the key change wizard does (private/account/web/src/components/config/keys/key-change-client.ts: every config, every archived version and every policy record re-encrypted under a new CEK, the new CEK sealed to every member key, the owner's recovery slot re-wrapped under the new server secret); `POST /configs/key-change/complete` reports at least those two grants ended, both are refused and read `key_rotated`, and the stored recovery code still opens the store afterwards.

WHERE IT RUNS. The bench login user (the `bench-login-<region>` profile; the run re-executes under it as rediacc_ci.ops.bench_store does) signs in with its password and TOTP, accepts the current Terms, and elevates through the reauth mail (`login_bench.elevate`): grant creation, member removal and a key change all need a two-factor, elevated session. The store is the agent bench org's (`.ci/cache/bench-store/<region>.json`, written by `bench_store provision`), opened with BENCH_STORE_RECOVERY_CODE. The portal half (unlock, cut, wrap, key change) runs in a `tsx` child in private/account/e2e, where `@rediacc/shared` resolves: its program is PORTAL_TS below, its secrets reach it through its environment and stdin only, and it answers one JSON line. Another session using the agent org's executor during the idle wait keeps the container awake, and the rehydrate leg then proves only a held session.

Every grant this run creates is revoked before it exits, a failed run and a SIGTERM (the runner's step timeout) included; a revoke that fails exits 1 and names the grant, and only a SIGKILL, which no process can catch, leaves a minted grant live. Ids are printed cut to 8 characters; no bearer, secret, code, cookie or seed is printed.

Exit 0: every expectation held and every grant was revoked. 1: an expectation failed, a step was refused or a cleanup revoke failed. 128+N: killed by signal N (SIGTERM) after the cleanup ran. 2: a refusal before anything ran (usage, a missing value, no agent store recorded).
"""

from __future__ import annotations

import dataclasses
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
VERBS = ("rehydrate", "cascade")
API = "/account/api/v1"
GRANTS_API = API + "/agent-grants"
MEMBERS_API = API + "/configs/members/"
# A read-only proxy tool the default scope admits: it reads the grant's config and contacts no machine.
TOOL = "machine_list"
# The container sleeps after two idle minutes (workers/proxy/src/org-executor.ts `sleepAfter = '2m'`); the wait is a minute past it.
IDLE_WAIT_S = 180
HTTP_TIMEOUT_S = 90
CHILD_TIMEOUT_S = 1500
HTTP_OK = 200
HTTP_UNAUTHORIZED = 401
HTTP_NOT_FOUND = 404
ARGC = 3
# A process killed by signal N exits 128+N by the shell's convention.
EXIT_SIGNAL_BASE = 128
GRANT_ENDED_PREFIX = "REDIACC_GRANT_"
OPENED, REFUSED, ERROR = "opened", "refused", "error"
REASON_USER = "user_revoked"
REASON_MEMBER = "member_removed"
REASON_KEY = "key_rotated"
KEY_GRANTS = 2
LABEL = "live-proof %s"
MEMBER_NAMES = (
    "BENCH_GRANT_MEMBER_EMAIL",
    "BENCH_GRANT_MEMBER_PASSWORD",
    "BENCH_GRANT_MEMBER_TOTP_SEED",
    "BENCH_GRANT_MEMBER_RECOVERY_CODE",
)
# The portal child's own variables; every secret rides its environment, never argv.
CHILD_ORIGIN_ENV = "AGP_ORIGIN"
CHILD_ORG_ENV = "AGP_ORG_ID"
CHILD_STORE_ENV = "AGP_STORE_ID"
CHILD_COOKIES_ENV = "AGP_COOKIES"
CHILD_CODE_ENV = "AGP_RECOVERY_CODE"

# The portal half, over fetch with the @rediacc/shared primitives the portal itself uses: `mint` is web/src/lib/agent-grant-create.ts with the cut of web/src/api/config-session.ts `cutScopedSlice`, `rotate` is web/src/components/config/keys/key-change-client.ts `runKeyChange`, `probe` is the recovery unlock alone.
PORTAL_TS = r"""
import {
  cutSliceKeys, decryptPolicyRecord, deriveAgentIntentKey, deriveAuthTag, derivePolicyKey,
  deriveRecoverySlotSecret, deriveWrappingKey, encryptPolicyRecord, ENVELOPE_VERSION,
  formatAgentBearer, fromBase64, hashAuthTag, importAesKey, newAgentGrantSecret, randomBytes,
  runSlicePolicyKey, toBase64, unwrapCekForSlot, unwrapConfigKey, wrapSliceForAgentGrant,
} from '@rediacc/shared/config-crypto';
import {
  distributeNewCek, generateCek, generateServerSecret, reencryptConfig, rotatedConfigKey,
} from '@rediacc/shared/config-crypto/rotation';
import { decryptConfigPullPayload, envelopeConfigKeyWrap, fromFullConfig } from '@rediacc/shared/config-schema';
import { scopedPointers, wireSections } from '@rediacc/shared/config-slices';

type Any = any;
const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const cut8 = (s: string) => String(s).slice(0, 8);

class Refused extends Error {
  constructor(message: string, readonly newServerToken?: string) { super(message); }
}

interface Ctx { origin: string; orgId: string; storeId: string; cookies: string; code: string }

async function call(ctx: Ctx, step: string, path: string, init: Any = {}): Promise<Any> {
  const headers = {
    'Content-Type': 'application/json', 'x-config-envelope': String(ENVELOPE_VERSION),
    'X-Org-Id': ctx.orgId, Cookie: ctx.cookies, ...(init.headers ?? {}),
  };
  const res = await fetch(`${ctx.origin}/account/api/v1${path}`, { ...init, headers });
  let body: Any = {};
  try { body = JSON.parse(await res.text()); } catch { body = {}; }
  if (!res.ok) {
    const named = typeof body?.code === 'string' ? ` ${body.code}` : '';
    const said = typeof body?.error === 'string' ? `: ${body.error.slice(0, 160)}` : '';
    throw new Refused(`${step} answered HTTP ${res.status}${named}${said}`, body?.newServerToken);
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
  return { cek, chain, session, slot: { method: 'recovery', kdfParams: boot.kdfParams, slotSecret } };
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

async function rotate(ctx: Ctx): Promise<Any> {
  const storeId = ctx.storeId;
  const snapshot = await call(ctx, 'POST /configs/key-change/begin', '/configs/key-change/begin', { method: 'POST' });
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
    newCek, storeId, cekGeneration: generation, members: snapshot.members,
    slots: [{ method: slot.method, kdfParams: slot.kdfParams,
      wrappingKey: await deriveWrappingKey(slot.slotSecret, newServerSecret) }],
  });
  const result = await call(ctx, 'POST /configs/key-change/complete', '/configs/key-change/complete', {
    method: 'POST',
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
  const modes: Record<string, (c: Ctx, r: Any) => Promise<Any>> = { mint, rotate, probe };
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


def cut(value: object) -> str:
    return str(value)[:8]


def usage() -> str:
    return "usage: agent_grant_proof %s --config <bench config>" % "|".join(VERBS)


def parse_args(argv: Sequence[str]) -> tuple[str, str]:
    """(verb, region) from `<verb> --config <name>`; a ProofError (rc 2) for anything else."""
    args = list(argv)
    if len(args) != ARGC or args[0] not in VERBS or args[1] != "--config":
        raise ProofError(usage(), rc=2)
    by_config = {config: region for region, config in login_bench.REGION_CONFIGS.items()}
    region = by_config.get(args[2])
    if region is None:
        raise ProofError(
            "%s names no bench config (one of %s)" % (args[2], ", ".join(sorted(by_config))), rc=2
        )
    return args[0], region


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


def call_outcome(status: int, body: str) -> tuple[str, str]:
    """(`opened` | `refused` | `error`, a short why) for one `tools/call` answer of the MCP Worker.

    A grant that no longer resolves (revoked, cascaded, unknown) gets the bare 401 (packages/shared/src/mcp-host/transport.ts); a grant the Worker still resolves but that stopped serving answers a tool result whose code starts `REDIACC_GRANT_`. A tool result that is not an error is the grant opening. Everything else (a JSON-RPC error, a tool error, another status, an unreadable body) is an error, which passes neither expectation."""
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
    if result.get("isError"):
        why = "tool error %s" % (code or "without a code")
        detail = content.get("message") if isinstance(content, dict) else None
        return ERROR, ("%s: %s" % (why, detail)) if isinstance(detail, str) and detail else why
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
            return call_outcome(exc.code, exc.read().decode("utf-8", "replace"))
        except OSError as exc:
            return ERROR, "no answer (%s)" % type(exc).__name__


PortalChild = Callable[[Seat, str, str, dict], dict]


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
        done = subprocess.run(
            [str(tsx), "-e", PORTAL_TS],
            cwd=str(root.joinpath(*bench_store.E2E_PARTS)),
            env=env,
            input=json.dumps(request),
            capture_output=True,
            text=True,
            timeout=CHILD_TIMEOUT_S,
            check=False,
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


def cascade(bench: Bench) -> None:
    if bench.member is None:
        raise ProofError(
            "the member leg needs a second bench member (%s)" % ", ".join(MEMBER_NAMES), rc=2
        )
    member_grant = bench.mint(bench.member, "agent-grant-cascade member")
    bench.expect_call(member_grant, OPENED, "the member's grant")
    user_id = _member_user_id(bench, member_grant)
    status, _ = bench.owner.account.delete(
        "%s%s?storeId=%s" % (MEMBERS_API, quote(user_id, safe=""), quote(bench.store_id))
    )
    if status != HTTP_OK:
        raise ProofError("DELETE /configs/members/%s answered HTTP %d" % (cut(user_id), status))
    bench.expect_call(member_grant, REFUSED, "after the member was removed")
    bench.expect_row(member_grant, REASON_MEMBER)

    grants = [bench.mint(bench.owner, "agent-grant-cascade key %d" % n) for n in range(KEY_GRANTS)]
    for grant in grants:
        bench.expect_call(grant, OPENED, "before the key change")
    answer = bench.child(bench.owner, bench.org_id, bench.store_id, {"mode": "rotate"})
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
    opened = bench.child(bench.owner, bench.org_id, bench.store_id, {"mode": "probe"})
    if opened.get("opens") is not True:
        raise ProofError("the stored recovery code no longer opens the store after the key change")
    log.success(
        "the stored recovery code still opens the store at generation %s"
        % opened.get("cekGeneration")
    )


# ── entry ────────────────────────────────────────────────────────────────


def _sign_in(
    server: str, values: Mapping[str, str], region: str, label: str, org_id: str | None = None
) -> Portal:
    account = Portal(server)
    bench_store.sign_in(account, values, org_id=org_id)
    login_bench.accept_terms(account)
    login_bench.elevate(
        account,
        values[login_bench.EMAIL_ENV],
        login_bench.base_env(os.environ),
        login_bench._subprocess_capture,
        region=region,
    )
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


def open_bench(verb: str, region: str, env: Mapping[str, str]) -> Bench:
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
    member = member_values(env) if verb == "cascade" else None
    if verb == "cascade" and member is None:
        raise ProofError(
            "the cascade's member leg needs a second bench member: %s" % ", ".join(MEMBER_NAMES),
            rc=2,
        )
    subprocess.run(
        [sys.executable, "-m", "rediacc_ci.ops.bench_access", "add-current"],
        env=login_bench._with_ci_path(login_bench.base_env(env)),
        check=False,
    )
    owner = Seat(
        _sign_in(target.server, values, region, "the owner", state["orgId"]), code, "owner"
    )
    store_id = bench_store.store_of(owner.account, state["orgId"])
    if store_id is None:
        raise ProofError(
            "org %s recorded for %s has no store" % (cut(state["orgId"]), region), rc=2
        )
    seat = None
    if member is not None:
        seat = Seat(_sign_in(target.server, member, region, "the member"), member["code"], "member")
    return Bench(region, state["orgId"], store_id, owner, Mcp(target.server), member=seat)


def _reexec(argv: Sequence[str], region: str) -> int | None:
    """This entry point under REGION's login profile; None when it is already bound."""
    bound = [p for p in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",") if p]
    role = bench_store.PROFILE_ROLE
    foreign = bench_preflight.foreign_profiles(role, region, bound)
    if foreign:
        raise ProofError(
            "agent_grant_proof for %s refuses to run under %s: that profile binds another bench's "
            "credentials" % (region, ", ".join(foreign)),
            rc=2,
        )
    profile = bench_preflight.profile_for(role, region)
    if profile in bound:
        return None
    return subprocess.run(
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
            SELF,
            *argv,
        ],
        env=login_bench._with_ci_path(os.environ),
        check=False,
    ).returncode


def _terminated(signum: int, _frame: object) -> typing.NoReturn:
    """SIGTERM (the runner's step timeout) as an exception, so `main`'s cleanup runs before the process dies."""
    raise ProofError("terminated by signal %d" % signum, rc=EXIT_SIGNAL_BASE + signum)


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0
    bench = None
    rc = 0
    left: list[str] = []
    previous = signal.signal(signal.SIGTERM, _terminated)
    try:
        verb, region = parse_args(args)
        rebound = _reexec(args, region)
        if rebound is not None:
            return rebound
        bench = open_bench(verb, region, os.environ)
        (rehydrate if verb == "rehydrate" else cascade)(bench)
    except (ProofError, LoginError) as exc:
        log.error(str(exc))
        rc = exc.rc
    finally:
        signal.signal(signal.SIGTERM, previous)
        if bench is not None:
            left = bench.cleanup()
    if left:
        log.error(
            "agent-grant %s: grant(s) %s may still be live on the %s bench: the revoke in the "
            "cleanup failed" % (verb, ", ".join(left), region)
        )
        return rc or 1
    if rc:
        return rc
    log.success("agent-grant %s held on the %s bench" % (verb, region))
    return 0


if __name__ == "__main__":
    sys.exit(main())
