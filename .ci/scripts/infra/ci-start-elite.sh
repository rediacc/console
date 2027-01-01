#!/bin/bash
# Start the elite on-premise services: a shim over rediacc_ci.infra.ci_start_elite (path contract of the .ci/breakpoint tree).
set -euo pipefail
PYTHONPATH="$(dirname "${BASH_SOURCE[0]}")/../..${PYTHONPATH:+:$PYTHONPATH}" exec python3 -P -m rediacc_ci.infra.ci_start_elite "$@"
