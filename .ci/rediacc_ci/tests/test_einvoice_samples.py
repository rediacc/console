"""The check of the invoice files gives no verdict when its tools or its controls are not what they claim to be."""

import hashlib

import pytest

from rediacc_ci.quality import einvoice_samples as gate


def test_a_tool_with_another_digest_is_refused_and_removed(tmp_path):
    tool = gate.Tool("tool.jar", "unused", hashlib.sha256(b"published").hexdigest())
    file = tmp_path / tool.file
    file.write_bytes(b"something else")
    with pytest.raises(gate.NoVerdictError, match="not the pinned one"):
        gate.fetched(tool, tmp_path)
    assert not file.exists()
    file.write_bytes(b"published")
    assert gate.fetched(tool, tmp_path) == file


def test_a_control_that_no_longer_fits_gives_no_verdict(tmp_path):
    samples = tmp_path / "samples"
    samples.mkdir()
    control = gate.Control("a.xml", "<total>1", "<total>2")
    (samples / "a.xml").write_text("<total>15</total>")
    broken = gate.broken_copy(samples, tmp_path, control)
    assert broken.read_text() == "<total>25</total>"
    (samples / "a.xml").write_text("<total>35</total>")
    with pytest.raises(gate.NoVerdictError, match="does not fit"):
        gate.broken_copy(samples, tmp_path, control)


def test_a_case_without_its_pdf_gives_no_verdict(tmp_path):
    (tmp_path / "a.xml").write_text("<x/>")
    with pytest.raises(gate.NoVerdictError, match="one XML and one PDF"):
        gate.check(tmp_path, tmp_path, tmp_path)
