"""Turn the terminal's passkey question off for the organization of a throwaway test account.

An organization that is created now starts with the question on (NEW_ORG_SETTINGS in private/account/src/services/terminal-approval.service.ts), so rdc in a script ends with APPROVAL_NO_TERMINAL at every gated command on a config of the vault (`config ssh set` is one). The way out that rdc names is the portal's own: an owner turns the question off on the Org security page, with a passkey. This is that request, `PUT /configs/terminal-approval`, and the rule behind it stays in force. The passkey confirmation of the session comes from `POST /test/elevate`, which exists only on an account server in TEST_MODE, so a server of customers refuses this step."""

from __future__ import annotations

import json
from collections.abc import Callable

ROUTE = "/configs/terminal-approval"

# One API call in the owner's session: method, path below the API base, JSON body or None; the answer is its status and its text.
Call = Callable[[str, str, "dict | None"], "tuple[int, str]"]


class QuestionError(RuntimeError):
    """A step the account server refused, by name."""


def _step(call: Call, method: str, path: str, body: dict | None = None) -> dict:
    status, raw = call(method, path, body)
    try:
        answer = json.loads(raw)
    except ValueError:
        answer = None
    if not 200 <= status < 300 or not isinstance(answer, dict):
        raise QuestionError("%s %s answered HTTP %d: %s" % (method, path, status, raw[:300]))
    return answer


def turn_off(call: Call, email: str) -> bool:
    """Turn the question off as `email`, the owner whose signed-in session `call` uses. True when it was on, False when there was nothing to do; a refused step raises."""
    now = _step(call, "GET", ROUTE)
    if now.get("on") is False:
        return False
    _step(call, "POST", "/test/elevate", {"email": email, "method": "passkey"})
    _step(call, "PUT", ROUTE, {"orgId": now.get("orgId"), "on": False})
    after = _step(call, "GET", ROUTE)
    if after.get("on") is not False:
        raise QuestionError("the question is still on after PUT %s: %s" % (ROUTE, after))
    return True
