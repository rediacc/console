---
title: "Repository resource limits"
description: "Cap a repository's memory, CPU, disk I/O and process count, and give it a RAM volume."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: en
proofs:
  - id: fork-workers
    ref: packages/cli/src/commands/repo-policy.ts#addWorkersParam
    hash: 22a0ae3cca5f
  - id: older-forks
    ref: packages/cli/src/commands/lost-fork-marks.ts#UNRULED
    hash: 0a51f34d0112
  - id: fork-or-app
    ref: packages/cli/src/commands/backup-restore-lineage.ts#isRestoredCopy
    hash: 8b3a485a5c9e
---

# Repository resource limits

A repository has no memory, CPU or I/O limit by default, so one busy repository can take resources from the host and from every other repository on it. A limit caps the repository as a whole: its containers, its Rediaccfile `up()` and `down()`, and its RAM volume.

## Set limits

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flag | Meaning |
|---|---|
| `--memory-max` | Memory cap (`10G`). At the cap, one of the repository's containers is OOM-killed and nothing outside the repository is |
| `--memory-high` | Throttle point below the cap, above which memory is reclaimed harder |
| `--cpu-max` | CPU cap in cores (`4`, `2.5`) or a percentage (`250%`) |
| `--io-max` | Disk cap: any subset of `rbps=`, `wbps=` (bytes per second), `riops=`, `wiops=` (operations per second) |
| `--pids-max` | Process cap |
| `--ram-volume` | Size of the RAM volume (see below) |
| `--clear-limits` | Remove every limit and the RAM volume |
| `--force` | Allow a memory cap below the repository's current use |

- The value `max` removes a single limit, for example `--memory-max max` or `--io-max wbps=max`.
- A change applies to the running repository without a restart.
- When the cap is reached, only the container holding the largest process is killed. The other containers and all other repositories keep running.
- `rdc machine status` shows memory use against the cap, OOM kills and the RAM volume, and names every repository without a memory cap.

## Who can change limits

The repository's containers, Rediaccfile and terminal sessions can neither read nor change its limits. An AI agent that changes the limits of a grand repository needs `REDIACC_ALLOW_GRAND_REPO`, as for a path grant. A fork needs nothing.

A fork inherits its parent's limits and RAM volume, so a fork of a capped repository never runs uncapped.

## RAM volume

`--ram-volume 8G` gives the repository a RAM disk at `.ram` inside its mount. Containers bind a path inside it like any repository path, for example `./.ram/data:/var/lib/data`.

Its pages count against the memory cap, so the cap must stay at least 1 GB above the volume size. `--memory-max 10G --ram-volume 8G` is accepted, and `--memory-max 8G --ram-volume 8G` is refused.

| Event | What is lost |
|---|---|
| `repo down --unmount`, planned reboot | Whatever `down()` does not save |
| Crash, power loss, unplanned reboot | Everything since the last `down()` |
| Backup or fork | The volume is not part of the image. A fork's `up()` restores from the parent's last save |

While the volume is mounted, `up()` and `down()` receive `REDIACC_RAM_DIR`. The pattern: in `up()`, restore saved data into `$REDIACC_RAM_DIR` only when `$REDIACC_RAM_DIR/.restored` is missing, then create that marker. In `down()`, stop the services, then copy the data out to a saved directory in the repository.

## Fork egress

`--egress <policy>` sets what a fork may reach on the network: `none`, `registry`, `open`, or a comma-separated host list. The images of a fork are downloaded by its own Docker daemon, from known container registries, under every policy but `none`. `--egress-shells bound|exempt` chooses whether terminal and VS Code shells follow that policy.

A fork that nobody gave a policy has `registry`: the fork itself reaches nothing outside, and only its Docker daemon downloads images. To let the fork call out, name the addresses it needs: `rdc repo policy set orders:test --egress api.example.com`. A program in the fork that asks a registry by itself needs that registry's host there too. A fork can still look up names through the name servers of its machine, and it can read the machine's metrics with a token. `--egress none` ends the look-up of names as well.

A fork holds the real data and passwords of the app, so who may open its network matters:

| What | A person at a terminal | An AI agent, a script |
|---|---|---|
| Single names and single addresses for the containers | Yes | Yes, up to 16, unless a person has set `none` |
| The whole internet (`open`) or a range such as `10.0.0.0/8` | Yes | No |
| The internet for its own terminal (`--egress-shells exempt`) | Yes | Yes |
| Let mailers, schedules and workers run (`--workers run`) | Yes | No |
| Close the network, hold the workers back | Yes | Yes |

An agent can also name the address of a real mail service. `rdc repo policy get orders:test` and `rdc machine status <machine>` show who named which address, and when.

A name must be the name of one host: `com`, `github.io` or `127.1` are refused for an agent. A name an agent gave opens at most 32 public addresses, and is looked up again every few minutes. The policy works by address. A name behind a shared front end, such as a CDN, also opens the other sites there.

A fork does not reach the rest of its own machine either: not another repository, not the router, not a mail server of the host. An app that calls its own public name, for example a login page at `auth-test.example.com`, needs that name in the policy. If the name leads to this machine and an agent gave it, only ports 80 and 443 open. A machine behind a router of its own (NAT) does not know its public address, so there every port of that address opens. The fork can then use whatever any app on this machine offers to the public on the web, the real app included.

