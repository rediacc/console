"""The live proof of the policy record's clean break on a bench (agent/plans/PLAN-rmcp-policy-record.md, box 355bdf16).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.policy_record_proof --config eu-bench

The registry check `policy-record-roundtrip` (.ci/config/proof-tiers.json `tiers.live.checks`) runs this through `rediacc_ci.ops.live_proof record`, which fills `--config` with the bench's rdc config (`eu-bench`, or `us-bench` and `asia-bench` for a `--region` run); the config names the bench region and nothing else.

WHAT IS PROVED, clause by clause. Every clause runs even after an earlier one failed; the failures are listed together at the end.

  portal round trip: the portal half pushes a marker machine into an agent-store config and pulls it back, at the next version.
  CLI round trip: the CLI built from this tree (`./rdc.sh`, an own XDG config and state directory, `REDIACC_SECRET_STORE=file`) enrolls by `vault enable`, reads the portal's push after `vault refresh`, changes the marker with `config field set`, and the portal half pulls that change.
  old client refused: a pull declaring envelope v3 answers 426 `CONFIG_ENVELOPE_UNSUPPORTED`, and the same pull declaring the current envelope answers 200. The box says "v4 push and pull": the current envelope has since moved past v4, so the round trips run at whatever `ENVELOPE_VERSION` this tree names.
  grant scope: an agent grant of one config is cut and registered, its slice is unwrapped with the agent secret alone and opens its own config (the control), and the second config stays shut: the slice as it is is refused as cut for another config, and every one of its leaf keys, put on the second config's own leaf id, fails to open that leaf while the second config's own leaf key opens the same entry. So the blob is there, and it is the key that fails.

WHAT STANDS IN FOR THE PORTAL. The portal half is not a browser: a `tsx` child in private/account/e2e (PORTAL_TS below) drives the portal's own client library (`@rediacc/shared/config-crypto` and `config-schema`) against the portal's own routes, the way web/src/api/config-session.ts, web/src/lib/agent-grant-create.ts and web/src/pages/ConfigRemote.tsx do. `vault enable` is completed by that child in the page's place (the recovery slot, a device token, the sealed handoff to the CLI's relay code).

WHERE IT RUNS. The bench login user (the `bench-login-<region>` profile; the run re-executes under it) signs in with its password and TOTP, accepts the current Terms and elevates through the reauth mail. The store is the agent bench org's (`.ci/cache/bench-store/<region>.json`, written by `bench_store provision`), opened with BENCH_STORE_RECOVERY_CODE. When the store holds only one config, a second one is created for the run and deleted after it.

CLEAN-UP, on every exit a process can catch: the marker machine is removed from the config, grants carrying this run's label are revoked, the temporary config and this run's API token are deleted, and the CLI's directory is removed. Ids are printed cut to 8 characters; no bearer, secret, code, cookie or token is printed.

Exit 0: every clause held and the clean-up succeeded. 1: a clause or a clean-up step failed (all are listed). 128+N: killed by signal N after the clean-up. 2: a refusal before anything ran.
"""

from __future__ import annotations

import dataclasses
import json
import os
import pathlib
import queue
import re
import secrets
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import typing
import uuid
from collections.abc import Callable, Mapping, Sequence
from urllib.parse import quote

from rediacc_ci import log, paths
from rediacc_ci.ops import agent_grant_proof as agp
from rediacc_ci.ops import bench_preflight, bench_store, login_bench
from rediacc_ci.ops.login_bench import LoginError

SELF = "rediacc_ci.ops.policy_record_proof"
API = "/account/api/v1"
CHILD_TIMEOUT_S = 600
CLI_TIMEOUT_S = 900
LINK_TIMEOUT_S = 900
HTTP_OK = 200
HTTP_CREATED = 201
HTTP_NOT_FOUND = 404
ARGC = 2
OLD_ENVELOPE_STATUS = 426
OLD_ENVELOPE_CODE = "CONFIG_ENVELOPE_UNSUPPORTED"
MARKER = "rmcp-proof"
MARKER_POINTER = "/resources/machines/%s/port" % MARKER
LABEL = "live-proof policy-record %s"
RELAY_LINK = re.compile(r"https://\S+/account/config-remote#\S+")
ENV_ORIGIN, ENV_ORG, ENV_STORE = "PRP_ORIGIN", "PRP_ORG_ID", "PRP_STORE_ID"
ENV_COOKIES, ENV_CODE = "PRP_COOKIES", "PRP_RECOVERY_CODE"

