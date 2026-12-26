"""The server side of the advisory watch: the root session, the watch routes and the draft route.

SESSIONS are the existing root sign-in and nothing else: `rediacc_ci.feedback.client.open_region`, a root API token session for eu, us and asia (`rediacc_ci.ops.root_login`) and the bench sign-in for `bench`. The credentials arrive in the environment of a child under their Bitwarden profile; nothing here reads, prints or stores one.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from rediacc_ci.advisory_watch import foreign
from rediacc_ci.feedback import client

if TYPE_CHECKING:
    from collections.abc import Mapping, Sequence

ROUTE = "/admin/advisories"
SETTLE_BATCH = 100


class WatchError(RuntimeError):
    def __init__(self, message: str, rc: int = 1):
        super().__init__(message)
        self.rc = rc


def _refused(what: str, status: int, answer: Mapping[str, Any]) -> WatchError:
    if status == 404 and "/watch" in what:
        return WatchError("%s: this server does not have the advisory watch yet" % what)
    return WatchError("%s answered %s" % (what, foreign.cut(client._describe(status, answer), 300)))


class Watch:
    """The routes over an open root session (`get(route)`, `post(route, body)`)."""

    def __init__(self, transport: Any):
        self._t = transport

    def _get(self, route: str) -> dict[str, Any]:
        status, answer = self._t.get(ROUTE + route)
        if status != 200:
            raise _refused("GET " + ROUTE + route.split("?", 1)[0], status, answer)
        return answer

    def _post(self, route: str, body: dict[str, Any]) -> dict[str, Any]:
        status, answer = self._t.post(ROUTE + route, body)
        if status not in (200, 201):
            if answer.get("code") == "ADVISORY_NOT_AUTHORING":
                raise WatchError(
                    "this server does not author advisories yet (ADVISORY_AUTHORING is off); "
                    "the draft file is kept"
                )
            raise _refused("POST " + ROUTE + route, status, answer)
        return answer

    def report(self) -> dict[str, Any]:
        return self._get("/watch")

    def find(self, ident: str) -> dict[str, Any] | None:
        """The item `ident` names whatever its age, None when no stored record of a watched component does."""
        if foreign.vuln_id(ident) == foreign.NO_ID:
            raise WatchError("%r is no vulnerability id" % ident, rc=2)
        items = self._get("/watch?item=" + ident).get("items") or []
        return items[0] if items else None

    def item(self, ident: str) -> dict[str, Any]:
        """`find`, where a missing item is an error."""
        found = self.find(ident)
        if found is None:
            raise WatchError("%s: no stored record of a watched component names it" % ident)
        return found

    def status(self) -> dict[str, Any]:
        return self._get("/watch/last")

    def end_look(self, snapshot_at: str, open_items: int, urgent_items: int) -> dict[str, Any]:
        return self._post(
            "/watch/looks",
            {"snapshotAt": snapshot_at, "openItems": open_items, "urgentItems": urgent_items},
        )

    def settle(self, rows: Sequence[Mapping[str, Any]]) -> None:
        body = [{k: r[k] for k in ("item", "verdict", "kev")} for r in rows]
        for i in range(0, len(body), SETTLE_BATCH):
            self._post("/watch/settled", {"items": body[i : i + SETTLE_BATCH]})

    def entry(self, ident: str) -> dict[str, Any]:
        return self._get("/" + ident)["advisory"]

    def create(self, draft: dict[str, Any]) -> dict[str, Any]:
        return self._post("", draft)["advisory"]


def open_watch(region: str, write: bool) -> Watch:
    try:
        return Watch(client.open_region(region, write))
    except client.FeedbackError as exc:
        raise WatchError(str(exc), rc=exc.rc) from None