The policy covers the containers. The terminal of the fork has a setting of its own: `--egress-shells bound`, which is the default, keeps it under the same policy. Leave it there when an AI agent works in the fork.

A container in a fork uses `--network host` or `none`. Other Docker networks are refused while its network is limited.

## Fork workers

<!-- proof: fork-workers -->

A fork holds back the services that send mail, run schedules or work through a queue. `renet compose up` leaves them out, and Docker refuses every other start of one. If an `up()` needs one of them, for example with `renet compose exec worker`, it fails and names the service. A command of its own still runs in the image of a worker, such as a migration: `renet compose run worker bin/migrate`. A service is recognized in two ways:

- It has the `rediacc.park` label.
- Its name contains one of these as a whole word: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. A plural or a number behind the word counts too, as in `mail-worker-2` or `webhooks`. So does `mail` followed by another word, as in `mail-sender`. Part of a word does not count: `micronaut` keeps running.

A service that is not recognized is not held back, even when it sends mail by itself. Give it the label `rediacc.park` to name it. The other way round, a service that only has the name of a worker, such as a message broker called `queue`, needs the label `rediacc.park: none` to start.

`rdc repo policy set orders:test --workers run` lets them run in that one fork from its next start, and `--workers held` holds them back again. Its network stays as its policy says, so a mailer that runs under `registry` still reaches no mail server. Only a person at a terminal can order `run`. The command refuses an AI agent, a script and `--yes`.

On a Kubernetes cluster, the next start resumes the CronJobs and workers that Rediacc had stopped. A CronJob that was suspended by somebody else stays suspended, and the command names it. The network policy of a fork does not cover a cluster: `--egress` has no effect on its pods.

| What happens to the fork | Its network policy and its workers |
|---|---|
| Forked again, or pushed to another machine | The new copy starts with `registry` and `held` |
| Moved with `rdc repo migrate` | Both go with it. When no person orders the move, the workers stay held and an open network does not come along. If a person has set one of them on each of the two machines, the narrower setting counts |
| Promoted | The app is an original and runs its workers. Its old data becomes a fork with `registry` and `held` |

## Forks made with an older version

<!-- proof: older-forks -->

A fork made with an older version has no policy yet, and somebody may work with it every day. When a machine is updated, each fork is looked at once:

| The fork at that moment | What happens |
|---|---|
| It runs | It stays as it is: open, with its workers |
| A crash or a reboot stopped it, and it has autostart | The same |
| It is down | It gets `registry` and `held` at its next start, which says that it was open before |
| It is down, and its own license or its record on the machine says that it is an app | Nothing, unless its image shows that it was copied from the app. `rdc` names it, and asks at its next start at a terminal |

A machine that restarts looks at nothing. A fork that starts by itself runs as it did until `rdc` works with that machine again.

Until a person rules on such a fork, `rdc machine status` and `rdc repo list` name it. Rule on it once:

- `rdc repo policy set orders:test --egress open --workers run` keeps it open.
- `rdc repo policy set orders:test --egress registry --workers held` seals it.

## Fork or restored app

<!-- proof: fork-or-app -->

A repository made with `rdc repo fork` is known to be a fork. A backup looks the same whether it becomes a copy or the app itself. A copy starts limited, like a fork, and the backup of a fork always becomes one. For the backup of an app, `rdc backup restore` first looks whether the app is still on its machine:

| The app is | At a terminal | In a script |
|---|---|---|
| Still on its machine | Asked. Enter means a copy | A copy, so that nothing sends its mail twice |
| Gone from it | Asked. Enter means the app itself | The app itself |
| On a machine that does not answer | Asked. Enter means the app itself | The app itself, with a warning |

`--lineage fork` or `--lineage original` says it beforehand. When the machine does not answer, the web console asks for that choice, and an AI agent is refused. An AI agent can only say `fork`. The app itself starts with an open network and with all its workers.

A repository that was restored or uploaded earlier into a tag of an existing app, such as `orders:old`, can be either. Until somebody says what it is, it keeps its network and its workers, and each start prints a warning. Say it once:

- `rdc repo policy set orders:old --lineage original` for a real app.
- `rdc repo policy set orders:old --lineage fork` for a copy.

Only a person at a terminal can say it. The command refuses an AI agent, a script and `--yes`, and changes nothing then. Calling it a copy also lets AI agents change or delete it like any other fork, so the command asks before it does that.

Before that, a person can also limit its network with `--egress`. What was set for a fork stays in force when a machine loses its record of it: a fork that held its workers back goes on holding them back.

`rdc machine status <machine>` shows the policy of each fork, whether its workers run, and who said so and when. It names every repository that is still waiting for an answer. These rules hold for what is ordered through `rdc`. Whoever is root on the machine is not bound by them, so root access belongs only to people who may decide this.

## Related

- [Repositories](/en/docs/repositories)
- [Storage and sizing](/en/docs/repositories-storage)
- [Services](/en/docs/services)
