"""The approval of a delete of hosted backups, given by the drill itself in the place of a person: it has nobody at a screen.

The account server refuses a request that deletes backups, or keeps them for a shorter time, with `BACKUP_DELETE_APPROVAL_REQUIRED` and the step to approve. In real use a person then approves exactly that step with a passkey; here the drill does, and the same request goes out again with the receipt in `X-Console-Receipt` (private/account src/middleware/delete-receipt.ts). Nothing here goes around that: the drill enrols a passkey of its own on its throwaway account, with a code of that account's authenticator app, through the portal's own routes, signs the server's challenge with it, and the server checks the signature as it checks any other.

The passkey is the software authenticator of `rediacc_ci.ops.agent_grant_proof`, a real P-256 key whose private half lives in this process for the length of the drill. The text of the request is the one `rdc` sends, built by the same shared function.
"""

from __future__ import annotations

import base64
import json
import os
import secrets
import subprocess
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.drills import lib
from rediacc_ci.ops import agent_grant_proof, bench_store

if TYPE_CHECKING:
    import http.cookiejar
    from collections.abc import Callable

APPROVAL_REQUIRED = "BACKUP_DELETE_APPROVAL_REQUIRED"
RECEIPT_HEADER = "X-Console-Receipt"
REQUESTER = "backup-drill"
CHILD_TIMEOUT_S = 120

_BEGIN, _END = "// AUTHENTICATOR-BEGIN", "// AUTHENTICATOR-END"

CHILD_TS = (
    """
import * as nodeCrypto from 'node:crypto';
import { newActionPollSecret, summaryCommandLine } from '@rediacc/shared/approval';
"""
    + agent_grant_proof.PORTAL_TS.split(_BEGIN, 1)[1].split(_END, 1)[0]
    + """
const MODES = {
  enrol: (asked) => {
    const passkey = newPasskey();
    return { passkey, registration: registerPasskey(passkey, asked.options, asked.origin) };
  },
  raise: async (asked) => ({
    command: summaryCommandLine(undefined, asked.step),
    ...(await newActionPollSecret()),
  }),
  sign: (asked) => ({ assertion: signWithPasskey(asked.passkey, asked.options, asked.origin) }),
};
async function main() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const asked = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  console.log(JSON.stringify(await MODES[asked.mode](asked)));
}
main().catch((error) => {
  console.error(error);
  process.exit(1);
});
"""
)


def child(request: dict) -> dict:
    """Run CHILD_TS for one request. The request, the private key in it included, goes in on stdin and never on a command line."""
    root = paths.repo_root()
    try:
        done = subprocess.run(
            [str(root.joinpath(*bench_store.TSX_PARTS)), "-e", CHILD_TS],
            cwd=str(root.joinpath(*bench_store.E2E_PARTS)),
            env=dict(os.environ),
            input=json.dumps(request),
            capture_output=True,
            text=True,
            check=False,
            timeout=CHILD_TIMEOUT_S,
        )
    except subprocess.TimeoutExpired:
        raise lib.GatewayError(
            "the drill's authenticator (%s) gave no answer in %d s"
            % (request["mode"], CHILD_TIMEOUT_S)
        ) from None
    answer = lib.json_obj((done.stdout.strip().splitlines() or [""])[-1])
    if done.returncode != 0 or not answer:
        raise lib.GatewayError(
            "the drill's authenticator (%s) exited %d: %s"
            % (request["mode"], done.returncode, done.stderr.strip()[-600:])
        )
    return answer


def _random() -> str:
    return base64.b64encode(secrets.token_bytes(32)).decode()


class DeleteApprover:
    """The owner of the drill's organization with a passkey: `receipt` approves one refused request."""

    def __init__(
        self,
        drill: lib.Drill,
        jar: http.cookiejar.CookieJar,
        ask: Callable[[dict], dict] = child,
    ) -> None:
        self.d = drill
        self.jar = jar
        self.ask = ask
        self.passkey: dict = {}

    @property
    def origin(self) -> str:
        """The site of the dev gateway's passkeys (WEBAUTHN_ORIGIN in core/account_lifecycle.py), whatever address the drill dials."""
        return "http://localhost:%s" % self.d.gateway_port()

    def _post(self, what: str, path: str, body: dict, token: str = "") -> dict:
        status, text = self.d.account_call(
            "POST", path, body, None if token else self.jar, token=token
        )
        if not 200 <= status < 300:
            raise lib.GatewayError("%s was refused (%d): %s" % (what, status, text[:300]))
        return lib.json_obj(text)

    def enrol(self) -> None:
        """Give the account its first passkey, as the portal does when it sets up the config store: that is the one place where a person without a passkey gets one. The drill never opens the store, so its keys are random bytes that nobody keeps."""
        email = self.d.session_email(self.jar, "a passkey")
        self.d.account_ensure_two_factor(self.jar, email)
        options = self._post("the passkey registration", "/configs/passkey/register", {})
        made = self.ask({"mode": "enrol", "options": options, "origin": self.origin})
        self._post(
            "the config store setup",
            "/configs/setup",
            {
                "sdkMaster": _random(),
                "serverSecret": _random(),
                "orgPassphrase": _random(),
                "slots": [
                    {
                        "method": "passkey",
                        "kdfParams": {
                            "method": "passkey",
                            "credentialId": made["passkey"]["credentialId"],
                        },
                        "wrappedCek": _random(),
                    }
                ],
                "passkeyRegistration": made["registration"],
                "code": self.d.account_totp_code(email),
            },
        )
        self.passkey = made["passkey"]
        self.d.note("enrolled a passkey for the drill account %s" % email)

    def receipt(self, refusal: str, token: str) -> str:
        """Approve the step that `refusal` names and return the receipt header's value. `token` is the one the refused request carried: whoever wants to delete asks for the approval."""
        refused = lib.json_obj(refusal)
        step, digest = refused.get("step"), refused.get("stepDigest")
        if refused.get("code") != APPROVAL_REQUIRED or not step or not digest:
            raise lib.GatewayError("the refusal names no step to approve: %s" % refusal[:300])
        if not self.passkey:
            self.enrol()
        text = self.ask({"mode": "raise", "step": step})
        raised = self._post(
            "the approval request",
            "/action-requests",
            {
                "requesterKind": "cli",
                "requesterId": REQUESTER,
                "step": step,
                "stepDigest": digest,
                "summary": {
                    "command": text["command"],
                    "machine": None,
                    "repo": None,
                    "grand": False,
                    "requesterLabel": REQUESTER,
                    "deviceLabel": None,
                },
                "pollVerifier": text["pollVerifier"],
            },
            token,
        )
        path = "/action-requests/%s" % raised["request"]["id"]
        issued = self._post("the approval challenge", path + "/challenge", {})
        signed = self.ask(
            {
                "mode": "sign",
                "passkey": self.passkey,
                "options": issued["options"],
                "origin": self.origin,
            }
        )
        self._post(
            "the approval",
            path + "/decide",
            {
                "decision": "approve",
                "nonce": issued["nonce"],
                "assertion": signed["assertion"],
            },
        )
        answer = self._post(
            "the poll of the approval", path + "/poll", {"pollSecret": text["pollSecret"]}
        )
        if not answer.get("receipt"):
            raise lib.GatewayError(
                "the approved request gave no receipt (%s)" % answer.get("status")
            )
        return base64.urlsafe_b64encode(json.dumps(answer["receipt"]).encode()).decode().rstrip("=")
