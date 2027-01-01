"""Tests for rediacc_ci.ops.policy_record_proof against a fake bench (account routes, portal child, CLI): no network. Each clause has a control in which the fake breaks that one behaviour and the run must name it. The grant-scope judgement also runs for real, under tsx, on two envelopes the shared library seals."""

from __future__ import annotations

import json
import subprocess
from typing import Any, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import agent_grant_proof as agp
from rediacc_ci.ops import bench_store
from rediacc_ci.ops import policy_record_proof as prp
from rediacc_ci.proof import live_tier as LT

FIRST = "cfg-first-000"
TEAM = "team-1"


class FakeBench:
    """One config document per id, a CLI copy, and switches that break one behaviour each."""

    def __init__(self) -> None:
        self.ports: dict[str, int | None] = {FIRST: None}
        self.versions: dict[str, int] = {FIRST: 4}
        self.cli_copy: int | None = None
        self.grants: list[dict] = []
        self.deleted: list[str] = []
        self.enrolled = False
        self.portal_push_persists = True
        self.cli_refreshes = True
        self.cli_pushes = True
        self.stale_answer: dict = {
            "status": 426,
            "code": "CONFIG_ENVELOPE_UNSUPPORTED",
            "controlStatus": 200,
        }
        self.scope: dict = {
            "aOpened": 5,
            "asIs": "SliceMismatchError",
            "keysTried": 5,
            "keysOpened": 0,
            "keyFailures": 5,
            "bControl": True,
        }

    def child(self, request: dict) -> dict:
        mode = request["mode"]
        # A request that drops its config id must fail here, never be stored under an empty one.
        config = request["configId"] if mode in {"create", "push", "read"} else ""
        if mode == "configs":
            return {"configs": [{"configId": c, "teamId": None} for c in self.ports]}
        if mode == "create":
            self.ports[config], self.versions[config] = 22, 1
            return {"created": True}
        if mode == "push":
            if request["port"] is None or self.portal_push_persists:
                self.ports[config] = request["port"]
            self.versions[config] += 1
            return {"version": self.versions[config]}
        if mode == "read":
            return {"version": self.versions[config], "port": self.ports[config]}
        if mode == "stale":
            return dict(self.stale_answer)
        if mode == "grant":
            self.grants.append({"id": "g1" * 12, "label": request["label"], "revokedAt": None})
            return dict(self.scope)
        if mode == "handoff":
            assert request["url"].startswith("https://")
            self.enrolled = True
            return {"delivered": True}
        raise AssertionError(request)

    # the account routes
    def get(self, route: str) -> tuple[int, dict]:
        if route.endswith("/portal/org/teams"):
            return 200, {"teams": [{"id": TEAM}]}
        if route.endswith("/portal/subscription"):
            return 200, {"id": "sub-1"}
        assert "/agent-grants/org?storeId=store-1" in route, route
        return 200, {"grants": self.grants}

    def post(self, route: str, body: dict) -> tuple[int, dict]:
        assert route.endswith("/api-tokens"), route
        assert body["scopes"] == ["subscription:read"]
        return 201, {"token": "rdt_fake", "metadata": {"id": "tok-1"}}

    def delete(self, route: str) -> tuple[int, dict]:
        self.deleted.append(route)
        if "/agent-grants/" in route:
            self.grants[0]["revokedAt"] = "2026-12-22T00:00:00Z"
        return 200, {}


class FakeCli:
    def __init__(self, bench: FakeBench) -> None:
        self.bench = bench

    def enroll(self, deliver: Any) -> None:
        deliver("https://bench.example/account/config-remote#code=c&key=k&nonce=n")

    def marker(self) -> object:
        assert self.bench.enrolled
        if self.bench.cli_refreshes:
            self.bench.cli_copy = self.bench.ports[FIRST]
        return self.bench.cli_copy

    def set_marker(self, port: int) -> None:
        if self.bench.cli_pushes:
            self.bench.ports[FIRST] = port
            self.bench.versions[FIRST] += 1


def proof_of(fake: FakeBench) -> prp.Proof:
    return prp.Proof(
        child=fake.child,
        account=cast("agp.Portal", fake),
        store_id="store-1",
        cli=lambda _token: cast("prp.Cli", FakeCli(fake)),
        nonce="abc123",
    )


