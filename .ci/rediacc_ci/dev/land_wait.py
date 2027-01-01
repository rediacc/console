"""Leaf module holding the land-lock wait, so `land_queue` reads it at import without importing `worktree_land_run`, whose import chain reaches `land_queue` again."""

import os


def env_seconds(name, default):
    try:
        return max(0.0, float(os.environ.get(name, "")))
    except ValueError:
        return default


# A land that finds the lock held queues for it this long before it is refused.
LAND_WAIT = env_seconds("REDIACC_LAND_LOCK_WAIT", 900.0)
