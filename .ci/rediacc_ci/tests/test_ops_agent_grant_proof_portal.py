"""The portal child of rediacc_ci.ops.agent_grant_proof (PORTAL_TS), run for real under tsx against a fake `fetch`: no network. The fake answers as the account server's routes do (private/account/src/routes/configs.ts, config-keys.ts) and refuses what they refuse, so a request the server would turn away fails here."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import agent_grant_proof as agp
from rediacc_ci.ops import bench_store
from rediacc_ci.well_known import BENCH_ORIGIN

if TYPE_CHECKING:
    import pathlib

pytestmark = pytest.mark.skipif(
    not paths.repo_root().joinpath(*bench_store.TSX_PARTS).exists(),
    reason="the portal child needs tsx of private/account (npm ci there)",
)

STORE = "store-0123456789"
CODE = "RC1-0123ABCD-4567EFGH-89JKMNPQ-RSTVWXYZ"

FAKE_TS = r"""
import * as fakeCrypto from '@rediacc/shared/config-crypto';
import { appendFileSync } from 'node:fs';
const fake: any = __FAKE__;
let made: any;
async function fixtures() {
  if (made) return made;
  const kdfParams: any = fakeCrypto.newRecoverySlotParams();
  const slotSecret = await fakeCrypto.deriveRecoverySlotSecret(fake.code, kdfParams);
  const serverSecret = fakeCrypto.randomBytes(32);
  const wrappedCek = await fakeCrypto.wrapCekForSlot(await fakeCrypto.generateCek(), slotSecret, serverSecret);
  const pair = await fakeCrypto.generateMemberKeyPair();
  const slotRef = fakeCrypto.memberKeySlotRef(kdfParams);
  const wrappedPrivateKey = await fakeCrypto.wrapMemberPrivateKey(pair.privateKey, slotSecret,
    { storeId: fake.store, userId: fake.me, slotRef, generation: 1 });
  made = { kdfParams, wrappedCek, serverSecret: fakeCrypto.toBase64(serverSecret), pair, slotRef, wrappedPrivateKey };
  return made;
}
globalThis.fetch = (async (url: any, init: any = {}) => {
  const at = new URL(String(url));
  const path = at.pathname.replace('/account/api/v1', '');
  const method = init.method ?? 'GET';
  const headers = init.headers ?? {};
  const body = init.body ? JSON.parse(init.body) : null;
  appendFileSync(fake.log, `${JSON.stringify({ method, path, headers, body })}\n`);
  const answer = (value: any, status = 200) => new Response(JSON.stringify(value), { status });
  const outdated = () => answer({ error: 'Reload the page', code: 'vault_client_outdated' }, 409);
  const known = headers['X-Vault-Client'] === '2';
  const f = await fixtures();
  const challenge = { rpId: at.hostname, challenge: 'YXNr', allowCredentials: [{ id: fake.credential }] };
  switch (`${method} ${path}`) {
    case 'POST /configs/bootstrap-session':
      return answer({ kdfParams: f.kdfParams, wrappedCek: f.wrappedCek, serverSecret: f.serverSecret, token: 't0' });
    case 'POST /configs/session':
      return answer({ newServerToken: 't1', cekGeneration: 7, sdkEpoch: 1, sdk_derived: fakeCrypto.toBase64(fakeCrypto.randomBytes(32)) });
    case 'GET /configs/keys/me':
      return answer({ userId: fake.me, cekGeneration: 7, memberKey: { spki: f.pair.spki, generation: 1 },
        wraps: [{ method: 'recovery', slotRef: f.slotRef, wrappedPrivateKey: f.wrappedPrivateKey }] });
    case 'PUT /configs/keys/me': return known ? answer({}) : outdated();
    case 'GET /configs/keys/members': return answer({ members: fake.members });
    case 'POST /configs/keys/seals': return known ? answer({}) : outdated();
    case 'POST /configs/passkey/register': return answer({ rp: { id: at.hostname }, challenge: 'cmVn' });
    case 'POST /configs/key-change-approvals/options':
      if (body.proof === 'member-key') {
        return answer({ serverPublicKey: (await fakeCrypto.generateMemberKeyPair()).spki, nonce: 'n' });
      }
      return answer({ nonce: 'n', options: challenge });
    case 'PUT /configs/slots/passkey':
      return known && typeof body.cekGeneration === 'number' ? answer({ success: true }) : outdated();
    case 'POST /configs/key-change/begin':
      return known ? answer({ rotationId: 'rotation-1', cekGeneration: 8, configs: fake.configs,
        history: [], policies: [], members: fake.members }) : outdated();
    case 'POST /configs/key-change/complete':
      return known ? answer({ agentGrantsEnded: 2, configsRotated: 0 }) : outdated();
    default: return answer({ error: `no such route ${method} ${path}` }, 404);
  }
}) as any;
"""


class Account:
    server = BENCH_ORIGIN

    def cookie_header(self) -> str:
        return "access_token=cookie-value"


class Portal:
    def __init__(self, tmp: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> None:
        self.log = tmp / "requests.jsonl"
        self.monkeypatch = monkeypatch
        self.source = agp.PORTAL_TS

    def run(self, request: dict, **fake: object) -> dict:
        config = {
            "log": str(self.log),
            "code": CODE,
            "store": STORE,
            "me": "owner-id",
            "members": [{"userId": "owner-id"}],
            "configs": [],
            "credential": (cast("dict", request.get("passkey") or {})).get("credentialId"),
            **fake,
        }
        self.log.write_text("", encoding="utf-8")
        program = FAKE_TS.replace("__FAKE__", json.dumps(config)) + self.source
        self.monkeypatch.setattr(agp, "PORTAL_TS", program)
        seat = agp.Seat(cast("agp.Portal", Account()), CODE)
        return agp.portal_child(seat, "org-1", STORE, request)

    def requests(self) -> list[dict]:
        return [json.loads(line) for line in self.log.read_text(encoding="utf-8").splitlines()]

    def sent(self, method: str, path: str) -> list[dict]:
        return [r for r in self.requests() if (r["method"], r["path"]) == (method, path)]


@pytest.fixture
def portal(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> Portal:
    return Portal(tmp_path, monkeypatch)


def test_the_enrolment_is_sent_as_the_server_takes_it(portal: Portal) -> None:
    key = portal.run({"mode": "passkey-new"})
    assert portal.run({"mode": "passkey-add", "passkey": key, "code": "123456"}) == {"added": True}
    (put,) = portal.sent("PUT", "/configs/slots/passkey")
    assert put["headers"]["X-Vault-Client"] == "2"
    assert put["body"]["cekGeneration"] == 7
    assert all(r["headers"]["X-Vault-Client"] == "2" for r in portal.requests())


def test_the_owner_seals_only_to_the_key_whose_code_the_member_read_out(portal: Portal) -> None:
    made = portal.run({"mode": "member-key"}, me="member-id")
    (put,) = portal.sent("PUT", "/configs/keys/me")
    assert put["body"]["spki"] == made["spki"]
    assert made["memberCode"]
    members = [{"userId": "member-id", "spki": made["spki"], "generation": 1}]
    seal = {"mode": "member-seal", "userId": "member-id", "spki": made["spki"]}
    other = portal.run({"mode": "member-key"}, me="somebody-else")["memberCode"]
    with pytest.raises(agp.ProofError, match="does not fit"):
        portal.run({**seal, "memberCode": other}, members=members)
    assert portal.sent("POST", "/configs/keys/seals") == []
    assert portal.run({**seal, "memberCode": made["memberCode"]}, members=members) == {
        "sealed": True
    }
    assert len(portal.sent("POST", "/configs/keys/seals")) == 1


def test_the_key_change_of_a_sole_member_names_no_parts_and_seals_to_nobody(
    portal: Portal,
) -> None:
    key = portal.run({"mode": "passkey-new"})
    answer = portal.run({"mode": "rotate", "passkey": key})
    assert answer["agentGrantsEnded"] == 2
    (done,) = portal.sent("POST", "/configs/key-change/complete")
    assert done["body"]["seals"] == []
    steps = portal.sent("POST", "/configs/key-change-approvals/options")
    assert [s["body"]["pathKey"] for s in steps] == [
        "vault rotate-key begin",
        "vault rotate-key complete",
    ]
    assert '"parts"' in json.dumps(steps[1]["body"])


@pytest.mark.parametrize(
    ("fake", "needle"),
    [
        ({"members": [{"userId": "owner-id"}, {"userId": "member-id"}]}, "leave out 1 other"),
        ({"configs": [{"configId": "c", "version": 1, "labelSealed": True}]}, "labelled config"),
    ],
)
def test_a_key_change_that_would_lose_something_stops_before_it_is_sent(
    portal: Portal, fake: dict, needle: str
) -> None:
    key = portal.run({"mode": "passkey-new"})
    with pytest.raises(agp.ProofError, match=needle):
        portal.run({"mode": "rotate", "passkey": key}, **fake)
    assert portal.sent("POST", "/configs/key-change/complete") == []


def test_a_refusal_of_the_server_carries_no_secret(portal: Portal) -> None:
    key = portal.run({"mode": "passkey-new"})
    portal.source = portal.source.replace("[VAULT_CLIENT_HEADER]", "['X-Other']")
    with pytest.raises(agp.ProofError, match="vault_client_outdated") as caught:
        portal.run({"mode": "rotate", "passkey": key})
    for secret in (CODE, "cookie-value", key["jwk"]["d"]):
        assert secret not in str(caught.value)