def test_every_clause_holds_on_a_bench_that_behaves() -> None:
    fake = FakeBench()
    proof = proof_of(fake)
    assert prp.run_clauses(proof) == []
    assert proof.cleanup() == []
    # The second config was made for the run and deleted after it, the marker is gone, the grant and the token are ended.
    assert proof.temp is not None
    assert any("/configs/%s?" % proof.temp.config_id in r for r in fake.deleted)
    assert fake.ports[FIRST] is None
    assert fake.grants[0]["revokedAt"]
    assert any(r.endswith("/api-tokens/tok-1") for r in fake.deleted)


@pytest.mark.parametrize(
    ("switch", "value", "clause", "needle"),
    [
        ("portal_push_persists", False, "portal round trip", "pulled port None"),
        ("cli_refreshes", False, "CLI round trip", "the CLI reads None"),
        ("cli_pushes", False, "CLI round trip", "the portal pulls port 2002"),
        (
            "stale_answer",
            {"status": 200, "code": None, "controlStatus": 200},
            "old client refused",
            "expected 426",
        ),
        (
            "stale_answer",
            {"status": 426, "code": "CONFIG_ENVELOPE_UNSUPPORTED", "controlStatus": 426},
            "old client refused",
            "control",
        ),
    ],
)
def test_one_broken_behaviour_fails_its_clause(
    switch: str, value: object, clause: str, needle: str
) -> None:
    fake = FakeBench()
    setattr(fake, switch, value)
    failed = prp.run_clauses(proof_of(fake))
    assert any(line.startswith(clause + ":") and needle in line for line in failed), failed


@pytest.mark.parametrize(
    ("field", "value", "needle"),
    [
        ("aOpened", 0, "opens nothing of its own"),
        ("bControl", False, "own leaf key did not open"),
        ("asIs", "opened", "expected SliceMismatchError"),
        ("keysTried", 0, "no key of the grant was tried"),
        ("keysOpened", 1, "opened a leaf of the second config"),
        ("keyFailures", 4, "failed on the key"),
    ],
)
def test_grant_scope_fails_without_each_of_its_conditions(
    field: str, value: object, needle: str
) -> None:
    fake = FakeBench()
    fake.scope[field] = value
    (line,) = prp.run_clauses(proof_of(fake))
    assert line.startswith("grant scope:")
    assert needle in line


def test_a_failed_clause_does_not_stop_the_later_ones() -> None:
    fake = FakeBench()
    fake.portal_push_persists = False
    fake.stale_answer = {"status": 200, "code": None, "controlStatus": 200}
    fake.scope["keysOpened"] = 2
    failed = prp.run_clauses(proof_of(fake))
    assert [line.split(":")[0] for line in failed] == [
        "portal round trip",
        "CLI round trip",
        "old client refused",
        "grant scope",
    ]


def test_json_value_reads_the_value_at_any_depth() -> None:
    assert prp.json_value('note\n{"data": {"pointer": "/x", "value": 2002}}\n') == 2002
    with pytest.raises(prp.ProofError, match="no value"):
        prp.json_value("Error: pointer not found")


@pytest.mark.parametrize("argv", [[], ["--config"], ["--config", "rediacc"], ["run", "eu-bench"]])
def test_parse_args_refuses_anything_but_a_bench_config(argv: list[str]) -> None:
    with pytest.raises(prp.ProofError) as refusal:
        prp.parse_args(argv)
    assert refusal.value.rc == 2


def test_parse_args_maps_a_bench_config_to_its_region() -> None:
    assert prp.parse_args(["--config", "eu-bench"]) == "eu"


def test_the_registry_check_runs_this_module_on_the_bench_config() -> None:
    check = LT.registry()["policy-record-roundtrip"]
    (run,) = LT.expand(check, "bench")
    assert run.argv == ("python3", "-m", prp.SELF, "--config", "eu-bench")
    assert set(check.surfaces) == {"account", "account-worker", "cli"}


