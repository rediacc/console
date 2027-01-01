"""Puts the root LICENSE into the CLI tarball: `packages/cli/package.json` says "SEE LICENSE IN LICENSE".

npm packs a LICENSE that lies beside the manifest, whatever `files` says. The one copy in git is the root's, so it lies there only while `npm pack` runs. `.npmrc` sets `ignore-scripts`, so a `prepack` script would never run.
"""

from __future__ import annotations

import contextlib
import shutil
import typing

if typing.TYPE_CHECKING:
    import pathlib


@contextlib.contextmanager
def license_beside_manifest(cli_dir: pathlib.Path) -> typing.Iterator[None]:
    """The root LICENSE beside `cli_dir`'s manifest while the block runs. Without a root LICENSE this raises, so nothing is packed."""
    copy = cli_dir / "LICENSE"
    shutil.copyfile(cli_dir.parents[1] / "LICENSE", copy)
    try:
        yield
    finally:
        copy.unlink(missing_ok=True)
