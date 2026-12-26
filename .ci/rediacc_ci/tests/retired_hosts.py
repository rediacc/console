"""The eu bench hosts retired by PLAN-multi-region-bench M4, kept in one place so the tests that prove each is refused or unrouted name them through one symbol. The list itself is `bench.retiredHosts` of regions.json, which the CLI reads too."""

import json

from rediacc_ci import paths

_EU = next(
    row
    for row in json.loads(paths.from_root("regions.json").read_text(encoding="utf-8"))["regions"]
    if row["id"] == "eu"
)
RETIRED_BENCH_HOST = _EU["bench"]["retiredHosts"][0]
RETIRED_BENCH_ORIGIN = "https://" + RETIRED_BENCH_HOST
RETIRED_PROXY_BENCH_HOST = "proxy." + RETIRED_BENCH_HOST
