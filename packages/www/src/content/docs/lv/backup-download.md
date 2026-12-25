---
title: "Rezerves kopijas lejupielāde"
description: "Kopējiet repozitorija šifrēto attēlu uz lokālu direktoriju vai ārēju disku, saglabājiet atsevišķu failu katram momentuzņēmumam vai atveidojiet to no rezerves kopiju krātuves bez ierīces."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: lv
sourceHash: "081d4435f059ca03"
---

# Rezerves kopijas lejupielāde

`rdc backup download` saglabā repozitorija šifrētā attēla kopiju lokālajā direktorijā vai ārējā diskā. Kopijā ir tie paši šifrētie dati, kas atrodas ierīcē, un diska atslēga, kas to atver, paliek konfigurācijā, tāpēc to droši saglabāsiet, reģistrējoties [konfigurāciju krātuvē](/lv/docs/config-storage). Bez diska atslēgas attēlu nevar atvērt.

## Lejupielāde no ierīces

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Piemontējiet disku. `--to` jābūt esošam direktorijam, kurā var rakstīt; tas nekad netiek izveidots.
2. Palaidiet komandu. Katrā palaišanas reizē tiek izveidots repozitorija pagaidu momentuzņēmums, atšķirības tiek nosūtītas ar rsync un sha256 tiek salīdzināts ar ierīces momentuzņēmumu.
3. Attēlu atradīsiet kā `<machine>/<name>.<tag>.<time>.img`, un blakus tam ir fails `.state.json`.

Katra palaišana ieraksta savu failu, tāpēc agrākās kopijas saglabājas. Lai ietaupītu datu pārraidi un vietu, pievienojiet `--update`: tad jaunākā no agrākajām kopijām ar rsync deltu tiek pārveidota par jauno momentuzņēmumu, un mērķī vajag vietu vienai kopijai, nevis divām. Agrākā kopija pēc tam vairs nepastāv, un izvadē ir nosaukti abi momentuzņēmumi. `--update <file>` izvēlas citu kopiju. Vispirms tiek pārbaudīta brīvā vieta.

Noderīgi karodziņi: `--all -m <machine>` kopē visus ierīces pamatrepozitorijus (`--include-forks` pievieno atzarojumus), `--bwlimit <rate>` ierobežo joslas platumu (`100Mbps`, `12.5M`), `--checkpoint` vispirms iesaldē repozitoriju, `--retries <n>` nosaka atkārtojumu skaitu pēc tīkla kļūmes (noklusējums 3), `--skip-verify` izlaiž sha256 salīdzināšanu, un `--skip-space-check` brīdina, nevis atsakās, ja brīvās vietas var nepietikt.

### Pārtraukta palaišana

Stāvokļa failā ir `status`, kas paliek `incomplete` (nelietojams), līdz palaišana ir pārbaudīta. Pēc pārtraukuma palaidiet to pašu komandu vēlreiz. Tiek nosūtītas tikai atšķirības, un komanda beidzas ar kodu 0, kad statuss ir `complete`.

### Prasības un diski

Pārraidei lokālajā datorā vajag rsync 3.1.3 vai jaunāku versiju; rezerves iespējas ar SFTP nav. Operētājsistēmā macOS izpildiet `brew install rsync`, jo iebūvētais openrsync to nevar veikt. Operētājsistēmā Windows instalējiet MSYS2 ar rsync vai lietojiet darbvirsmas lietotni. FAT32 nevar uzglabāt failu, kas lielāks par 4 GiB, un komanda darbu atsaka. exFAT bez retināto failu (sparse) atbalsta saglabā visu šķietamo lielumu.

