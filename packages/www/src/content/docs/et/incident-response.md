---
title: "Intsidentidele reageerimine: uurimine, deklareerimine ja tõendite säilitamine"
description: "Ava uurimine hoidlal või masinal, kontrolli tõendeid, deklareeri intsident selle külmutamiseks ning 24-tunni ja 72-tunni kellade käivitamiseks ning ekspordi see käsuga rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: et
sourceHash: "6d60d39c552007d6"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

# Intsidentidele reageerimine

See töövoog katab intsidendi kliendi enda hoidlates. See loeb lehel [Kriminalistika](/et/docs/forensics) kirjeldatud kirjeid. Rediacci majutatud kontodel on need kirjed kavas ega ole veel saadaval. Intsidendid Rediacci enda süsteemides järgivad lehte [Turvaintsidentidele reageerimine](/et/docs/security-incident-response).

## Ligipääs

Uurimine vajab tasulist paketti ja omaniku või administraatori rolli. Uurimise avamine küsib hiljutist uuesti autentimist. Uurimine jääb seejärel avatuks 60 minutiks. Iga vaade auditeeritakse. Rediacci tugi näeb andmeid ainult loa all, mille klient annab, mis kestab kõige rohkem 7 päeva ja mille saab igal ajal tühistada.

CLI lugemised vajavad ulatust `forensics:read` ning deklareerimine ja sulgemine `incident:manage`. Omanikud ja administraatorid saavad mõlemad pärast kõrgendatud brauseri kinnitust portaalis.

## Ajajoone lugemine

**Uuri** küsib portaalis esmalt rakendust või serverit ning ajavahemikku. Loendis on märgitud need, mis pole kirjeid saatnud. Rakenduse lehel ja serveri lehel on nupp **Uuri**, mis viib otse nende ajajoonele.

Leht Investigate liidab ühe hoidla või masina auditisündmuste, käivituste, võrguvoogude, failiavamiste ja anomaaliate ajajooneks kuni 31 päeva aknaga. Lõik ilma tõenditeta ilmub lünga reana, mis nimetab masina ja põhjuse. Samad andmed on saadaval CLI-st:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` ja `--until` võtavad ISO 8601 hetke või ajavahemiku praegusest tagasi, näiteks `90m`, `24h` või `7d`. Vaikeaken on viimased 24 tundi.

## Tõendite kontrollimine

**Kontrolli tõendeid** arvutab akna räsiahelad brauseris uuesti ja loetleb iga lünga ja muudatuse. Tõendid üle 2 GiB on brauseri jaoks liiga suured, seega kontrolli neid kataloogist:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Käsk väljub koodiga `1`, kui see leiab lünga või muudatuse. `--machine-key` annab 64-märgise masinavõtme väljastpoolt kataloogi ja seda saab korrata.

## Intsidendi deklareerimine

Deklareerimine külmutab tõendid: intsident salvestatakse oma akna, deklareerija ja teadlikuks saamise ajaga, aken hoitakse eemaldamise vastu, hoidlast tehakse hargnemine hetktõmmisena sildiga `incident-<id>` ja jäädvustus lülitub režiimile `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Kolm kella algavad teadlikuks saamisest, mille võib seada deklareerimisest varasemaks, kuid mitte kunagi hilisemaks:

| Kell | Tähtaeg |
|---|---|
| Varajane hoiatus | 24 tundi pärast teadlikuks saamist |
| Teavitus | 72 tundi pärast teadlikuks saamist |
| Lõpparuanne | Üks kalendrikuu pärast teavitust |

`rdc incident status [id]` näitab iga kella kui ootel, tähtaeg 6 tunni sees, hilinenud või tehtud.

Ebaõnnestunud masinasamm säilitab kirje, väljub koodiga `1` ja nimetab käsu, mis kordab ainult ebaõnnestunud samme:

```bash
rdc incident declare mail --resume <id>
```

`--resume` säilitab algse akna ja teadlikuks saamise, seega välistab see lipud `--since`, `--until` ja `--aware-at`.

## Tõendite eksportimine

```bash
rdc incident export <id> --out ./incident-evidence
```

Eksport sisaldab intsidendi kirjet, ajajoont ja toortõendifaile. Ahelaid kontrollitakse teel, tulemus failis `verification.json`. Käsk väljub koodiga `1`, kui tõendid näitavad lünka või muudatust. Lipuga `--stage` kirjutab see selle asemel allkirjastatud aruande ([Intsidendiaruanded](/et/docs/incident-reports)).

## Intsidendi sulgemine

```bash
rdc incident close <id>
```

Tõendite hoidmine lõpeb 30 päeva pärast sulgemist.

## Seotud

- [Kriminalistika](/et/docs/forensics)
- [Intsidendiaruanded](/et/docs/incident-reports)
- [Turvaintsidentidele reageerimine](/et/docs/security-incident-response)
