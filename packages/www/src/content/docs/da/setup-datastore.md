---
title: "Datastores"
description: "Vælg størrelse, udvid og vælg en backend til den lagerpulje, der indeholder krypterede repositories."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: da
sourceHash: "8b5c69a747065ee2"
---

# Datastores

En datastore er lagerpuljen på en maskine, som indeholder dens krypterede repositories. `rdc machine setup` opretter som standard en lokal datastore på serverens egen disk. Den backend passer til næsten alle udrulninger med én maskine og kræver ikke andet end serveren.

## Vælg datastorens størrelse

`--datastore-size` på `rdc machine setup` tager en procentdel af den ledige diskplads (`95%`, standarden) eller en absolut størrelse som `50G` eller `1T`. Repositories får deres størrelse for sig ved `repo create` og kan vokse, mens de kører, så det er unødvendigt at overdimensionere.

Kontrollér ledig plads på en maskine:

```bash
rdc machine status server-1 --system
```

## Udvid en datastore

Skift størrelsen under drift ved at angive den datastore, som `rdc datastore list` viser:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Repository-volumener inde i datastoren udvides for sig med `rdc repo expand` (kørende) eller `rdc repo resize` (stoppet).

## Brug Ceph til delt lagerplads

Til delt eller udskalerbar lagerplads kan du i stedet oprette datastoren på en ekstern Ceph-klynge. Datastoren ligger på et Ceph-blokimage (RBD), kan flyttes mellem maskiner, og forks på den er lige så hurtige som på en lokal datastore.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Mulighed | Beskrivelse |
|--------|-------------|
| `--backend <type>` | `local` (på maskinens egen disk, bliver på maskinen) eller `rbd` (Ceph, kan flyttes mellem maskiner) |
| `--pool <name>` | Ceph-pulje, `rbd` som standard |
| `--image <name>` | Navnet på RBD-imaget, som standard datastorens navn |
| `--cluster <name>` | Binder datastoren til en Kubernetes-klynge. Den indeholder så kun Kubernetes-repositories |

Konfigurationen gemmer kun navnene på puljen og imaget. Ceph-nøgleringe bliver på maskinerne.

## Opret et repository på en navngivet datastore

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Flyt eller nedlæg en datastore

| Opgave | Kommando |
|------|---------|
| Vis tilstand | `rdc datastore status <datastore>` |
| Tilknyt til en anden maskine | `rdc datastore attach <datastore> --to <machine>` |
| Afkobl fra dens maskine | `rdc datastore detach <datastore>` |
| Fork en datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Slet | `rdc datastore delete <datastore>` |

## Relateret

- [Opsætning af maskiner](/da/docs/setup) om opstarten med tre kommandoer
- [Arkitektur](/da/docs/architecture) om, hvordan de to backends adskiller sig
- [Kubernetes](/da/docs/kubernetes) om klynger og persistente volumener
- [Repositories](/da/docs/repositories) om at oprette repositories og ændre deres størrelse
