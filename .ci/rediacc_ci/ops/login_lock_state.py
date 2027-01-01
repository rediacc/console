"""The process-wide holder of the bench root login lock (`login_bench.root_login_lock`).

It lives in its own module, imported by its absolute name, so every copy of `login_bench` shares one holder: under `python3 -m rediacc_ci.ops.login_bench` the running module is `__main__`, while `bench_store` and `bench_ai_provider` import `rediacc_ci.ops.login_bench` again, and a holder kept in each copy made the reentrant lock open a second descriptor and block on its own flock (2026-12-20, `npm run login:bench` hung at the AI-provider seed step).
"""

from __future__ import annotations

from typing import Any

# The lock file name -> (the holding thread's ident, the held lock object).
HOLDER: dict[str, tuple[int, Any]] = {}
