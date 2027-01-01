---
title: "Rezerves kopēšana un atjaunošana"
description: "Veidojiet šifrētu repozitoriju momentuzņēmumus gabalu (chunk) krātuvē, kur augšupielādē tikai mainītās šūnas un katru momentuzņēmumu var atjaunot tieši, vai glabājiet kopiju citā ierīcē."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: lv
sourceHash: "0d2da61a5cca09fd"
---

# Rezerves kopēšana un atjaunošana

Rediacc izveido šifrētu repozitoriju rezerves kopijas un atjauno tās tajā pašā vai citā ierīcē. Ierīci atstāj tikai šifrēti dati, un atjaunošanai vajadzīga repozitorija diska atslēga no konfigurācijas.

Ir divi neatkarīgi ceļi. Repozitorijam, kura rezerves kopijas veido vienā ceļā, otrā ceļā kopiju nav.

| Ceļš | Komanda | Lietojums |
|------|---------|-----|
| Momentuzņēmumi gabalu krātuvē | `rdc backup snapshot` | Vēsture, kurā var atgriezties. Galvenais ceļš |
| Kopija citā ierīcē | `rdc repo push`, `rdc repo pull` | Pašreizējais stāvoklis aparatūrā, kas ir jūsu tiešā kontrolē. Bez mākoņa konta |

## Momentuzņēmuma izveide

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Pirmajā izpildē tiek augšupielādētas visas ierakstītās šūnas. Vēlākās izpildēs tiek augšupielādētas tikai šūnas, kuru krātuvē vēl nav, un katru momentuzņēmumu atjauno tieši, bez inkrementu ķēdes. Momentuzņēmumiem vajadzīgs ierīcei sasniedzams kontu serveris un licencēts repozitorijs; bez tiem komanda tiek noraidīta, arī ar `--dry-run`. Skatiet [Momentuzņēmumi](/lv/docs/backup-restore-snapshots).

## Atjaunošana

`rdc backup restore` pārvērš rezerves kopiju par strādājošu repozitoriju. Tā ir viena un tā pati komanda gan gabalu krātuvei, gan kopijai, ko ierīcē atstājusi nosūtīšana (push).

**Pirmais atkopšanas noteikums:** nekad nestrādājiet ar klienta vienīgo kopiju. Vispirms izveidojiet kopiju un atjaunojiet jaunā vietā.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Parādiet pilnos momentuzņēmumu ID ar `rdc backup manifests my-app -o json`; tabulā redzama saīsināta forma. Sarakstā ir arī šī repozitorija atzarojumu un to ierīču momentuzņēmumi, kurās tas bija agrāk, katrs ar savu repozitoriju un ierīci.
2. Izvēlieties brīdi ar `--at`, kas pieņem momentuzņēmuma ID vai RFC 3339 laiku. Laikam atbilst jaunākais šī repozitorija momentuzņēmums no šīs ierīces, kas izveidots tajā brīdī vai pirms tā, un laiks, pirms kura nav momentuzņēmuma, tiek noraidīts. Pirms kaut ko lasīt, atjaunošana pasaka, no kura repozitorija, ierīces un laika ir momentuzņēmums. Ja momentuzņēmums ir no cita repozitorija, piemēram, atzarojuma, tā vispirms pajautā, bet bez termināļa apstājas.
3. Nosauciet rezultātu ar `--as`. Atjaunošana ar jaunu nosaukumu neko nepārraksta, un jau esošs nosaukums tiek noraidīts.
4. Pievienojiet `--up`, lai pēc pārsūtīšanas izvietotu repozitoriju.

Pirms attēla novietošanas atjaunošana izmēģina to atvērt ar diska atslēgu no konfigurācijas. Ja tas neizdodas, nekas netiek novietots, un lejupielāde paliek sagatavota atkārtotam mēģinājumam. `--allow-unopenable` novieto attēlu, kas izveidots pirms diska atslēgas maiņas.

Rediacc glabātie noslēpumi līdz ar atjaunošanu neatgriežas: neizmantojiet `--up`, iestatiet tos no jauna ar `rdc repo secret set <repo> --key <KEY> --value - --current ""` un pēc tam palaidiet repozitoriju ar `rdc repo up <repo>`. Skatiet [Repozitorija noslēpumi](/lv/docs/repositories-secrets).

