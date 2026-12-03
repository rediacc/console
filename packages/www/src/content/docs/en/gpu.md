---
title: "GPUs"
description: "Give a repository access to a GPU through a CDI device grant: list the machine's GPUs, grant and revoke devices, reserve a card exclusively, and run on WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: en
---

# GPUs

A repository reaches a GPU only through a **device grant**. The machine publishes its GPUs as named devices, and an operator grants a repository the names it may use. A repository with no grant gets no GPU, and a [fork](/en/docs/repositories) starts with no grant even when its parent has one.

Device names follow the Container Device Interface (CDI) used by Docker 25 and later, in the form `<vendor>/<class>=<device>`, for example `nvidia.com/gpu=all`.

## How a grant works

Each repository runs its own Docker daemon, which refuses every way of attaching hardware to a container, so flags to `docker run` cannot reach a GPU. A grant is the one door.

- A grant names exactly one device: `nvidia.com/gpu=all` admits that name and not `nvidia.com/gpu=0`.
- It takes effect on the next Docker request, with no daemon restart.
- A misspelled name is refused when the grant is written.
- Forks and copies need their own grant.

## Set up the machine

`rdc machine setup <machine>` detects the machine's GPUs. When an NVIDIA GPU is present, setup also installs the NVIDIA Container Toolkit and publishes its devices, and it refreshes them on every setup so they follow driver changes.

Device names:

- NVIDIA: `nvidia.com/gpu=all` and one name per card.
- Any render node, with no vendor software on the host: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` per card, or `all`. AMD compute needs the ROCm libraries inside the container image.

## List, grant and revoke

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` shows each GPU with its name, driver version, memory and platform (native or WSL), every device name that can be granted, and the repositories holding each one. Add `-o json` for the full inventory. Both `grant` and `revoke` can be repeated with different `--device` values.

After a grant, `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` works in that repository. Without the grant it is refused and the message names the missing grant. A revoked device stays with containers that already hold it until they restart.

## Exclusive grants

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

An exclusive grant reserves a device for one repository: it is refused when another repository holds the name, and later grants of that name are refused while it stands. It is a reservation, not a scheduler, so containers within the granted repository still share the card.

## Host tools in a Rediaccfile

A host tool such as `nvidia-smi` called from `up()` or `down()` uses the same grant. Without it, the tool fails with the device missing and the journal names the grant command. A tool that needs more than the device needs a path grant, see [Privileges](/en/docs/services-privileges).

## Spellings that stay refused

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, raw `/dev/dri` or `/dev/kfd` devices, binds under `/dev` and device cgroup rules are all refused, granted or not. Use the CDI name instead (`--device nvidia.com/gpu=all`, or `devices:` in compose, or `rediacc.io/dri=renderD128`). `group_add` with `video` or `render` is accepted but grants nothing.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

On WSL2, the Windows driver provides the GPU. The machine reports its platform as `wsl`, and setup publishes the NVIDIA devices in WSL form. A driver update on Windows is picked up the next time `rdc machine setup` runs. Grant, list and revoke work as on a native machine.

## Related

- [Privileges and capabilities](/en/docs/services-privileges)
- [Services](/en/docs/services)
- [Repositories](/en/docs/repositories)
