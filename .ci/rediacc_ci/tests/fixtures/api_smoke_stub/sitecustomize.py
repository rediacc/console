"""Test-only: answers the account API smoke from a table instead of the network.

The verify_edge_endpoints and verify_stable_endpoints tests run the real module in a subprocess, whose hostnames are hard-coded production ones. Putting this directory first on that subprocess's PYTHONPATH makes `account_api_smoke.http_fetch` answer the green table, with the routes named in API_SMOKE_STUB_RED (`<path-suffix>=<code>`, comma separated) answering the given code.
"""

from __future__ import annotations

import os

from rediacc_ci.deploy import account_api_smoke

GREEN = {probe.path: probe.expect for probe in account_api_smoke.PROBES}


def _fetch(url: str) -> tuple[int, str]:
    path = "/" + url.split("//", 1)[1].split("/", 1)[1]
    code = GREEN.get(path, 404)
    for item in filter(None, os.environ.get("API_SMOKE_STUB_RED", "").split(",")):
        suffix, _, value = item.partition("=")
        if path.endswith(suffix):
            code = int(value)
    return code, "stub answer %d" % code


account_api_smoke.http_fetch = _fetch