| Karodziņš | Ko dara |
|------|--------|
| `--from <storeId>` | Lasa tikai norādīto krātuvi un citu tās vietā neizmanto. Skatiet [Rezerves kopiju galamērķi](/lv/docs/backup-destinations) |
| `--any-stream` | Kopā ar `--at` uzskaita arī atzarojumu un citu ierīču rezerves kopijas un pajautā, kuru lietot. Bez termināļa komanda parāda sarakstu un apstājas, bet kopā ar momentuzņēmuma ID karodziņš apstiprina, ka ir domāts cits repozitorijs |
| `--path <file-or-dir>` | Atjauno tikai šo ceļu, kopā ar `--at` |
| `--to <dir>` | Kopā ar `--path` norāda, kur to novietot |
| `--no-seed` | Ielādē katru gabalu no krātuves, un tas pierāda, ka krātuve ir nolasāma |
| `--salvage` | Turpina arī tad, ja daži gabali ir zuduši, kopā ar `--as`. Skatiet [Pārbaude un labošana](/lv/docs/backup-restore-verify) |

[Konfigurāciju krātuve](/lv/docs/config-storage) ļauj atgūt diska atslēgu jaunā ierīcē.

Rezerves kopiju var atvērt tikai ar tās repozitorija diska atslēgu, un kontā tā nekad nav lasāmā veidā. Diska atslēga ir tās darbstacijas konfigurācijā, no kuras repozitorijs tika izveidots.

- **Ar konfigurāciju krātuvi.** Izpildiet `rdc auth login`, pēc tam `rdc vault enable`, pievienojiet jauno ierīci un atjaunojiet. Krātuvi var atvērt ar atbloķēšanas atslēgu vai atkopšanas kodu.
- **Bez tās.** Nokopējiet vecās darbstacijas konfigurācijas failu vai šī faila rezerves kopiju konfigurāciju direktorijā un norādiet šo failu ar `--config <name>`. Ja nav palicis neviens šī faila eksemplārs, repozitoriju rezerves kopijas neviens nevar atvērt. `rdc vault enable` to novērš, ja vien tā izpildīta pirms faila zaudēšanas.

## Glabāšana

Serveris dzēš vecos momentuzņēmumus saskaņā ar katras repozitorija līnijas glabāšanas politiku. Deklarējiet to ar `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Noteikumi, priekšskatījumi un atliktā dzēšana aprakstīti lapā [Rezerves kopiju glabāšana un krātuve](/lv/docs/backup-restore-retention).

## Mitinātā rezerves kopiju krātuve

Portāla lapa „Krātuve” adresē `/account/backup-storage` rāda, cik no plāna limita aizņem mitinātās rezerves kopijas, un repozitorijus, kas to izmanto. Ierīcei ar Free licenci nav mitinātu rezerves kopiju. Ja limits pārsniegts, esošās rezerves kopijas tiek saglabātas un jaunas augšupielādes tiek bloķētas, līdz izmantotais apjoms samazinās vai jūs pārejat uz augstāku plānu.

## Šajā sadaļā

- [Momentuzņēmumi](/lv/docs/backup-restore-snapshots): kā tie darbojas, izmaksas un ierobežojumi.
- [Aukstie momentuzņēmumi](/lv/docs/backup-restore-cold): izpildes, kas ir konsekventas lietotnes līmenī.
- [Kopēšana starp ierīcēm](/lv/docs/backup-restore-machine-copy): nosūtīšana, ielāde un pārcelšana.
- [Rezerves kopiju glabāšana un krātuve](/lv/docs/backup-restore-retention): politika, atliktā dzēšana, izmantotais apjoms.
- [Pārbaude un labošana](/lv/docs/backup-restore-verify): pārbaudes pakāpes, diska atslēgas pārbaude, datu glābšana.
- [Kritiskā līmeņa rezerves kopijas](/lv/docs/backup-restore-critical): mērķi, āķi, šūnas lielums.
- [Plānotās rezerves kopijas](/lv/docs/backup-restore-schedules): stratēģijas un taimeri.

## Saistītās lapas

- [Rezerves kopiju galamērķi](/lv/docs/backup-destinations)
- [Rezerves kopijas lejupielāde](/lv/docs/backup-download)
- [Tīrīšana](/lv/docs/pruning)
