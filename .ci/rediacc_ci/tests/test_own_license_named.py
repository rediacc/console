"""Everything we publish names our own licence, the Rediacc Source License, and nothing says MIT (it did from 2025-12-05 to 2026-12-23).

The third-party lists name the licences of other people's software and are not read here.
"""

from __future__ import annotations

import io
import json
import re
import subprocess
import tarfile
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.build.cli_license import license_beside_manifest
from rediacc_ci.release import update_homebrew_tap as tap

if typing.TYPE_CHECKING:
    import pathlib

ROOT = paths.repo_root()
CLI = ROOT / "packages" / "cli"
OWN = "SEE LICENSE IN LICENSE"


def manifests() -> list[pathlib.Path]:
    listed = subprocess.run(
        [
            "git",
            "ls-files",
            "package.json",
            ":(glob)packages/*/package.json",
            ":(glob)workers/*/package.json",
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()
    return [ROOT / name for name in listed]


def test_a_published_manifest_names_our_licence_and_a_private_one_no_other() -> None:
    # A template under packages/json/templates belongs to the customer who starts from it.
    read = {path: json.loads(path.read_text(encoding="utf-8")) for path in manifests()}
    published = [path for path, body in read.items() if not body.get("private")]
    assert CLI / "package.json" in published
    for path, body in read.items():
        allowed = (OWN,) if path in published else (OWN, None)
        assert body.get("license") in allowed, path
    lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
    assert lock["packages"]["packages/cli"]["license"] == OWN


def test_the_linux_packages_and_the_readme_name_it_too() -> None:
    nfpm = (ROOT / ".ci" / "config" / "nfpm.yaml").read_text(encoding="utf-8")
    assert re.findall(r"^license: (.*)$", nfpm, re.MULTILINE) == ['"Proprietary"']
    row = re.findall(
        r"^\| License \| (.*) \|$", (CLI / "README.md").read_text("utf-8"), re.MULTILINE
    )
    assert len(row) == 1
    assert "Rediacc Source License" in row[0]


def test_npm_packs_the_root_licence_and_leaves_no_copy(tmp_path: pathlib.Path) -> None:
    cli = tmp_path / "packages" / "cli"
    cli.mkdir(parents=True)
    text = (ROOT / "LICENSE").read_text(encoding="utf-8")
    (tmp_path / "LICENSE").write_text(text, encoding="utf-8")
    manifest = json.loads((CLI / "package.json").read_text(encoding="utf-8"))
    manifest = {key: manifest[key] for key in ("name", "version", "license", "files")}
    (cli / "package.json").write_text(json.dumps(manifest), encoding="utf-8")
    with license_beside_manifest(cli):
        subprocess.run(
            ["npm", "pack", "--offline", "--ignore-scripts", "--pack-destination", str(tmp_path)],
            cwd=cli,
            capture_output=True,
            check=True,
        )
    assert not (cli / "LICENSE").exists()
    (tarball,) = tmp_path.glob("*.tgz")
    with tarfile.open(fileobj=io.BytesIO(tarball.read_bytes())) as packed:
        member = packed.extractfile("package/LICENSE")
        assert member is not None
        assert member.read().decode("utf-8") == text


def test_without_the_root_licence_nothing_is_packed(tmp_path: pathlib.Path) -> None:
    cli = tmp_path / "packages" / "cli"
    cli.mkdir(parents=True)
    with pytest.raises(FileNotFoundError), license_beside_manifest(cli):
        pytest.fail("the block must not run")


def test_a_release_corrects_the_licence_line_of_the_formula() -> None:
    out = subprocess.run(
        ["sed", "-E", tap.LICENSE_SED],
        input='  version "1"\n  license "MIT"\n',
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    assert out == '  version "1"\n  license :cannot_represent\n'
