"""The addresses of named VMs from `rdc ops status -o json`, as step outputs.

    PYTHONPATH=.ci python3 -m rediacc_ci.infra.ops_vm_address <status.json|-> worker_ip=11 worker2_ip=12

`-` reads the answer from stdin. Prints one `<name>=<address>` line per argument, for `$GITHUB_OUTPUT`. A VM is selected by its id, never by its place in the list. A VM with no address, or none of that id, ends the run with rc 1 and nothing on stdout, so a later step never works with half the addresses.
"""

from __future__ import annotations

import json
import pathlib
import sys


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print("usage: ops_vm_address <status.json|-> <name>=<vm id>...", file=sys.stderr)
        return 2
    text = sys.stdin.read() if argv[0] == "-" else pathlib.Path(argv[0]).read_text("utf-8")
    try:
        found = {vm.get("id"): vm.get("ip") for vm in json.loads(text)["data"]["vms"]}
    except (ValueError, KeyError, TypeError, AttributeError):
        print("::error::ops status gave no list of VMs", file=sys.stderr)
        print(text, file=sys.stderr)
        return 1
    lines = []
    for wanted in argv[1:]:
        name, _, vm = wanted.partition("=")
        address = found.get(int(vm))
        if not address:
            print("::error::ops status lists no address for VM %s" % vm, file=sys.stderr)
            print(text, file=sys.stderr)
            return 1
        lines.append("%s=%s" % (name, address))
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
