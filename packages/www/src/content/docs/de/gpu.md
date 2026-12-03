---
title: "GPUs"
description: "Einem Repository über eine CDI-Geräte-Freigabe Zugriff auf eine GPU geben: die GPUs der Maschine auflisten, Geräte freigeben und entziehen, eine Karte exklusiv reservieren und unter WSL ausführen."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: de
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# GPUs

Ein Repository erreicht eine GPU nur über eine **Geräte-Freigabe**. Die Maschine veröffentlicht ihre GPUs als benannte Geräte, und ein Operator gibt einem Repository die Namen frei, die es nutzen darf. Ein Repository ohne Freigabe erhält keine GPU, und ein [Fork](/de/docs/repositories) startet ohne Freigabe, selbst wenn sein Original eine hat.

Gerätenamen folgen dem Container Device Interface (CDI), das Docker 25 und neuer nutzt, in der Form `<vendor>/<class>=<device>`, zum Beispiel `nvidia.com/gpu=all`.

## Wie eine Freigabe funktioniert

Jedes Repository betreibt einen eigenen Docker-Daemon, der jede Möglichkeit ablehnt, Hardware an einen Container anzubinden, sodass Flags für `docker run` eine GPU nicht erreichen können. Eine Freigabe ist die einzige Tür.

- Eine Freigabe nennt genau ein Gerät: `nvidia.com/gpu=all` lässt diesen Namen zu und nicht `nvidia.com/gpu=0`.
- Sie wirkt bei der nächsten Docker-Anfrage, ohne Neustart des Daemons.
- Ein falsch geschriebener Name wird abgelehnt, wenn die Freigabe geschrieben wird.
- Forks und Kopien brauchen eine eigene Freigabe.

## Die Maschine einrichten

`rdc machine setup <machine>` erkennt die GPUs der Maschine. Ist eine NVIDIA-GPU vorhanden, installiert das Setup außerdem das NVIDIA Container Toolkit und veröffentlicht dessen Geräte. Es aktualisiert sie bei jedem Setup, damit sie Treiberänderungen folgen.

Gerätenamen:

- NVIDIA: `nvidia.com/gpu=all` und ein Name pro Karte.
- Jeder Render-Node, ohne Herstellersoftware auf dem Host: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` pro Karte oder `all`. AMD-Compute braucht die ROCm-Bibliotheken im Container-Image.

## Auflisten, freigeben und entziehen

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` zeigt jede GPU mit Name, Treiberversion, Speicher und Plattform (nativ oder WSL), jeden Gerätenamen, der freigegeben werden kann, und die Repositories, die ihn halten. Mit `-o json` erhalten Sie das vollständige Inventar. `grant` und `revoke` lassen sich mit verschiedenen `--device`-Werten wiederholen.

Nach einer Freigabe funktioniert `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` in diesem Repository. Ohne die Freigabe wird es abgelehnt, und die Meldung nennt die fehlende Freigabe. Ein entzogenes Gerät bleibt bei Containern, die es bereits halten, bis sie neu starten.

## Exklusive Freigaben

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Eine exklusive Freigabe reserviert ein Gerät für ein Repository: Sie wird abgelehnt, wenn ein anderes Repository den Namen hält, und spätere Freigaben dieses Namens werden abgelehnt, solange sie besteht. Sie ist eine Reservierung, kein Scheduler, daher teilen sich Container innerhalb des freigegebenen Repositorys weiterhin die Karte.

## Host-Tools in einem Rediaccfile

Ein Host-Tool wie `nvidia-smi`, das aus `up()` oder `down()` aufgerufen wird, nutzt dieselbe Freigabe. Ohne sie scheitert das Tool mit fehlendem Gerät, und das Journal nennt den Freigabebefehl. Ein Tool, das mehr als das Gerät braucht, braucht eine Pfad-Freigabe, siehe [Privilegien](/de/docs/services-privileges).

## Schreibweisen, die abgelehnt bleiben

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, rohe Geräte `/dev/dri` oder `/dev/kfd`, Binds unter `/dev` und Device-Cgroup-Regeln werden alle abgelehnt, ob freigegeben oder nicht. Nutzen Sie stattdessen den CDI-Namen (`--device nvidia.com/gpu=all`, oder `devices:` in Compose, oder `rediacc.io/dri=renderD128`). `group_add` mit `video` oder `render` wird akzeptiert, gewährt aber nichts.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

Unter WSL2 stellt der Windows-Treiber die GPU bereit. Die Maschine meldet ihre Plattform als `wsl`, und das Setup veröffentlicht die NVIDIA-Geräte in der WSL-Form. Ein Treiber-Update unter Windows wird beim nächsten Lauf von `rdc machine setup` übernommen. Freigeben, Auflisten und Entziehen funktionieren wie auf einer nativen Maschine.

## Verwandte Themen

- [Privilegien und Capabilities](/de/docs/services-privileges)
- [Dienste](/de/docs/services)
- [Repositories](/de/docs/repositories)
