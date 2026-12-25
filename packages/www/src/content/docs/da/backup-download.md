---
title: "Download af sikkerhedskopier"
description: "Kopiér et repositorys krypterede image til en lokal mappe eller et eksternt drev, gem én fil pr. snapshot, eller genopbyg det fra backuplageret uden en maskine."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: da
sourceHash: "081d4435f059ca03"
---

# Download af sikkerhedskopier

`rdc backup download` gemmer en kopi af et repositorys krypterede image i en lokal mappe eller på et eksternt drev. Kopien er den samme krypterede tekst, som ligger på maskinen, og disknøglen, der åbner den, bliver i konfigurationen. Tilmeld dig derfor [konfigurationslageret](/da/docs/config-storage), så den er i sikkerhed. Uden disknøglen kan imaget ikke åbnes.

## Download fra en maskine

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Montér drevet. `--to` skal være en eksisterende mappe, der kan skrives til, og den oprettes aldrig.
2. Kør kommandoen. Hver kørsel tager et midlertidigt snapshot af repositoryet, sender forskellene med rsync og sammenligner en sha256 med maskinens snapshot.
3. Find imaget som `<machine>/<name>.<tag>.<time>.img` med en `.state.json`-fil ved siden af.

Hver kørsel skriver sin egen fil, så tidligere kopier bliver liggende. Vil du spare overførsel og plads, så tilføj `--update`: kørslen laver så den nyeste tidligere kopi om til det nye snapshot med rsync-delta, og målet skal have plads til én kopi, ikke to. Den ældre kopi findes ikke længere bagefter, og outputtet nævner begge snapshots. `--update <file>` vælger en anden kopi. Den ledige plads kontrolleres først.

Nyttige flag: `--all -m <machine>` kopierer alle grand-repositories på maskinen (`--include-forks` tilføjer forks), `--bwlimit <rate>` begrænser båndbredden (`100Mbps`, `12.5M`), `--checkpoint` fryser repositoryet først, `--retries <n>` angiver antallet af nye forsøg efter en netværksfejl (standard 3), `--skip-verify` springer sha256-sammenligningen over, og `--skip-space-check` advarer i stedet for at afvise, når der måske mangler ledig plads.

### Afbrudte kørsler

Tilstandsfilen registrerer `status`, som forbliver `incomplete` (kan ikke bruges), indtil en kørsel er verificeret. Efter en afbrydelse kører du den samme kommando igen. Kun forskellene sendes, og kommandoen afslutter med 0, når status er `complete`.

### Krav og drev

Overførslen kræver rsync 3.1.3 eller nyere lokalt og har ingen SFTP-fallback. På macOS skal du køre `brew install rsync`, fordi den medfølgende openrsync ikke kan bruges. På Windows skal du installere MSYS2 med rsync eller bruge desktopappen. FAT32 kan ikke rumme en fil over 4 GiB, og kørslen afvises. exFAT uden understøttelse af sparse-filer gemmer hele den tilsyneladende størrelse.

## Download fra backuplageret

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` genopbygger imaget fra chunklageret, uden at nogen maskine er involveret. Flaget tager præcis ét repository-navn og ingen af flagene til maskindownload ovenfor, fordi hentningen fra lageret verificerer hver chunk og selv genoptager.

- **Token.** `REDIACC_TOKEN` skal have rettighederne `backup:read` og `backup:restore`. Et CLI-login har aldrig `backup:restore`, så opret tokenet på portalens side til API-tokens, på et team, som ejer eller administrator af organisationen.
- **Snapshot.** Det nyeste for det nævnte repository hentes. En fork har sine egne snapshots, så angiv den som `name:tag`. `--at <time|snapshot>` vælger et andet, og `--from <storeId>` læser ét navngivet [lager](/da/docs/backup-destinations).
- **Script.** Når der kommer sikkerhedskopier af repositoryet fra to maskiner, og `rdc` ikke kan afgøre, hvilken der menes, afvises et script. Angiv maskinen én gang, som `mail@<machine>`, så virker den samme kommando hver nat. For en maskine, der ikke findes i konfigurationen, viser meddelelsen om afvisningen en kode, som du bruger i stedet for navnet.
- **Genoptagelse.** En afbrudt hentning beholder den delvise kopi, og den samme kommando fortsætter.

Imaget skrives til `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` er snapshottets UTC-tid og korte id, så hvert snapshot har sin egen fil, og én download aldrig ændrer en anden. Uden for Linux forbliver det krypteret og kan ikke åbnes lokalt, så send det til en Linux-maskine med `rdc backup upload`.

Vil du spare overførsel og plads, så laver `--update <file>` et ældre image i samme mappe om til det hentede snapshot. Det ældre image findes ikke længere bagefter, og outputtet nævner begge snapshots.

## Upload en kopi tilbage

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` sender et downloadet image til en maskine og registrerer det som et nyt repository. Overførslen genoptages efter en afbrydelse, og maskinen kontrollerer sha256 og bekræfter, at imaget er et gyldigt krypteret repository, før den placerer det. Tilstandsfilen ved siden af imaget leverer disknøglen, eller `--from-repo <name>` angiver det repository, der gør det, når filen er gået tabt. Andre flag: `--as <name>` navngiver repositoryet, `--datastore <name>` vælger datastoren, `--up` starter det, `--bwlimit` og `--retries` svarer til download, og `--skip-verify` springer sha256-sammenligningen over.

Et uploadet image er kundens egne data, der kommer tilbage. Dets første licens venter aldrig på antallet af maskiner, heller ikke når repositoryet starter flere dage senere eller fra en anden computer med samme konfiguration. Hvis kontoen ikke kender det repository, imaget blev kopieret fra, tæller licensen som nyt arbejde, og `rdc` siger det før overførslen. Hvis en ældre `rdc` ændrer konfigurationen før den første licens, går oplysningen om oprindelsen tabt, og licensen tæller så som nyt arbejde: Opdater først alle `rdc`, der bruger konfigurationen.

## Efterladte overførselssnapshots

En overførsel, der afbrydes brat, kan efterlade sit snapshot. `rdc machine prune <machine>` fjerner det (`--dry-run` viser først en liste).

## Relateret

- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Kopier mellem maskiner](/da/docs/backup-restore-machine-copy)
- [Oprydning](/da/docs/pruning)