# The grant-scope judgement alone, so a test runs it against real envelopes without a bench.
SCOPE_TS = r"""
async function judgeScope(held, a, b) {
  const opened = await selectiveDecryptSlice(a.payload, held, a.sdkDerived, a.binding);
  const aOpened = held.leaves.length > 0 && opened ? held.leaves.length : 0;
  let asIs = 'opened';
  try {
    await selectiveDecryptSlice(b.payload, held, b.sdkDerived, b.binding);
  } catch (error) {
    asIs = error.name;
  }
  // A pointer both configs may hold first, so the forged entry differs from a working one in its key alone.
  const pointer = held.leaves.map((leaf) => leaf.pointer).find((p) => b.pointers.includes(p)) ?? b.pointers[0];
  const own = await cutSliceKeys(b.contentKey, { ...b.binding, configKeyVersion: b.configKeyVersion }, [pointer]);
  const forged = (key) => ({ ...own, leaves: [{ pointer, id: own.leaves[0].id, key }] });
  let keysTried = 0;
  let keysOpened = 0;
  let keyFailures = 0;
  for (const leaf of held.leaves) {
    keysTried += 1;
    try {
      await selectiveDecryptSlice(b.payload, forged(leaf.key), b.sdkDerived, b.binding);
      keysOpened += 1;
    } catch (error) {
      if (String(error.message).includes('does not open under its key')) keyFailures += 1;
      else throw error;
    }
  }
  await selectiveDecryptSlice(b.payload, forged(own.leaves[0].key), b.sdkDerived, b.binding);
  return { aOpened, asIs, keysTried, keysOpened, keyFailures, bControl: true };
}
"""

