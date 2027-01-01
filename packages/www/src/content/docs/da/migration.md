---
title: "Migreringsvejledning"
description: "Flyt et eksisterende projekt med filer, Docker-tjenester og databaser ind i et krypteret Rediacc-repository."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: da
sourceHash: "4501bb7c04b05623"
---

# Migreringsvejledning

Et eksisterende projekt, uanset om det ligger på en traditionel server eller en udviklingsmaskine, flyttes ind i et krypteret repository i seks trin: opret repositoryet, upload filerne, ret ejerskabet, tilføj en Rediaccfile, tilpas compose-filen, og start tjenesterne. Forudsætningerne er en installeret [rdc-CLI](/da/docs/installation) og en maskine, der har været gennem [Opsætning af maskiner](/da/docs/setup).

Et repository indeholder appen og dens data. Kildeserverens operativsystem flyttes ikke.

## Kontrollér appen først

`rdc repo import-check` undersøger en app dér, hvor den kører i dag, og forbereder flytningen. Den læser kun: den ændrer intet på kilden, installerer intet dér og kører ingen af de trin, den udskriver.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Kilden er en Linux-maskine, der accepterer konfigurationens SSH-nøgle. Den har ikke brug for `rdc machine setup`. Uden `-m` undersøger kommandoen den computer, den kører på, og `--path <dir>` undersøger et kildetræ.

Rapporten starter med en linje for hver app og dens vurdering:

| Vurdering | Betydning |
|---------|---------|
| ready | Et repository accepterer compose-filen, som den er |
| needs changes | Et repository accepterer den efter de anførte ændringer |
| needs a container first | Appen kører uden for en container, eller dens kildekode har ingen Dockerfile |
| cannot be moved as it is | Et repository afviser en indstilling, appen bruger, eller appen kører kun på Windows |
| unknown | Noget kunne ikke læses, og rapporten siger hvad |

En app, der er klar eller kræver ændringer, får også en størrelse til repositoryet, et udkast til en Rediaccfile og kommandoerne til flytningen i rækkefølge. Rapporten nævner hemmeligheder ved navn og viser aldrig deres værdier. Den slutter med det, der ikke blev kontrolleret. Med `-o json` læser en AI-agent den samme rapport.

En database må ikke kopieres fil for fil, mens den skriver. Trinene stopper appen under kopieringen og starter den igen bagefter.

En Windows-maskine kan ikke undersøges. Kommandoen siger det og udskriver i stedet en tjekliste. Med `--path` læser den .NET-projekterne i et kildetræ og fortæller, hvilke af dem der kan køre på Linux.

## 1. Opret et repository

Vælg en størrelse, der passer til projektet plus Docker-images og containerdata.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Et stoppet repository kan forstørres med `rdc repo resize`, og et kørende med `rdc repo expand`.

## 2. Upload filerne

Montér repositoryet uden at starte tjenester, se overførslen på forhånd, og upload derefter.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Senere synkroniseringer, der skal svare nøjagtigt til den lokale mappe, får `--mirror` med, som sletter filer på fjernmaskinen, der ikke findes lokalt. Kør den først med `--dry-run`. Flere muligheder er beskrevet i [Værktøjer](/da/docs/tools).

## 3. Ret filejerskabet

Uploadede filer beholder den lokale brugers ejerskab. Filer i et repository har én fælles ejer, så VS Code, terminaler og værktøjer alle har den samme adgang. Denne kommando sætter det:

```bash
rdc repo admin ownership my-project
```

Når der findes Docker-containere, finder kommandoen deres skrivbare datamapper og springer dem over, fordi tjenester som MariaDB eller Nextcloud ejer deres filer under deres egne brugere.

- Kør den efter uploaden.
- Kør den igen efter første `repo up`, hvis datamapper skal holdes udenfor. Før containerne har kørt, holdes intet udenfor, og containerne genskaber deres data ved første start.
- `--uid <uid>` vælger en anden ejer til ældre filer. Behold standarden for nye repositories.

## 4. Tilføj en Rediaccfile

`Rediaccfile` i projektets rod definerer, hvordan tjenesterne startes og stoppes.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Brug `renet compose --`, kommandoen i Rediacc-agenten på maskinen, aldrig `docker compose` eller `sudo docker`. Wrapperen tilføjer host-netværket, en adresse pr. tjeneste og den tjenesteopdagelse, som repositories er afhængige af, og en almindelig `docker compose` afvises ved valideringen. `sudo` fjerner desuden `DOCKER_HOST`, så containerne sendes til systemets daemon. Detaljer om livscyklussen står i [Tjenester](/da/docs/services).

## 5. Tilpas compose-filen

Fjern `ports:`-mappinger og `network_mode`, og forbind tjenester ved deres navn. Detaljerne og et eksempel før og efter står i [Migrering af compose-filer](/da/docs/migration-compose).

## 6. Start tjenesterne

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` monterer repositoryet, starter dets Docker-daemon og kører `up()` fra Rediaccfiles. Vil du have tjenesterne startet automatisk efter en genstart af serveren, så kør `rdc repo admin autostart enable my-project`, som gemmer en nøgle på serveren, så alle med root-adgang kan montere repositoryet. Se [Autostart ved opstart](/da/docs/services-autostart).

## Databaser og afhængigheder

For projekter med en database, for eksempel WordPress med MariaDB eller et API med Redis, skal du uploade filerne, køre `repo up`, så containerne opretter deres datamapper, og derefter køre rettelsen af ejerskabet. En database, der allerede indeholder data, stoppes på kilden, før dens filer kopieres, eller flyttes med dens eget dumpværktøj. Udelad `node_modules` ved upload, og installer afhængighederne i `up()`.

## Fejlfinding

| Symptom | Løsning |
|---------|-----|
| Adgang nægtet efter upload | Kør `rdc repo admin ownership my-project` |
| En container holdt op med at virke efter rettelsen af ejerskabet | Stop med `rdc repo down`, slet den containers datamappe, og kør `rdc repo up`. Containeren genskaber den |
| En container starter ikke | Læs `rdc repo logs my-project -c <container>`, og bekræft, at tjenesten blev startet gennem `renet compose` |

## Relateret

- [Migrering af compose-filer](/da/docs/migration-compose)
- [Tjenester](/da/docs/services)
- [Reglerne for Rediacc](/da/docs/rules-of-rediacc)
- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
