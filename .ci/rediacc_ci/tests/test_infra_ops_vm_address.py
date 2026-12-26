"""`rediacc_ci.infra.ops_vm_address`: each VM's address by its id, or none at all."""

from __future__ import annotations

import io
import json

import pytest

from rediacc_ci.infra import ops_vm_address

WANTED = ["worker_ip=11", "worker2_ip=12"]


def _status(tmp_path, *vms):
    path = tmp_path / "status.json"
    path.write_text(json.dumps({"data": {"vms": list(vms)}}), encoding="utf-8")
    return str(path)


def test_each_vm_is_found_by_its_id_not_by_its_place(tmp_path, capsys):
    path = _status(tmp_path, {"id": 12, "ip": "b"}, {"id": 1, "ip": "x"}, {"id": 11, "ip": "a"})
    assert ops_vm_address.main([path, *WANTED]) == 0
    assert capsys.readouterr().out == "worker_ip=a\nworker2_ip=b\n"


@pytest.mark.parametrize("second", [[], [{"id": 12, "ip": ""}], [{"id": 12, "ip": None}]])
def test_a_vm_without_an_address_is_named_and_nothing_is_printed(tmp_path, capsys, second):
    path = _status(tmp_path, {"id": 11, "ip": "a"}, *second)
    assert ops_vm_address.main([path, *WANTED]) == 1
    out, err = capsys.readouterr()
    assert out == ""
    assert "no address for VM 12" in err


def test_an_answer_without_a_list_is_an_error(tmp_path, capsys):
    path = tmp_path / "status.json"
    path.write_text("not json", encoding="utf-8")
    assert ops_vm_address.main([str(path), *WANTED]) == 1
    assert "no list of VMs" in capsys.readouterr().err


def test_the_answer_is_read_from_stdin(monkeypatch, capsys):
    vms = [{"id": 11, "ip": "a"}, {"id": 12, "ip": "b"}]
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps({"data": {"vms": vms}})))
    assert ops_vm_address.main(["-", *WANTED]) == 0
    assert capsys.readouterr().out == "worker_ip=a\nworker2_ip=b\n"


def test_an_empty_answer_is_an_error(monkeypatch):
    monkeypatch.setattr("sys.stdin", io.StringIO(""))
    assert ops_vm_address.main(["-", *WANTED]) == 1
