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

## Which store the profiles are read from

`.ci/config/secret-store.json` says it for every profile of `secret-supply.json`: `"store"` is `bitwarden` or `openbao` (`openbao` since 2026-12-25), and `"exceptions"` gives single profiles the other one, as in `{"rotation": "bitwarden"}`. `bws_env exec`, `names` and `cache-to`, and every tool that hydrates a profile, follow it and print `secrets come from <store> (<what said so>)` on stderr. With no value left to read, nothing is read and nothing is printed.

- **One store per command.** When it fails or lacks a value the command is refused; the other store is never asked. Profiles of two stores in one command are refused as well.
- **For one command:** `REDIACC_PROFILE_STORE=openbao <command>`. It goes before the exceptions, and the children of that command inherit it. It is never exported in a shell profile. `./run.sh devbox exec` passes it on.
- **Bench deploys** compare the rotated values with the store their profile is read from.
- **Tokens.** OpenBao is read through an open door (*The two doors* below), else with `~/.config/rediacc/bao-release-token`, and profiles with their own `token_file` with `bao-admin-token`. A token is renewed before it expires with `scripts/dev/bao-rotate.py` (`--kind release`, `admin` or `pr` for one alone), on the host; one that has expired is replaced as described in *A dead token* below. The devbox binds both files read-only when they exist, and a re-minted token reaches it only once the container is recreated.
- **Writes do not follow the setting**; the next section holds for them. `bws_env compare` always reads Bitwarden, and `bao_env exec` always reads OpenBao.

## The two doors

An agent reaches OpenBao through a door that a person opened, for a limited time:

| Door | Open for | Reads | Writes |
|---|---|---|---|
| `test` | up to 12 hours | the names of bench and of the tests, by exact path | nothing |
| `production` | up to 1 hour, with a purpose | what `bao-release-token` reads | what `bao-release-token` writes |

```
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open production --why 'deploy eu after the fix'
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door status
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door close          # both doors; or: close test
```

`open` belongs to a person in a terminal window that no agent session started. It asks for the Bitwarden master password, reads one entry, locks the vault and puts a token in memory. `--minutes N` makes the time shorter. Everybody may run `close` and `status`. Each opening is one line in `~/.config/rediacc/bao-door.log`.

**Which token is read.** `bao_env` and `bws_env` take the production door, else the test door, else `bao-release-token`. So an open test door is narrower than the old file: it refuses a production name and says so. The admin and pr tokens stay in their files and know no door.

**What the test door reads** is generated into `.ci/config/bao-policies/policies/agent-test.hcl` from `classes.doors` of the map: the names that a profile in `test_profiles` binds, plus `test_names`. A new name or profile is production until it is listed there. `npm run check:ci-bao-map` prints the names of the test door that production uses too.

**The switch.** While `classes.doors.enforced` is `false`, the old file is read when both doors are closed. With `true` it is not read any more, and a closed door is a refusal that names the command. The switch does not delete the file or revoke its token; both are done by hand. The admin token and `bao-init.json` stay readable for every process of the user until they leave this computer.

### The logins in Bitwarden

A person can bring the logins of our own systems in their vault into step with the store while a door opens. There is one entry per person and host: the root login of each bench and each stored test person (`BENCH_PERSONS_<REGION>`), and through the production door the root login of each region too. A normal opening does not look at them.

```
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test --entries show     # change nothing, print what differs and what is missing
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test --entries make     # make the missing entries, and update
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test --entries update   # write new passwords of the benches
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test --entries rename   # give the entries with the old name the new one
```

`--entries update-all` also writes production logins, user names and codes. The other words name such a change and leave it. The production door takes the same words.

**The second question.** The store is read while the vault is locked. When there is something to compare, `bw` asks for the master password again, and the vault is open for at most 60 seconds (up to 240 with `make` and `rename`, which write many); each `bw` gets the time that is left. What was not reached is named, and the same command goes on with it. `bw` hands over only the entries with "rediacc" in the name, the user name, the host of an address or the notes.

**Whose an entry is.** Only an entry with the field `rediacc-login` is written, and only `make` creates one. Any other entry stays as it is, also with the same name or address. Nothing is deleted. Two entries with the same key are both left alone, and so is an entry with a passkey. An entry in the trash is named, and `make` creates no second one until it is put back or deleted for good.

**The names** put the part that differs first: `owner · bench-eu`, `root · eu`. Only `rename` changes the name of an entry, and nothing else of it. It renames an entry whose name is exactly the one this tool gave before (`Rediacc <host>` or `Rediacc <host>, <person>`). A name that a person has changed stays, and so does the name of an entry with a passkey. `show` lists what would be renamed.

**What a write changes** with the other words is the password, the code and the user name where they differ, and the field `rediacc-login-check`. The entry is read again after each write, and any other difference stops the run. Bitwarden keeps the old password in the history of the entry.

**The hosts.** Each host has to be one of the product domain. `make` refuses a `regions.json` that is not committed or differs from the development branch on `origin`, fetched just then, before any door opens.

**A login changed by hand** stays, because nobody can tell which side is newer. When the store is right, delete the entry for good and run `make`. When Bitwarden is right, the store needs the new value.

