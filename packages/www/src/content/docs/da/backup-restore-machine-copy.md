---
title: "Kopier mellem maskiner"
description: "Send et repository til en anden maskine, hent det tilbage, se hvad et push efterlod, og migrer et repository mellem maskiner."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: da
sourceHash: "6b4e354e9c6350ca"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kopier mellem maskiner

`rdc repo push` og `rdc repo pull` kopierer et krypteret repository mellem to maskiner, der allerede findes i konfigurationen, over SSH. Selve kopieringen involverer ingen kontoserver og intet cloudlager. Begge kommandoer kræver en gyldig repository-licens, og en Free-licens er nok ([Hvad hver handling kræver](/da/docs/subscription-licensing-operations)). Til historik på bestemte tidspunkter skal du bruge [snapshots](/da/docs/backup-restore-snapshots) i stedet.

Hver kommando virker på ét repository, angivet ved ref (`name`, `name:tag` eller `name@machine`). Der findes ingen variant, der tager alle repositories på én gang.

## En fork på en anden maskine

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Dette opretter en midlertidig fork, sender den til `server-1`, fjerner den midlertidige fork fra den første maskine og starter kopien på den anden. Konfigurationen registrerer den som `my-app-server-1:staging`. Uden `--up` bliver kopien ikke startet.

- Originalen kører videre og bliver ikke ændret.
- Alle appens data følger med, også gemte adgangskoder. Det gør ressourcegrænserne ikke.
- Efter en afbrydelse kører du den samme kommando igen. Den fortsætter, hvor den slap.

Hvis `server-1` ikke har noget domæne, har kopien ingen offentlig adresse. Sådan giver du den en:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

Imaget kopieres med samme GUID, så det er en sikkerhedskopi eller en migrering, ikke en fork. Vil du have en uafhængig kopi, så [lav en fork på den anden maskine](#a-fork-on-another-machine). Det første push overfører hele imaget. Senere pushes sender kun ændrede blokke mod et bevaret basisimage, uden flag. Kopien lander som et backupartefakt, ikke som et kørende repository. Gør den til et repository med:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Valgmulighed | Virkning |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destination. Navnet på et lager afvises |
| `--provision <provider>` | Opret målet via en cloududbyder, hvis det mangler |
| `--checkpoint` | Accepteres ikke i denne version. Appen starter fra sin disk |
| `--force` | Overskriv en eksisterende sikkerhedskopi |
| `--bwlimit <limit>` | Loft for overførslen, for eksempel `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Vælg basisimaget eller strategien for blokdelta udtrykkeligt |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Afmontér repositoryet, hvis det er monteret. Pull nægter at erstatte et repository, der er i brug, også et mappebaseret.
2. Kør pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` og `--strategy` svarer til push.
3. Angiv `--up` for at montere og udrulle i samme kommando, eller kør `rdc repo up` bagefter.

## Når kopien på destinationen kan være nyere

Et push eller et pull erstatter kun kopien på destinationen, når den kopi er en tidligere tilstand af det, der sendes. Det gælder enhver almindelig opdatering, og der bliver ikke spurgt om noget.

| Kopien på destinationen | Hvad der sker |
|-----------------------------|--------------|
| Er det, en tidligere overførsel herfra efterlod der | Erstattes |
| Er blevet brugt der siden, eller noget andet er lagt i dens sted | Overførslen afvises, før noget sendes, også med `--force` |
| Intet beviser, hvilken der er ældst | Lægges til side, og overførslen fortsætter |

Resultatet af overførslen nævner en kopi, der er lagt til side, med størrelse og seneste skrivning. Den bliver liggende, indtil et menneske sletter den. `rdc machine health` rapporterer den, og den rapporterer også afviste overførsler, med exitkode 1, indtil nogen tager stilling. På den maskine, der har kopien, viser denne kommando hver enkelt med de kommandoer, der henter den tilbage eller sletter den:

```bash
sudo renet repository put-aside --list
```

Den første overførsel efter en opdatering kan lægge en kopi til side én gang, fordi ingen tidligere overførsel har efterladt en registrering. Der gemmes én kopi for hvert repository. Når der er tvivl om endnu en, afvises overførslen.

At starte en standbykopi tæller som at bruge den, og det næste push til den afvises. Vil du prøve en standbykopi, så fork kopien der, og start forken.

En skrivning tæller efter sit tidspunkt. rdc ser ikke en skrivning, der giver en fil i et mappebaseret repository præcis det gamle tidsstempel tilbage, sådan som `rsync --inplace -t` eller en VeraCrypt-container kan gøre.

Et pull kontrollerer ikke den ledige plads først. Det kræver op til repositoryets størrelse på den maskine, der henter. Bliver disken fuld, mislykkes pull, det hentede fjernes, og kopien der forbliver, som den var.

Den rdc, der starter overførslen, afgør dette, så alle computere og alle job, der kører push, skal have en aktuel rdc.

## Se, hvad et push efterlod

```bash
rdc repo list --machine server-1
```

Kopien vises under sit eget navn. En anden række med en rå GUID er den bevarede base, der gør det næste push inkrementelt. `rdc backup list --machine <machine>` læser kun mapperne `hot/` og `cold/` fra planlagte kørsler, så den viser ikke en pushet kopi.

## Migrer

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migreringen overfører i to faser: en hovedkopiering, mens repositoryet kører, og et kort stop til deltaet. Den flytter repositoryet: bagefter kører intet på den gamle maskine. Dets disk bliver gemt dér i mindst 7 dage, eller med `--keep-source`, indtil et menneske sletter den. Se [den gamle disk](/da/docs/repositories-migrate#the-old-disk). Push lader kilden være urørt.

| Valgmulighed | Virkning |
|--------|--------|
| `--provision <provider>` | Opret målet via en udbyder som `hetzner` eller `linode` |
| `--checkpoint` | Accepteres ikke i denne version. Appen starter fra sin disk |
| `--skip-dns` | Spring opdatering af DNS-poster over |
| `--bwlimit`, `--delta-base`, `--strategy` | Som for push |

## Relateret

- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Download af sikkerhedskopier](/da/docs/backup-download)
- [Repositories](/da/docs/repositories)