## Lejupielāde no rezerves kopiju krātuves

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` atveido attēlu no gabalu krātuves, neiesaistot nevienu ierīci. Tas pieņem tieši vienu repozitorija nosaukumu un nevienu no iepriekš minētajiem lejupielādes no ierīces karodziņiem, jo ielāde no krātuves pārbauda katru gabalu un turpinās pati.

- **Pilnvara.** `REDIACC_TOKEN` vajag tvērumus `backup:read` un `backup:restore`. CLI pieteikšanās nekad nesatur `backup:restore`, tāpēc organizācijas īpašniekam vai administratoram pilnvara jāizveido portāla lapā **API pilnvaras** un jāpiesaista komandai.
- **Momentuzņēmums.** Tiek ielādēts norādītā repozitorija jaunākais momentuzņēmums. Atzarojumam ir savi momentuzņēmumi, tāpēc norādiet to kā `name:tag`. `--at <time|snapshot>` izvēlas citu, un `--from <storeId>` lasa vienu nosauktu [krātuvi](/lv/docs/backup-destinations).
- **Skripts.** Ja repozitorija rezerves kopijas nāk no divām ierīcēm un `rdc` nevar noteikt, kura ierīce ir domāta, skripts tiek noraidīts. Vienreiz norādiet ierīci kā `mail@<machine>`, un tā pati komanda darbosies katru nakti. Ierīcei, kuras konfigurācijā nav, atteikuma ziņojumā ir kods, kas jālieto tās nosaukuma vietā.
- **Turpināšana.** Pārtrauktā ielādē daļējā kopija saglabājas, un tā pati komanda turpina.

Attēls tiek ierakstīts failā `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` ir momentuzņēmuma UTC laiks un īsais id, tāpēc katram momentuzņēmumam ir savs fails un viena lejupielāde nekad nemaina citu. Ārpus Linux attēls paliek šifrēts un to nevar atvērt lokālajā datorā, tāpēc nosūtiet to uz Linux ierīci ar `rdc backup upload`.

Lai ietaupītu datu pārraidi un vietu, `--update <file>` pārveido vecāku attēlu tajā pašā direktorijā par ielādēto momentuzņēmumu. Vecais attēls pēc tam vairs nepastāv, un izvadē ir nosaukti abi momentuzņēmumi.

## Kopijas augšupielāde atpakaļ

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` nosūta lejupielādēto attēlu uz ierīci un reģistrē to kā jaunu repozitoriju. Pēc pārtraukuma pārraide turpinās, un pirms attēla novietošanas ierīce pārbauda sha256 un apstiprina, ka tas ir derīgs šifrēts repozitorijs. Diska atslēgu sniedz attēlam blakus esošais stāvokļa fails; ja šis fails ir pazudis, ar `--from-repo <name>` nosauciet repozitoriju, kura diska atslēga jālieto. Citi karodziņi: `--as <name>` nosauc repozitoriju, `--datastore <name>` izvēlas datu krātuvi, `--up` to palaiž, `--bwlimit` un `--retries` darbojas tāpat kā lejupielādē, un `--skip-verify` izlaiž sha256 salīdzināšanu.

Augšupielādētais attēls ir paša klienta dati, kas atgriežas. Tā pirmā licence nekad negaida ierīču skaita dēļ, pat ja repozitorijs tiek palaists pēc vairākām dienām vai no cita datora ar to pašu konfigurāciju. Ja konts nepazīst repozitoriju, no kura attēls kopēts, licence tiek uzskatīta par jaunu darbu, un `rdc` to pasaka pirms pārraides. Vecāks `rdc`, kas maina konfigurāciju pirms šīs pirmās licences, pazaudē izcelsmi, un tad licence tiek uzskatīta par jaunu darbu: vispirms atjauniniet visus `rdc`, kas lieto šo konfigurāciju.

## Novecojuši pārraides momentuzņēmumi

Piespiedu kārtā pārtraukta pārraide var atstāt savu momentuzņēmumu. `rdc machine prune <machine>` to noņem (`--dry-run` vispirms parāda sarakstu).

## Saistītās lapas

- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Kopēšana starp ierīcēm](/lv/docs/backup-restore-machine-copy)
- [Tīrīšana](/lv/docs/pruning)
