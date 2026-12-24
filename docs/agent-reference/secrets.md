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

## Two stores until Bitwarden retires

Bitwarden and OpenBao hold the same values. The rotation tool (`./run.sh rotation`), `bws_env store-from-env` and `bws_env put` write each value to Bitwarden first and to OpenBao once Bitwarden has accepted it, and read both back. When OpenBao does not take a value, the new one stays in Bitwarden, the run ends red and prints the repair:

```
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync repair <NAME>   # Bitwarden's value over OpenBao's
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync check           # every difference, by name
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync fill [--write]  # copy only what OpenBao lacks
```

**Names OpenBao holds alone.** `classes.openbao_only` of the map lists the private keys and similar names that never get a copy in Bitwarden (operator, 2026-12-24). Every Bitwarden writer refuses them; store one with `PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env store-from-env '<NAME> > <LOCAL>'`. For these names `check` is red when Bitwarden holds one, or when OpenBao does not. OpenBao's own backup is their only net.

`bao_env store-from-env` refuses every other name, since a value that OpenBao alone has got is undone by the next `repair`.

**When something fails half-way**, stderr says which store holds what. The exit code of `store-from-env` and `put` is 3 when OpenBao did not take a stored value, 4 when Bitwarden accepted it and could not be read back, 5 when `put` stored it and only the map of the names is behind, and 1 when a value is not stored. After 3, 4 or 5 the value is in use, so never make another one. Code that runs these verbs asks `bws_env.stored_note` for the meaning, and `test_ops_bao_sync.py` holds the list of its callers.

After a `repair` the two stores are equal, whichever value Bitwarden holds. When a rotation could not read Bitwarden back, it names both credentials: delete neither, rotate again, and delete the left-over one after that run has succeeded.

Do not rotate again when only OpenBao is behind: the new credential is in use. Nothing runs `check` on a schedule, because no CI job holds a token for both stores, so run it by hand after a change made in the Bitwarden web vault. `bws_env park` renames in Bitwarden alone.

## Find a listed name without a value

```
PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env missing
```

It asks OpenBao for every mapped name and prints the ones it holds no value for, exit 1 when there are any. The map gate cannot see this, because it compares committed files alone. `bao_sync fill --write` copies the missing ones.
