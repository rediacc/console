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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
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

En ekstra lokal datastore, altså en, som `rdc datastore list` viser, skifter størrelse offline. Stop dens repositories, afkobl den, skift størrelsen, og tilknyt den igen:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Bliver en ændring af størrelsen afbrudt, så kør den samme kommando igen. Den gør det færdigt, der manglede.

En datastore på Ceph kan kun vokse, og den vokser, mens den er tilknyttet. Kør dette på den maskine, der har den:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Den datastore, som `rdc machine setup` opretter, står ikke på den liste. Udvid den, mens den er i brug, på selve maskinen:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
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
| Overtag fra en maskine, der er væk | `rdc datastore attach <datastore> --to <machine> --force` |
| Afkobl fra dens maskine | `rdc datastore detach <datastore>` |
| Fork en datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Slet | `rdc datastore delete <datastore>` |

En datastore på Ceph tilhører én maskine ad gangen. `--force` lukker den gamle maskine ude, og når den vender tilbage, lader den datastoren være. Det kræver en aktuel version på alle maskiner, der bruger datastoren: opdatér hver enkelt med `rdc machine setup <machine>`, og genstart den én gang. En ældre version ved ikke, hvem datastoren tilhører, og kan montere den en gang til, hvilket ødelægger dataene. Den bruger også én Ceph-forbindelse til alle sine datastores, så lukkes den ude af én, stopper de andre også.

Når ingen maskine er noteret som ejer, kan en ældre version have brugt datastoren sidst, og `--force` alene afvises. Tilføj kun `--old-machine-is-gone`, når den maskine forbliver slukket eller aldrig starter sin gamle version igen. En fork kan ikke overtages fra en maskine, der er væk: lav en ny fork af dens overordnede datastore.

Ceph-nøglen på hver maskine skal have rettighederne (caps) `mon 'profile rbd'` og `osd 'profile rbd pool=<pool>'`. Med en snævrere nøgle forbliver en datastore afkoblet efter en genstart, og `--force` afvises.

## Relateret

- [Opsætning af maskiner](/da/docs/setup) om opstarten med tre kommandoer
- [Arkitektur](/da/docs/architecture) om, hvordan de to backends adskiller sig
- [Kubernetes](/da/docs/kubernetes) om klynger og persistente volumener
- [Repositories](/da/docs/repositories) om at oprette repositories og ændre deres størrelse