PORTAL_TS = (
    r"""
import {
  cekHandoffEncrypt, cutSliceKeys, deriveAgentIntentKey, deriveAuthTag, derivePolicyKey,
  deriveRecoverySlotSecret, ENVELOPE_VERSION, fromBase64, handoffKeyHash, hashAuthTag, importAesKey,
  newAgentGrantSecret, randomBytes, runSlicePolicyKey, selectiveDecryptSlice, toBase64,
  unwrapCekForSlot, unwrapConfigKey, unwrapSliceForAgentGrant, wrapSliceForAgentGrant,
} from '@rediacc/shared/config-crypto';
import {
  buildConfigPushPayload, decryptConfigPullPayload, envelopeConfigKeyWrap, fromFullConfig,
} from '@rediacc/shared/config-schema';
import { scopedPointers, wireSections } from '@rediacc/shared/config-slices';

type Any = any;
const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const cut8 = (s: string) => String(s).slice(0, 8);
const MARKER = '"""
    + MARKER
    + r"""';

interface Ctx { origin: string; orgId: string; storeId: string; cookies: string; code: string }

async function raw(ctx: Ctx, path: string, init: Any = {}): Promise<{ status: number; body: Any }> {
  const headers = {
    'Content-Type': 'application/json', 'x-config-envelope': String(ENVELOPE_VERSION),
    'X-Org-Id': ctx.orgId, Cookie: ctx.cookies, ...(init.headers ?? {}),
  };
  const url = `${ctx.origin}/account/api/v1${path}`;
  let res = await fetch(url, { ...init, headers });
  // The sign-in routes admit five calls a minute from one address, and another run may share it.
  if (res.status === 429) {
    await new Promise((done) => setTimeout(done, 61_000));
    res = await fetch(url, { ...init, headers });
  }
  let body: Any = {};
  try { body = JSON.parse(await res.text()); } catch { body = {}; }
  return { status: res.status, body };
}

const refusal = (step: string, status: number, body: Any) =>
  new Error(`${step} answered HTTP ${status}${typeof body?.code === 'string' ? ` ${body.code}` : ''}`);

async function call(ctx: Ctx, step: string, path: string, init: Any = {}): Promise<Any> {
  const { status, body } = await raw(ctx, path, init);
  if (status < 200 || status > 299) throw refusal(step, status, body);
  return body;
}

/** The config-token plane rotates its token on every call, a refused one included. */
class Chain {
  constructor(private ctx: Ctx, private token: string) {}
  async raw(path: string, init: Any = {}): Promise<{ status: number; body: Any }> {
    const out = await raw(this.ctx, path, {
      ...init, headers: { ...(init.headers ?? {}), 'X-Config-Token': this.token },
    });
    if (typeof out.body?.newServerToken === 'string') this.token = out.body.newServerToken;
    return out;
  }
  async spend(step: string, path: string, init: Any = {}): Promise<Any> {
    const { status, body } = await this.raw(path, init);
    if (status < 200 || status > 299) throw refusal(step, status, body);
    return body;
  }
}

async function unlock(ctx: Ctx): Promise<Any> {
  const boot = await call(ctx, 'POST /configs/bootstrap-session', '/configs/bootstrap-session', {
    method: 'POST', body: JSON.stringify({ storeId: ctx.storeId, method: 'recovery' }),
  });
  const slotSecret = await deriveRecoverySlotSecret(ctx.code, boot.kdfParams);
  const cek = await unwrapCekForSlot(boot.wrappedCek, slotSecret, fromBase64(boot.serverSecret));
  const chain = new Chain(ctx, boot.token);
  const session = await chain.spend('POST /configs/session', '/configs/session', { method: 'POST' });
  return { cek, chain, session, slotSecret, wrappedCek: boot.wrappedCek };
}

const at = (configId: string, teamId: string | null) =>
  `/configs/${encodeURIComponent(configId)}${teamId ? `?teamId=${encodeURIComponent(teamId)}` : ''}`;

async function open(ctx: Ctx, open_: Any, configId: string, teamId: string | null): Promise<Any> {
  const pulled = await open_.chain.spend(`GET /configs/${cut8(configId)}`, at(configId, teamId));
  const e = pulled.envelope;
  const wrap = envelopeConfigKeyWrap(e);
  if (!wrap) throw new Error(`config ${cut8(configId)} carries no content key in the current envelope`);
  const binding = { storeId: ctx.storeId, configId, teamId };
  const payload = {
    envelope: {
      envelopeVersion: e.envelopeVersion, id: e.configId, version: e.version, sdkEpoch: e.sdkEpoch,
      ...(e.teamId ? { teamId: e.teamId } : {}), commitments: e.commitments, ...wrap,
    },
    encryptedBlob: pulled.configData,
    hmac: pulled.hmac,
  };
  const sdkDerived = await importAesKey(fromBase64(pulled.sdk_derived));
  const full = await decryptConfigPullPayload(payload, { cek: open_.cek, sdkDerived, binding });
  const contentKey = await unwrapConfigKey(wrap.wrappedConfigKey, open_.cek, {
    ...binding, configKeyVersion: wrap.configKeyVersion, cekGeneration: wrap.cekGeneration,
  });
  return { pulled, payload, binding, sdkDerived, wrap, contentKey, doc: fromFullConfig(full) };
}

const markerOf = (doc: Any): number | null => doc.resources?.machines?.[MARKER]?.port ?? null;

async function write(ctx: Ctx, open_: Any, doc: Any, req: Any, version: number, prior: Any): Promise<void> {
  const payload = await buildConfigPushPayload(doc, {
    version, sdkEpoch: open_.session.sdkEpoch,
    sdkDerived: await importAesKey(fromBase64(open_.session.sdk_derived)),
    cek: open_.cek, cekGeneration: open_.session.cekGeneration, storeId: ctx.storeId,
    ...(req.teamId ? { teamId: req.teamId } : {}), ...(prior ? { prior } : {}),
  });
  await open_.chain.spend(`PUT /configs/${cut8(req.configId)}`, `/configs/${encodeURIComponent(req.configId)}`, {
    method: 'PUT',
    body: JSON.stringify({
      version, encryptedBlob: payload.encryptedBlob, sdkEpoch: open_.session.sdkEpoch,
      envelope: payload.envelope, cekGeneration: open_.session.cekGeneration,
      ...(req.teamId ? { teamId: req.teamId } : {}),
    }),
  });
}

/** Set the marker machine to `port`, or remove it when `port` is null. */
async function push(ctx: Ctx, req: Any): Promise<Any> {
  const open_ = await unlock(ctx);
  const got = await open(ctx, open_, req.configId, req.teamId ?? null);
  const doc: Any = structuredClone(got.doc);
  if (req.port === null && markerOf(doc) === null) return { version: got.pulled.envelope.version, changed: false };
  doc.resources ??= {};
  doc.resources.machines ??= {};
  if (req.port === null) delete doc.resources.machines[MARKER];
  else doc.resources.machines[MARKER] = { ip: '10.10.0.250', user: 'deploy', port: req.port };
  const e = got.pulled.envelope;
  await write(ctx, open_, doc, req, e.version + 1, {
    envelopeVersion: e.envelopeVersion, fckSalt: e.commitments.fckSalt, base: got.doc, configKey: got.wrap,
  });
  return { version: e.version + 1, changed: true };
}

async function read(ctx: Ctx, req: Any): Promise<Any> {
  const got = await open(ctx, await unlock(ctx), req.configId, req.teamId ?? null);
  return { version: got.pulled.envelope.version, port: markerOf(got.doc) };
}

async function configs(ctx: Ctx): Promise<Any> {
  const open_ = await unlock(ctx);
  const listed = await open_.chain.spend('GET /configs', '/configs');
  return { configs: (listed.configs ?? []).map((c: Any) => ({ configId: c.configId, teamId: c.teamId ?? null })) };
}

async function create(ctx: Ctx, req: Any): Promise<Any> {
  const open_ = await unlock(ctx);
  const doc = {
    schemaVersion: 3, id: req.configId, version: 1,
    resources: { machines: { [MARKER]: { ip: '10.10.0.250', user: 'deploy', port: 22 } } },
  };
  await write(ctx, open_, doc, req, 1, undefined);
  return { created: true };
}

/** The same pull, declaring an old envelope and then the current one. */
async function stale(ctx: Ctx, req: Any): Promise<Any> {
  const open_ = await unlock(ctx);
  const path = at(req.configId, req.teamId ?? null);
  const old = await open_.chain.raw(path, { headers: { 'x-config-envelope': '3' } });
  const current = await open_.chain.raw(path);
  return { status: old.status, code: old.body?.code ?? null, controlStatus: current.status };
}
"""
    + SCOPE_TS
    + r"""
async function grant(ctx: Ctx, req: Any): Promise<Any> {
  const open_ = await unlock(ctx);
  const cekGeneration: number = open_.session.cekGeneration;
  const a = await open(ctx, open_, req.a.configId, req.a.teamId ?? null);
  const b = await open(ctx, open_, req.b.configId, req.b.teamId ?? null);
  const leafBinding = { ...a.binding, configKeyVersion: a.wrap.configKeyVersion };
  const slice = await cutSliceKeys(a.contentKey, leafBinding, scopedPointers(wireSections(a.doc), {}));
  const listed = await open_.chain.spend('GET /configs', '/configs');
  const orgConfig = (listed.configs ?? []).find((c: Any) => !c.teamId);
  const teamId: string | null = a.binding.teamId;
  if (teamId !== null && !orgConfig) throw new Error('org_config_missing: the store lists no org-level config');
  const pointers = teamId === null
    ? [{ configId: a.binding.configId, teamId: null }]
    : [{ configId: a.binding.configId, teamId }, { configId: orgConfig.configId, teamId: null }];
  const policy = await Promise.all(pointers.map(async (p) => {
    const where = { ...p, cekGeneration };
    return runSlicePolicyKey(where, await derivePolicyKey(open_.cek, { storeId: ctx.storeId, ...where }));
  }));
  const secret = newAgentGrantSecret();
  const authTagHash = await hashAuthTag(await deriveAuthTag(secret));
  let prefix = '';
  for (let attempt = 0; ; attempt++) {
    const grantId = `${prefix}${Array.from(randomBytes(12), (x) => x.toString(16).padStart(2, '0')).join('')}`;
    const intent = toBase64(await deriveAgentIntentKey(a.contentKey, leafBinding, grantId));
    const bound = { ...leafBinding, grantId, cekGeneration };
    const wrappedSlice = await wrapSliceForAgentGrant(
      { v: 1, slice, baseVersion: a.pulled.envelope.version, policy, intentKey: intent }, secret, bound,
    );
    const { status, body } = await raw(ctx, '/agent-grants', {
      method: 'POST',
      body: JSON.stringify({
        grantId, storeId: ctx.storeId, configId: a.binding.configId, teamId, label: req.label,
        scope: { readOnly: true }, overrides: { grandRepos: null, clusterOps: null },
        wrappedSlice, leafCount: slice.leaves.length, configKeyVersion: a.wrap.configKeyVersion,
        authTagHash, cekGeneration, clientKind: 'bearer',
      }),
    });
    if (status < 200 || status > 299) {
      // A server of another region names its prefix once (agent-grant-create.ts mismatchPrefix).
      const said = typeof body?.error === 'string' ? body.error : '';
      const named = /"([A-Za-z0-9_-]+_)"/.exec(said)?.[1];
      if (attempt === 0 && named && body?.code === 'grant_region_mismatch') { prefix = named; continue; }
      throw refusal('POST /agent-grants', status, body);
    }
    // The holder's side: the agent secret and the wrap are all it has.
    const held = (await unwrapSliceForAgentGrant(wrappedSlice, secret, bound)).slice;
    return judgeScope(held,
      { payload: a.payload, sdkDerived: a.sdkDerived, binding: a.binding },
      { payload: b.payload, sdkDerived: b.sdkDerived, binding: b.binding, contentKey: b.contentKey,
        configKeyVersion: b.wrap.configKeyVersion, pointers: scopedPointers(wireSections(b.doc), {}) },
    );
  }
}

/** The page `vault enable` prints a link to (ConfigRemote.tsx), completed here with the recovery slot. */
async function handoff(ctx: Ctx, req: Any): Promise<Any> {
  const fragment = new URLSearchParams(String(req.url).split('#')[1] ?? '');
  const code = fragment.get('code');
  const key = fragment.get('key');
  const nonce = fragment.get('nonce');
  if (!code || !key || !nonce) throw new Error('the CLI printed a link without code, key and nonce');
  const open_ = await unlock(ctx);
  const device = await open_.chain.spend('POST /configs/device-token', '/configs/device-token', { method: 'POST' });
  const spki = fromBase64(key);
  const publicKey = await crypto.subtle.importKey('spki', new Uint8Array(spki), { name: 'X25519' }, false, []);
  const sealed = await cekHandoffEncrypt(new TextEncoder().encode(JSON.stringify({
    passkey_secret: toBase64(open_.slotSecret), token: device.deviceToken,
    storageKeyId: `rdc:pk:${crypto.randomUUID()}`, wrappedCek: open_.wrappedCek, storeId: ctx.storeId,
    apiUrl: ctx.origin, handoffNonce: nonce, configId: req.configId,
    ...(req.teamId ? { teamId: req.teamId } : {}),
  })), publicKey);
  await call(ctx, 'POST /device-codes/:code/config-handoff', `/device-codes/${encodeURIComponent(code)}/config-handoff`, {
    method: 'POST',
    body: JSON.stringify({ encryptedBlob: JSON.stringify(sealed), keyHash: await handoffKeyHash(spki) }),
  });
  return { delivered: true };
}

async function main(): Promise<void> {
  const origin = need('"""
    + ENV_ORIGIN
    + r"""');
  if (!/^https:\/\/bench(-[a-z]+)?\.rediacc\.cloud$/.test(origin)) throw new Error('the origin is not a bench origin');
  const ctx: Ctx = {
    origin, orgId: need('"""
    + ENV_ORG
    + r"""'), storeId: need('"""
    + ENV_STORE
    + r"""'),
    cookies: need('"""
    + ENV_COOKIES
    + r"""'), code: need('"""
    + ENV_CODE
    + r"""'),
  };
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const req = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  const modes: Record<string, (c: Ctx, r: Any) => Promise<Any>> = {
    configs, create, push, read, stale, grant, handoff,
  };
  const run = modes[req.mode];
  if (!run) throw new Error(`unknown mode ${String(req.mode)}`);
  console.log(JSON.stringify(await run(ctx, req)));
}

main().catch((err: unknown) => {
  // The message names a step and an HTTP status, never the code, a cookie, a key or a secret.
  console.error(`policy-record-proof: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
"""
)


