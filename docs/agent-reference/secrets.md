# Secrets: the OpenBao archive and bin

Every CI and local secret lives in OpenBao under a path the map `.ci/config/bao-secret-map.json` assigns. Two classes hold names no workflow or profile reads, and both sit under `admin/`, readable by the local admin token only:

- **archive** (`admin/archive/<NAME>`): kept for future use. A reserved name, a recovery copy, or a value a later feature will read.
- **bin** (`admin/bin/<NAME>`): retired, or left over after a removal. Safe to delete once the reason no longer matters.

Every archive and bin name carries a one-line reason in `classes.reasons` of the map. `npm run check:ci-bao-map` is red for a name without one, and for a reason whose name is in neither list.

## List them

```
PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env classes [archive|bin|admin|local|all] [--json]
```

Each row is the class, the name, the OpenBao path and the reason (archive and bin only). The verb reads the committed map alone: no token, no network, no secret value.

## Move or add a name

Edit the class list and its reason in `classes`, then run `PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write`. A moved name moves in the live store too.

## Find a listed name without a value

```
PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env missing
```

It asks OpenBao for every mapped name and prints the ones it holds no value for, exit 1 when there are any. The map gate cannot see this, because it compares committed files alone. Copy a missing value from Bitwarden with `bws_env exec --profile <P> -- python3 -m rediacc_ci.core.bao_env store-from-env <NAME>`.