**Exit codes.** 3: the door is open, but the entries are not finished, and one line names them. 4: the entries are finished, but the vault could not be locked; run `bw lock` by hand. 1: a refusal or another failure, as for every opening.

### Set up the opener, once

First the policies and the token roles go live, from the main checkout after the push:

```
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies apply --as root --write
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies token-role-apply --as root --write
```

Then a person makes the opener token and puts it into a new Bitwarden entry named `OpenBao door opener`, in a terminal of their own. No value appears on the screen or in an argument:

```
cd ~/.config/rediacc && export BW_SESSION="$(bw unlock --raw)"
jq -er '"X-Vault-Token: " + .root_token' bao-init.json |
  curl -q -fsS -H @- -d '{"policies":["door-opener"],"no_default_policy":true,"period":"768h","display_name":"door-opener"}' https://bao.rediacc.io/v1/auth/token/create-orphan |
  jq -ec '{type:1,name:"OpenBao door opener",login:{username:"door-opener",password:.auth.client_token}}' |
  bw encode | bw create item | jq -r '"made: " + .name'
bw lock; unset BW_SESSION
```

The opener lives for 32 days and every opening renews it. After 32 days without one, delete the entry and run the block again. Two entries with this name are refused; `--entry <id>` picks one. A block that stops halfway can leave a live token: *A dead token* below lists it with `KIND` replaced, as `token-door-opener` in place of `token-local-$KIND`.

## Policies and login roles on the live server

`.ci/config/bao-policies/` holds what each token may read (`policies/`), who may log in from CI (`roles/`) and what a token role hands out (`token-roles/`). All are rendered from the map.

```
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies check --as root                # policies and local tokens
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies apply --as root                # lists what it would write
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies apply --as root --write        # writes and reads back
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies role-check --as root           # login roles, every difference by field
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies role-apply --as root           # lists what it would write
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies role-apply --as root --write   # writes and reads back
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies token-role-check --as root     # token roles, the same way
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies token-role-apply --as root     # lists; --write writes
```

The role commands and `apply` take their text from the commit only: a policy or a role changed in the working tree is refused until it is committed. `--write` also needs the committed map, fetches the development branch from `origin` and refuses unless the map, the policies and both sorts of roles of the checkout are exactly those of that branch. So it runs in the main checkout, after the push, and a checkout that is behind pulls first. It refuses as well while `BAO_ENV_ROOT`, `BAO_ADDR`, `BAO_ACTION_DIR` or `REDIACC_CI_ROOT` is set. The write verbs take the root token only: the admin policy grants nothing on these paths. A live role that no file names stays red and is deleted by hand.

## A dead token

An expired or revoked token cannot renew itself, and `bao-rotate.py` then stops with `minting failed (credential)`: the admin token has no right to make tokens. The right it would need (`sudo` on `auth/token/create-orphan`) lets its holder make a token with any other policy, so it is not granted. The operator makes the new token with the root token instead, which travels on no command line. `curl -q` comes first in every call, because a `~/.curlrc` that says `verbose` would print the token.

| Token | `KIND` | `POLICY` |
|---|---|---|
| release | `release` | `local-release` |
| admin | `admin` | `local-admin` |
| pr | `pr` | `pr-safe` |

```
KIND=release POLICY=local-release
cd ~/.config/rediacc && (umask 077
jq -er '"X-Vault-Token: " + .root_token' bao-init.json |
  curl -q -fsS -H @- -d "{\"policies\":[\"$POLICY\"],\"period\":\"768h\",\"display_name\":\"local-$KIND\"}" https://bao.rediacc.io/v1/auth/token/create-orphan |
  jq -er .auth.client_token > "bao-$KIND-token.new") && mv "bao-$KIND-token.new" "bao-$KIND-token"
```

`bao_policies check --as root` then says whether the token carries the policy the map names.

**The old token is not revoked by this.** An expired one needs nothing. One that still works stays valid until its period ends, and the `mv` overwrites the only copy, so keep it first: `cp -p "bao-$KIND-token" "bao-$KIND-token.old"`. Once the new token is proved, let the old one revoke itself:

```
F="bao-$KIND-token.old"
sed 's/^/X-Vault-Token: /' "$F" | curl -q -fsS -H @- -X POST https://bao.rediacc.io/v1/auth/token/revoke-self && rm "$F"
```

**A run that stops halfway** can leave a live token behind. Clean up before the next try:

- `bao-$KIND-token.new` holds a token: run the two lines above with `F="bao-$KIND-token.new"`, which revokes it and then deletes the file.
- The file is empty: delete it. The answer may have been lost after the server had made the token, so list the tokens of that kind:

```
root() { jq -er '"X-Vault-Token: " + .root_token' bao-init.json; }
API=https://bao.rediacc.io/v1/auth/token
root | curl -q -fsS -H @- "$API/accessors?list=true" | jq -r '.data.keys[]' | while read -r A; do
  root | curl -q -fsS -H @- -d "{\"accessor\":\"$A\"}" "$API/lookup-accessor"
done | jq -r --arg N "token-local-$KIND" '.data | select(.display_name == $N) | "\(.creation_time | todate) \(.accessor)"' | sort
```