class ProofError(RuntimeError):
    """A failed expectation or a refused step; `rc` is the exit status. The message never carries a secret."""

    def __init__(self, message: str, rc: int = 1) -> None:
        super().__init__(message)
        self.rc = rc


@dataclasses.dataclass(frozen=True)
class Config:
    config_id: str
    team_id: str | None = None

    def request(self) -> dict:
        return {"configId": self.config_id, "teamId": self.team_id}


Child = Callable[[dict], dict]


def cut(value: object) -> str:
    return str(value)[:8]


def portal_child(owner: agp.Seat, org_id: str, store_id: str) -> Child:
    """PORTAL_TS bound to one signed-in owner and store. The secrets ride the child's environment, the request its stdin."""

    def run(request: dict) -> dict:
        root = paths.repo_root()
        tsx = root.joinpath(*bench_store.TSX_PARTS)
        if not tsx.exists() or not shutil.which("node"):
            raise ProofError("the portal child needs node and %s (npm ci in private/account)" % tsx)
        env = login_bench.base_env(os.environ)
        env.update(
            {
                ENV_ORIGIN: owner.account.server,
                ENV_ORG: org_id,
                ENV_STORE: store_id,
                ENV_COOKIES: owner.account.cookie_header(),
                ENV_CODE: owner.code,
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
            raise ProofError(
                "the portal child (%s) ran past %d s" % (mode, CHILD_TIMEOUT_S)
            ) from None
        if done.returncode != 0:
            why = (done.stderr.strip().splitlines() or ["exit %d" % done.returncode])[-1]
            raise ProofError("the portal child (%s) failed: %s" % (mode, why))
        lines = done.stdout.strip().splitlines()
        try:
            answer = json.loads(lines[-1]) if lines else None
        except ValueError:
            answer = None
        if not isinstance(answer, dict):
            raise ProofError("the portal child (%s) answered no JSON line" % mode)
        return answer

    return run


def json_value(text: str) -> object:
    """The `value` of the JSON document `rdc -o json config field get` prints, at whatever depth its envelope puts it."""
    start = text.find("{")
    try:
        doc: object = json.loads(text[start : text.rfind("}") + 1]) if start >= 0 else None
    except ValueError:
        doc = None
    pending = [doc]
    while pending:
        node = pending.pop(0)
        if isinstance(node, dict):
            if "value" in node:
                return node["value"]
            pending.extend(node.values())
    raise ProofError(
        "the CLI printed no value: %s" % (text.strip().splitlines() or ["nothing"])[-1]
    )


class Cli:
    """The CLI built from this tree, with its own config and state directory. Tokens ride its environment."""

    def __init__(self, server: str, token: str, directory: str, nonce: str) -> None:
        self.name = "proof-%s" % nonce
        root = pathlib.Path(directory)
        shim = root / "bin"
        shim.mkdir(parents=True, exist_ok=True)
        # `vault enable` opens the link in a browser; the page is this run's child, not a browser.
        opener = shim / "xdg-open"
        opener.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
        opener.chmod(0o700)
        env = login_bench.base_env(os.environ)
        env.update(
            {
                "XDG_CONFIG_HOME": str(root / "config"),
                "XDG_STATE_HOME": str(root / "state"),
                "REDIACC_SECRET_STORE": "file",
                "REDIACC_ACCOUNT_SERVER": server,
                "REDIACC_TOKEN": token,
                "REDIACC_NO_DAEMON": "1",
                "REDIACC_TELEMETRY_DISABLED": "1",
                "PATH": str(shim) + os.pathsep + env.get("PATH", ""),
            }
        )
        self.env = env

    def argv(self, *args: str) -> list[str]:
        return [str(paths.repo_root() / "rdc.sh"), "--config", self.name, *args]

    def run(self, *args: str) -> str:
        what = " ".join(a for a in args if not a.startswith("-"))[:40]
        try:
            done = subprocess.run(
                self.argv(*args),
                cwd=paths.repo_root(),
                env=self.env,
                stdin=subprocess.DEVNULL,
                capture_output=True,
                text=True,
                timeout=CLI_TIMEOUT_S,
                check=False,
            )
        except subprocess.TimeoutExpired:
            raise ProofError("rdc %s ran past %d s" % (what, CLI_TIMEOUT_S)) from None
        if done.returncode != 0:
            why = ((done.stderr + done.stdout).strip().splitlines() or ["no output"])[-1]
            raise ProofError("rdc %s exited %d: %s" % (what, done.returncode, why))
        return done.stdout

    def enroll(self, deliver: Callable[[str], None]) -> None:
        """`vault enable` in the background: hand the link it prints to `deliver`, then wait for it to claim the handoff."""
        self.run("config", "init", self.name)
        proc = subprocess.Popen(
            self.argv("-o", "table", "vault", "enable"),
            cwd=paths.repo_root(),
            env=self.env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        lines: queue.Queue[str | None] = queue.Queue()

        def drain() -> None:
            for line in typing.cast("typing.IO[str]", proc.stdout):
                lines.put(line)
            lines.put(None)

        threading.Thread(target=drain, daemon=True).start()
        try:
            deadline = time.monotonic() + LINK_TIMEOUT_S
            link, last = None, "no output"
            while link is None:
                try:
                    line = lines.get(timeout=max(0.0, deadline - time.monotonic()))
                except queue.Empty:
                    raise ProofError(
                        "rdc vault enable printed no link within %d s" % LINK_TIMEOUT_S
                    ) from None
                if line is None:
                    raise ProofError("rdc vault enable ended without a link: %s" % last)
                last = line.strip() or last
                found = RELAY_LINK.search(line)
                link = found.group(0) if found else None
            deliver(link)
            try:
                status = proc.wait(timeout=CLI_TIMEOUT_S)
            except subprocess.TimeoutExpired:
                raise ProofError("rdc vault enable did not claim the handoff") from None
            if status != 0:
                raise ProofError("rdc vault enable exited %d after the handoff" % status)
        finally:
            if proc.poll() is None:
                proc.kill()

    def marker(self) -> object:
        self.run("vault", "refresh")
        return json_value(
            self.run("-o", "json", "config", "field", "get", "--pointer", MARKER_POINTER)
        )

    def set_marker(self, port: int) -> None:
        self.run("config", "field", "set", "--pointer", MARKER_POINTER, "--new", str(port))


@dataclasses.dataclass
class Proof:
    """The collaborators of one run; the tests replace each."""

    child: Child
    account: agp.Portal
    store_id: str
    cli: Callable[[str], Cli]
    nonce: str = dataclasses.field(default_factory=lambda: secrets.token_hex(3))
    temp: Config | None = None
    token_id: str | None = None
    marked: Config | None = None

    @property
    def label(self) -> str:
        return LABEL % self.nonce

    def pair(self) -> tuple[Config, Config]:
        """The granted config (a team config when the store has one, as the portal mint picks) and a second one; the second is created for the run when the store holds only one."""
        listed = self.child({"mode": "configs"}).get("configs") or []
        configs = [Config(c["configId"], c.get("teamId")) for c in listed]
        if not configs:
            raise ProofError(
                "the agent store holds no config (`bench_store provision` seeds the console fixture)"
            )
        first = next((c for c in configs if c.team_id), configs[0])
        second = next((c for c in configs if c != first), None)
        if second is None:
            status, answer = self.account.get(API + "/portal/org/teams")
            teams = answer.get("teams") if status == HTTP_OK else None
            if not teams:
                raise ProofError("GET /portal/org/teams answered HTTP %d with no team" % status)
            second = Config(str(uuid.uuid4()), teams[0]["id"])
            # Recorded before the create, so a create that half happened is still deleted.
            self.temp = second
            self.child({"mode": "create", **second.request()})
            log.step("created the temporary second config %s" % cut(second.config_id))
        return first, second

    def push(self, config: Config, port: int) -> int:
        self.marked = config
        answer = self.child({"mode": "push", "port": port, **config.request()})
        return int(answer["version"])

    def read(self, config: Config) -> tuple[object, int]:
        answer = self.child({"mode": "read", **config.request()})
        return answer.get("port"), int(answer["version"])

    def portal_round_trip(self, config: Config) -> None:
        port = 2001
        pushed = self.push(config, port)
        got, version = self.read(config)
        if got != port or version != pushed:
            raise ProofError(
                "the portal pushed port %d as version %d and pulled port %r at version %d"
                % (port, pushed, got, version)
            )
        log.success("portal push and pull: version %d holds the pushed marker" % version)

    def login_token(self) -> str:
        status, sub = self.account.get(API + "/portal/subscription")
        if status != HTTP_OK or not sub.get("id"):
            raise ProofError("GET /portal/subscription answered HTTP %d" % status)
        status, answer = self.account.post(
            API + "/api-tokens",
            {"name": self.label, "subscriptionId": sub["id"], "scopes": ["subscription:read"]},
        )
        token = answer.get("token")
        if status not in (HTTP_OK, HTTP_CREATED) or not isinstance(token, str):
            raise ProofError("POST /api-tokens answered HTTP %d" % status)
        self.token_id = str((answer.get("metadata") or {}).get("id") or "")
        return token

    def cli_round_trip(self, config: Config) -> None:
        cli = self.cli(self.login_token())

        def deliver(url: str) -> None:
            self.child({"mode": "handoff", "url": url, **config.request()})

        cli.enroll(deliver)
        from_portal, to_portal = 2002, 2003
        pushed = self.push(config, from_portal)
        seen = cli.marker()
        if seen != from_portal:
            raise ProofError(
                "after the portal pushed port %d the CLI reads %r" % (from_portal, seen)
            )
        log.success("the CLI pulled the portal's push (version %d)" % pushed)
        cli.set_marker(to_portal)
        got, version = self.read(config)
        if got != to_portal or version <= pushed:
            raise ProofError(
                "after the CLI set port %d the portal pulls port %r at version %d (the portal's push was %d)"
                % (to_portal, got, version, pushed)
            )
        log.success("the portal pulled the CLI's push (version %d)" % version)

    def old_client_refused(self, config: Config) -> None:
        answer = self.child({"mode": "stale", **config.request()})
        status, code, control = (
            answer.get("status"),
            answer.get("code"),
            answer.get("controlStatus"),
        )
        if control != HTTP_OK:
            raise ProofError(
                "control: the pull declaring the current envelope answered HTTP %s" % control
            )
        if status != OLD_ENVELOPE_STATUS or code != OLD_ENVELOPE_CODE:
            raise ProofError(
                "a pull declaring envelope v3 answered HTTP %s %s, expected %d %s"
                % (status, code, OLD_ENVELOPE_STATUS, OLD_ENVELOPE_CODE)
            )
        log.success("a v3 client is refused with 426; the current client pulls the same config")

    def grant_scope(self, first: Config, second: Config) -> None:
        answer = self.child(
            {"mode": "grant", "label": self.label, "a": first.request(), "b": second.request()}
        )
        why = judge_scope(answer)
        if why:
            raise ProofError(why)
        log.success(
            "the grant of config %s opens %d leaves of it and none of config %s: %d keys tried on that config's own leaf, all refused, its own key opens it"
            % (cut(first.config_id), answer["aOpened"], cut(second.config_id), answer["keysTried"])
        )

    def cleanup(self) -> list[str]:
        """Undo what the run made; each step runs, and each failure is returned."""
        left: list[str] = []
        steps: list[tuple[str, Callable[[], None]]] = [
            ("remove the marker machine", self._unmark),
            ("revoke this run's grants", self._revoke_grants),
            ("delete the temporary config", self._delete_temp),
            ("delete this run's API token", self._delete_token),
        ]
        for what, step in steps:
            try:
                step()
            except (ProofError, LoginError) as exc:
                log.error("cleanup: %s failed: %s" % (what, exc))
                left.append("cleanup, %s: %s" % (what, exc))
        return left

    def _unmark(self) -> None:
        if self.marked is not None and self.marked != self.temp:
            self.child({"mode": "push", "port": None, **self.marked.request()})

    def _revoke_grants(self) -> None:
        store = quote(self.store_id)
        status, listing = self.account.get(
            "%s/agent-grants/org?storeId=%s&limit=100" % (API, store)
        )
        if status != HTTP_OK:
            raise ProofError("GET /agent-grants/org answered HTTP %d" % status)
        for row in listing.get("grants") or []:
            if row.get("label") != self.label or row.get("revokedAt") is not None:
                continue
            status, _ = self.account.delete(
                "%s/agent-grants/%s?storeId=%s" % (API, quote(row["id"], safe="_-"), store)
            )
            if status not in (HTTP_OK, HTTP_NOT_FOUND):
                raise ProofError("revoking grant %s answered HTTP %d" % (cut(row["id"]), status))

    def _delete_temp(self) -> None:
        if self.temp is None:
            return
        status, _ = self.account.delete(
            "%s/configs/%s?storeId=%s&teamId=%s"
            % (API, self.temp.config_id, quote(self.store_id), quote(self.temp.team_id or ""))
        )
        if status not in (HTTP_OK, HTTP_NOT_FOUND):
            raise ProofError(
                "DELETE /configs/%s answered HTTP %d" % (cut(self.temp.config_id), status)
            )

    def _delete_token(self) -> None:
        if not self.token_id:
            return
        status, _ = self.account.delete("%s/api-tokens/%s" % (API, self.token_id))
        if status not in (HTTP_OK, HTTP_NOT_FOUND):
            raise ProofError("DELETE /api-tokens answered HTTP %d" % status)


def judge_scope(answer: Mapping[str, object]) -> str | None:
    """Why the grant-scope answer does not hold, or None. The controls are judged first: a shut second config means nothing when the grant opens nothing at all."""
    opened, tried = answer.get("aOpened"), answer.get("keysTried")
    if not isinstance(opened, int) or opened < 1:
        return "control: the grant opens nothing of its own config"
    if answer.get("bControl") is not True:
        return "control: the second config's own leaf key did not open its leaf"
    if answer.get("asIs") != "SliceMismatchError":
        return "the grant's slice on the second config answered %r, expected SliceMismatchError" % (
            answer.get("asIs")
        )
    if not isinstance(tried, int) or tried < 1:
        return "no key of the grant was tried on the second config"
    if answer.get("keysOpened") != 0:
        return "%r key(s) of the grant opened a leaf of the second config" % answer.get(
            "keysOpened"
        )
    if answer.get("keyFailures") != tried:
        return "only %r of %d attempts failed on the key" % (answer.get("keyFailures"), tried)
    return None


def run_clauses(proof: Proof) -> list[str]:
    """Every clause, each judged even when an earlier one failed; the failures, named."""
    try:
        first, second = proof.pair()
    except (ProofError, LoginError) as exc:
        return ["setup: %s" % exc]
    clauses: list[tuple[str, Callable[[], None]]] = [
        ("portal round trip", lambda: proof.portal_round_trip(first)),
        ("CLI round trip", lambda: proof.cli_round_trip(first)),
        ("old client refused", lambda: proof.old_client_refused(first)),
        ("grant scope", lambda: proof.grant_scope(first, second)),
    ]
    failed: list[str] = []
    for name, clause in clauses:
        try:
            clause()
        except (ProofError, LoginError, OSError, KeyError, ValueError) as exc:
            log.error("%s: %s" % (name, exc))
            failed.append("%s: %s" % (name, exc))
    return failed


# ── entry ────────────────────────────────────────────────────────────────


def usage() -> str:
    return "usage: policy_record_proof --config <bench config>"


def parse_args(argv: Sequence[str]) -> str:
    """The region from `--config <name>`; a ProofError (rc 2) for anything else."""
    args = list(argv)
    if len(args) != ARGC or args[0] != "--config":
        raise ProofError(usage(), rc=2)
    by_config = {config: region for region, config in login_bench.REGION_CONFIGS.items()}
    region = by_config.get(args[1])
    if region is None:
        raise ProofError(
            "%s names no bench config (one of %s)" % (args[1], ", ".join(sorted(by_config))), rc=2
        )
    return region


def open_proof(region: str, env: Mapping[str, str], directory: str) -> Proof:
    """Every refusal that needs no request first, then the allowlist, the sign-in and the store lookup."""
    target = login_bench.target_for(region)
    values = login_bench.read_values(env, region)
    code = env.get(bench_store.CODE_ENV) or ""
    state = bench_store.read_state(region, bench_store.state_dir())
    if not code or code == login_bench.PLACEHOLDER or state is None:
        raise ProofError(
            "no agent store to prove against: `PYTHONPATH=.ci python3 -m "
            "rediacc_ci.ops.bench_store provision --region %s` provisions it" % region,
            rc=2,
        )
    subprocess.run(
        [sys.executable, "-m", "rediacc_ci.ops.bench_access", "add-current"],
        env=login_bench._with_ci_path(login_bench.base_env(env)),
        check=False,
    )
    account = agp._sign_in(target.server, values, region, "the owner", state["orgId"])
    store_id = bench_store.store_of(account, state["orgId"])
    if store_id is None:
        raise ProofError("org %s has no store" % cut(state["orgId"]), rc=2)
    nonce = secrets.token_hex(3)
    return Proof(
        child=portal_child(agp.Seat(account, code), state["orgId"], store_id),
        account=account,
        store_id=store_id,
        cli=lambda token: Cli(target.server, token, directory, nonce),
        nonce=nonce,
    )


def _reexec(argv: Sequence[str], region: str) -> int | None:
    """This entry point under REGION's login profile; None when it is already bound."""
    bound = [p for p in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",") if p]
    role = bench_store.PROFILE_ROLE
    foreign = bench_preflight.foreign_profiles(role, region, bound)
    if foreign:
        raise ProofError(
            "policy_record_proof for %s refuses to run under %s: another bench's credentials"
            % (region, ", ".join(foreign)),
            rc=2,
        )
    profile = bench_preflight.profile_for(role, region)
    if profile in bound:
        return None
    command = [sys.executable, "-m", "rediacc_ci.core.bws_env", "exec", "--profile", profile]
    return subprocess.run(
        [*command, "--", sys.executable, "-m", SELF, *argv],
        env=login_bench._with_ci_path(os.environ),
        check=False,
    ).returncode


def _terminated(signum: int, _frame: object) -> typing.NoReturn:
    """SIGTERM (the runner's step timeout) as an exception, so `main`'s clean-up runs before the process dies."""
    raise KeyboardInterrupt(signum)


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0
    proof: Proof | None = None
    failed: list[str] = []
    rc = 0
    previous = signal.signal(signal.SIGTERM, _terminated)
    directory = tempfile.mkdtemp(prefix="policy-proof-")
    try:
        region = parse_args(args)
        rebound = _reexec(args, region)
        if rebound is not None:
            return rebound
        proof = open_proof(region, os.environ, directory)
        log.step("the portal half drives the portal's client library in a tsx child, not a browser")
        failed = run_clauses(proof)
    except (ProofError, LoginError) as exc:
        failed, rc = [str(exc)], exc.rc
    except KeyboardInterrupt as exc:
        failed, rc = ["terminated by a signal"], 128 + int(exc.args[0] if exc.args else 2)
    finally:
        signal.signal(signal.SIGTERM, previous)
        if proof is not None:
            failed += proof.cleanup()
        shutil.rmtree(directory, ignore_errors=True)
    if failed:
        log.error("policy-record proof failed (%d):" % len(failed))
        for line in failed:
            log.error("  %s" % line)
        return rc or 1
    log.success("policy-record proof held")
    return 0


if __name__ == "__main__":
    sys.exit(main())
