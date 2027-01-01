---
title: "Serverreference"
description: "Hvor repositoryernes filer ligger, hvilke baggrundstjenester der holder repositories kørende, og daglige opgaver på en Rediacc-server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: da
sourceHash: "8a22892414c7dfef"
---

# Serverreference

Denne side handler om, hvad en Rediacc-server tilbyder, når en opgave kræver mere end de daglige `rdc`-kommandoer: hvor repositoryernes filer ligger, hvad der holder repositories kørende, og hvordan du udfører almindelige opgaver. Det meste arbejde udføres fra en arbejdsstation med `rdc`. Det samlede design er beskrevet i [Arkitektur](/da/docs/architecture) og de to dele af Rediacc i [CLI'en og serveragenten](/da/docs/cli-and-server-agent).

## Mappestruktur

Datastoren indeholder alle repositories på maskinen, som standard på `/mnt/rediacc`. Et repositorys filer kan kun læses, mens det er monteret, og en shell, der åbnes med `rdc term connect my-app`, starter inde i det. Hver tjeneste har sin egen mappe:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker-images, volumener og containerdata gemmes også inde i repositoryet, så de krypteres sammen med det og følger med det i sikkerhedskopier og forks.

## Systemd-tjenester

Rediacc-agenten kører som baggrundstjenester på maskinen og kræver ingen opmærksomhed i normal drift. De:

- Kører én isoleret Docker-daemon pr. monteret repository.
- Holder reverse proxyens ruter synkroniseret med de kørende containere.
- Monterer autostart-repositories ved opstart og genstarter med få minutters mellemrum ethvert autostart-repository, der er gået ned.

`rdc machine status server-1` viser dem, og `rdc machine health server-1` melder en tjeneste, der ikke kører. Efter en opgradering flytter `rdc machine restart-services server-1` dem over på den nye version. Se [Autostart](/da/docs/services-autostart).

## Almindelige opgaver

### Kør en kommando i en container

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Genskab tjenester efter en ændring af konfigurationen

Kør `rdc repo up` igen fra arbejdsstationen:

```bash
rdc repo up my-app
```

Ændrede containere genskabes. Inde i en shell i repositoryet gør `renet compose -- up -d`, kørt fra den mappe, der indeholder `docker-compose.yml`, det samme for én tjeneste.

### Find ud af, hvilken daemon der kører en container

```bash
rdc machine status server-1
```

Rapporten viser hvert repository med dets containere. `rdc repo status my-app` indsnævrer den til ét repository.

### Opret og start et repository

1. Opret det. Repositories krypteres som standard:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Tilføj `docker-compose.yml` og en `Rediaccfile` til repositoryet.
3. Start det:

   ```bash
   rdc repo up my-app
   ```

## Tips

- Kør compose fra den mappe, der indeholder `docker-compose.yml`.
- Ændr aldrig en tjenestes adresseplads i `.rediacc.json` efter udrulningen.
- Kør `rdc machine prune server-1 --dry-run` af og til for at finde efterladte ressourcer.
- Tag et snapshot som sikkerhedskopi før risikable ændringer (`rdc backup snapshot`).
- Mister du et repositorys adgangskode, mister du dets data.

## Relateret

- [Serverreference: kommandoer](/da/docs/server-reference-commands)
- [Serverreference: lagerplads](/da/docs/server-reference-storage)
- [Netværk](/da/docs/networking)
- [Hub](/da/docs/hub)