# Two configs sealed by the shared library; the grant holder has the slice of the first only.
SCOPE_HARNESS = r"""
import {
  cutSliceKeys, generateConfigKey, randomBytes, selectiveDecryptSlice, selectiveEncrypt, importAesKey,
} from '@rediacc/shared/config-crypto';
import { generateCek } from '@rediacc/shared/config-crypto/rotation';
import { buildConfigPushPayload } from '@rediacc/shared/config-schema';
import { scopedPointers, wireSections } from '@rediacc/shared/config-slices';
import { fromFullConfig, decryptConfigPullPayload } from '@rediacc/shared/config-schema';
import { unwrapConfigKey } from '@rediacc/shared/config-crypto';
type Any = any;
__SCOPE__
async function seal(cek: CryptoKey, sdkDerived: CryptoKey, id: string) {
  const binding = { storeId: 'store-1', configId: id, teamId: null };
  const payload: Any = await buildConfigPushPayload({
    schemaVersion: 3, id, version: 1,
    resources: { machines: { m: { ip: '10.0.0.1', user: 'u', port: 22 } } },
  } as Any, { version: 1, sdkEpoch: 1, sdkDerived, cek, cekGeneration: 1, storeId: 'store-1' });
  const e = payload.envelope;
  const contentKey = await unwrapConfigKey(e.wrappedConfigKey, cek, {
    ...binding, configKeyVersion: e.configKeyVersion, cekGeneration: 1,
  });
  const full = await decryptConfigPullPayload(payload, { cek, sdkDerived, binding });
  return { payload, sdkDerived, binding, contentKey, configKeyVersion: e.configKeyVersion,
    pointers: scopedPointers(wireSections(fromFullConfig(full)), {}) };
}
async function main() {
  const cek = await generateCek();
  const sdkDerived = await importAesKey(randomBytes(32));
  const a = await seal(cek, sdkDerived, '11111111-1111-4111-8111-111111111111');
  const b = await seal(cek, sdkDerived, '22222222-2222-4222-8222-222222222222');
  const held = await cutSliceKeys(a.contentKey, { ...a.binding, configKeyVersion: a.configKeyVersion }, a.pointers);
  const good = await judgeScope(held, a, b);
  // The control: a grant that really holds the second config's keys is reported as opening it.
  const leaked = await cutSliceKeys(b.contentKey, { ...b.binding, configKeyVersion: b.configKeyVersion }, b.pointers);
  const bad = await judgeScope({ ...held, leaves: held.leaves.map((l, i) => ({ ...l, key: leaked.leaves[i].key })) },
    { ...a, payload: a.payload }, b).catch((e: Error) => ({ error: e.message }));
  console.log(JSON.stringify({ good, bad }));
}
main().catch((e) => { console.error(e.message); process.exit(1); });
"""


def test_the_scope_judgement_on_real_envelopes() -> None:
    root = paths.repo_root()
    tsx = root.joinpath(*bench_store.TSX_PARTS)
    assert tsx.exists(), (
        "%s is missing: python3 -m rediacc_ci.setup.install_deps --account-only" % tsx
    )
    done = subprocess.run(
        [str(tsx), "-e", SCOPE_HARNESS.replace("__SCOPE__", prp.SCOPE_TS)],
        cwd=str(root.joinpath(*bench_store.E2E_PARTS)),
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    answer = json.loads(done.stdout.strip().splitlines()[-1])
    assert prp.judge_scope(answer["good"]) is None, answer
    assert answer["good"]["keysTried"] > 0
    # Swapped keys break the grant's own config, so the control on A cannot pass.
    assert "error" in answer["bad"], answer


def test_the_region_prefix_is_read_from_the_code_the_server_sends() -> None:
    """Bench, 2026-12-22: the server names the mismatch in `code` and a sentence in `error`, so a match on `error` never retried."""
    source = paths.from_root(".ci", "rediacc_ci", "ops", "policy_record_proof.py").read_text(
        encoding="utf-8"
    )
    assert "body?.code === 'grant_region_mismatch'" in source
    assert "said.includes('grant_region_mismatch')" not in source


@pytest.mark.parametrize("mode", ["create", "push", "read"])
def test_the_fake_child_refuses_a_request_without_a_config_id(mode: str) -> None:
    with pytest.raises(KeyError, match="configId"):
        FakeBench().child({"mode": mode, "port": 1})
