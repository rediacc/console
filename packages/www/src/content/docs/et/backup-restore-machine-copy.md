---
title: "Masinatevahelised koopiad"
description: "Push hoidla teise masinasse, pull see tagasi, vaata, mida push jättis, ja migreeri hoidla masinate vahel."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: et
sourceHash: "5dd0a8dd9f858783"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# Masinatevahelised koopiad

`rdc repo push` ja `rdc repo pull` kopeerivad krüptitud hoidla kahe seadistuses juba oleva masina vahel SSH kaudu. Kopeerimine ise ei kasuta kontoserverit ega pilvesalvestust. Mõlemad käsud vajavad kehtivat hoidla litsentsi ja Tasuta litsentsist piisab ([Mida iga toiming vajab](/et/docs/subscription-licensing-operations)). Ajalise ajaloo jaoks kasuta selle asemel [hetktõmmiseid](/et/docs/backup-restore-snapshots).

Iga käsk töötab ühe hoidlaga, mida adresseeritakse viitega (`name`, `name:tag` või `name@machine`). Kõigi hoidlate vormi pole.

## Push

```bash
rdc repo push my-app --to server-1
```

Tõmmis kopeeritakse sama GUID-iga, seega on see varukoopia või migratsioon, mitte hargnemine. Sõltumatu koopia jaoks käivita esmalt `rdc repo fork` ja tee push hargnemisest. Esimene push kannab kogu tõmmist. Hilisemad pushid saadavad ainult muutunud plokid säilitatud aluse suhtes, ilma lippudeta. Koopia maandub varukoopia artefaktina, mitte töötava hoidlana. Muuda see selliseks käsuga:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Valik | Mõju |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Sihtkoht. Salvestuse nimest keeldutakse |
| `--provision <provider>` | Loo sihtmärk pilveteenuse pakkuja kaudu, kui see puudub |
| `--checkpoint` | Selles versioonis seda vastu ei võeta. Rakendus käivitub oma kettalt |
| `--force` | Kirjuta olemasolev varukoopia üle |
| `--bwlimit <limit>` | Ülekande ülempiir, näiteks `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Vali alustõmmis või plokkdelta strateegia selgesõnaliselt |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Eemalda hoidla haakimine, kui see on haagitud. Pull keeldub haagitud hoidla ülekirjutamisest, välja arvatud kataloogipõhised.
2. Käivita pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` ja `--strategy` vastavad pushile.
3. Anna `--up`, et haakida ja juurutada samas käsus, või käivita pärast `rdc repo up`.

## Vaata, mida push jättis

```bash
rdc repo list --machine server-1
```

Koopia ilmub oma nime all. Teine rida toore GUID-iga on säilitatud alus, mis teeb järgmise pushi inkrementaalseks. `rdc backup list --machine <machine>` loeb ainult ajastatud käivituste kaustu `hot/` ja `cold/`, seega ei näita see pushitud koopiat.

## Migreerimine

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migratsioon kannab üle kahes faasis: hulgikopeerimine, kuni hoidla töötab, ja lühike peatus deltale. See liigutab hoidla, seega allika tõmmised kustutatakse pärast. Nende säilitamiseks anna `--keep-source`. Push jätab allika puutumata.

| Valik | Mõju |
|--------|--------|
| `--provision <provider>` | Loo sihtmärk pakkuja kaudu, näiteks `hetzner` või `linode` |
| `--checkpoint` | Selles versioonis seda vastu ei võeta. Rakendus käivitub oma kettalt |
| `--skip-dns` | Jäta DNS-kirjete uuendamine vahele |
| `--bwlimit`, `--delta-base`, `--strategy` | Nagu pushil |

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Varukoopia allalaadimine](/et/docs/backup-download)
- [Repositooriumid](/et/docs/repositories)