A line with the minute of the failed run (UTC) is the lost token. No such line means that none was made, unless curl reported an error above: that token was not looked at, so run the listing again. An accessor revokes its token and reads nothing: `root | curl -q -fsS -H @- -d '{"accessor":"<accessor>"}' "$API/revoke-accessor"`.

## Two stores until Bitwarden retires

Bitwarden and OpenBao hold the same values. The rotation tool (`./run.sh rotation`), `bws_env store-from-env` and `bws_env put` write each value to Bitwarden first and to OpenBao once Bitwarden has accepted it, and read both back. When OpenBao does not take a value, the new one stays in Bitwarden, the run ends red and prints the repair:

```
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync repair <NAME>   # Bitwarden's value over OpenBao's
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync check           # every difference, by name
PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync fill [--write]  # copy only what OpenBao lacks
```

**Names OpenBao holds alone.** `classes.openbao_only` of the map lists the private keys and similar names that never get a copy in Bitwarden (operator, 2026-12-24). Every Bitwarden writer refuses them; store one with `PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env store-from-env '<NAME> > <LOCAL>'`. For these names `check` is red when Bitwarden holds one, or when OpenBao does not. OpenBao's own backup is their only net.

`bao_env store-from-env` refuses every other name, since a value that OpenBao alone has got is undone by the next `repair`.

**When something fails half-way**, stderr says which store holds what. The exit code of `store-from-env` and `put` is 3 when OpenBao did not take a stored value, 4 when Bitwarden accepted it and could not be read back, 5 when `put` stored it and only the map of the names is behind, 6 when the write failed and could not be read back, so that nobody knows whether Bitwarden has it, 7 when Bitwarden reads back another value while OpenBao holds the new one, and 1 when a value is not stored. A write that fails is read back first, and one that landed although its answer was lost counts as stored. After 3, 4, 5 or 7 the value is kept, so never make another one. After 7, run the same command again and not the repair, which would copy Bitwarden's older value. After 6, wait until Bitwarden answers and run the same command again. Code that runs these verbs asks `bws_env.stored_note` for the meaning, and `unstored_note` when that is None, and `test_ops_bao_sync.py` holds the list of its callers.

After a `repair` the two stores are equal, whichever value Bitwarden holds. When a rotation could not read Bitwarden back, it names both credentials: delete neither, rotate again, and delete the left-over one after that run has succeeded. AWS has no room for that third key; the next section says what to do there.

Do not rotate again when only OpenBao is behind: the new credential is in use. Nothing runs `check` on a schedule, because no CI job holds a token for both stores, so run it by hand after a change made in the Bitwarden web vault. `bws_env park` renames in Bitwarden alone.

## AWS: both key slots of a user are taken

AWS gives an IAM user two access keys. After a rotation of `ses-eu`, `ses-us` or `ses-bench` whose push failed for some consumer, both are in use: what was pushed has the new key, what failed has the old one, and `rotate` refuses to run again. The manifest still names the old key alone. The run prints these steps with the ids filled in where it knows them. Deleting comes last, because it cannot be undone:

1. **Keep the key whose pair Bitwarden holds.** Its secret can be read nowhere else. That is the new key when the `bitwarden-sm:` push went through, and the old one when it failed before writing. When only the id was written or the read-back failed, make the pair whole first: a rotation keeps the earlier value as `<NAME>__ROTATED_<time>` in Bitwarden's Trash for 30 days. Then `bao_sync repair` both names.
2. **Move every consumer that has the other key.** Deploying a Worker writes Bitwarden's pair into it. The second names of a failed `bws-alias:` are written with `bws_env put`. Grafana (`observability-smtp:`) has no command of its own: its login is `GF_SMTP_USER` and `GF_SMTP_PASSWORD` in the observability repo, the password is derived from the secret (`sesSmtpPassword`), and until it is changed the other key stays.
3. **See that the other key is no longer used:** `aws iam get-access-key-last-used --access-key-id <other>`.
4. **Turn it off, do not delete it:** `aws iam update-access-key --user-name <user> --access-key-id <other> --status Inactive`. If a consumer stops sending, `--status Active` brings it back at once; then go back to step 2.
5. **After a few days in which every consumer still sent mail, delete it:** `aws iam delete-access-key --user-name <user> --access-key-id <other>`.
6. **Bring the manifest in line.** If the new key was kept, write it into `private/account/rotation-manifest.json` as the active version and mark the old one `deleted`; the rotation is then complete. If the old key was kept, run `./run.sh rotation rotate <slug>` again.

When one of the two is already `Inactive` or in its grace days, `rotate` names the shorter way instead: `./run.sh rotation deactivate <slug>` and `./run.sh rotation delete <slug>`.

## Find a listed name without a value

```
PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env missing
```

It asks OpenBao for every mapped name and prints the ones it holds no value for, exit 1 when there are any. The map gate cannot see this, because it compares committed files alone. `bao_sync fill --write` copies the missing ones.
