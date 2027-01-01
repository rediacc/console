---
title: "Plānotās rezerves kopijas"
description: "Definējiet nosauktas rezerves kopēšanas stratēģijas, piesaistiet tās ierīcēm, izvietojiet kā grafikus ierīcē un palaidiet, pārbaudiet vai atceliet rezerves kopēšanu."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: lv
sourceHash: "936f111711ac67ed"
---

# Plānotās rezerves kopijas

Stratēģija ir nosaukts grafiks ar rezerves kopēšanas režīmu, neobligātu joslas platuma ierobežojumu, repozitoriju filtriem un glabāšanas politiku. Stratēģijas piesaista ierīcēm, un izvietošana pārvērš piesaistītās stratēģijas par ierīces taimeriem.

Parasti katram sākotnējam repozitorijam izmanto ikstundas karsto stratēģiju un papildus iknedēļas auksto tiem repozitorijiem, kuriem vajadzīgi [lietotnes līmenī saskaņoti momentuzņēmumi](/lv/docs/backup-restore-cold). Kopīgās šūnas tiek glabātas vienu reizi.

## Stratēģijas definēšana

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Opcija | Ko dara |
|--------|--------|
| `--destination <name>` | Galamērķa apzīmējums. Lai izvēlētos krātuvi, pievienojiet `--target <storeId>`, skatiet [Rezerves kopiju galamērķi](/lv/docs/backup-destinations) |
| `--cron <expression>` | Grafiks, piemēram, `"0 2 * * *"` |
| `--mode <hot\|cold>` | Rezerves kopēšanas režīms |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Augšupielādes, diska lasīšanas un CPU ierobežojumi. `none` notīra pēdējos divus |
| `--include <repos>`, `--exclude <repos>` | Ar komatiem atdalīti filtri. Iestatot vienu, otrs tiek notīrīts, un `none` notīra filtru |
| `--include-forks`, `--no-include-forks` | Izveido rezerves kopijas arī katra stratēģijā ietvertā repozitorija atzarojumiem. Pēc noklusējuma izslēgts |
| `--retention <spec>` | Piemēram, `last=7,daily=7,weekly=4,monthly=6`. `none` to noņem. Uz kurām lietotnēm politika attiecas, skatiet [Politikas noteikšana](/lv/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Skatiet [Kritiskā līmeņa rezerves kopijas](/lv/docs/backup-restore-critical) |
| `--enable`, `--disable` | Ieslēdz vai izslēdz stratēģiju |

Nezināmus nosaukumus noraida, saglabājot stratēģiju.

Sarakstu un detaļas rāda `rdc backup strategy list` un `rdc backup strategy show <name>`. Noņemiet ar `rdc backup strategy remove <name>`, pievienojiet `--unbind`, lai to atsaistītu no visām ierīcēm, vai `--destination <name>`, lai noņemtu tikai vienu galamērķi.

## Sākotnējie repozitoriji un atzarojumi

Stratēģija veido rezerves kopijas sākotnējiem repozitorijiem. Atzarojums ir darbam paredzēta kopija, tāpēc tā rezerves kopija nav obligāta. Bez `--include` stratēģija aptver visu datu krātuvē, izņemot konfigurācijā reģistrētos atzarojumus. Repozitorijs, ko konfigurācija nepazīst, paliek aptverts.

| Kam vajag rezerves kopiju | Lietojiet |
|------------|-----|
| Vienam sākotnējam repozitorijam | `--include orders` |
| Vienam atzarojumam | `--include orders:test` |
| Sākotnējam repozitorijam un tā atzarojumiem | `--include 'orders:*'` |
| Visiem atzarojumiem | `--include-forks` |

`--include` ierobežo stratēģiju ar tajā uzskaitītajiem nosaukumiem. Lai stratēģijai, kas aptver visu, pievienotu vienu atzarojumu, piešķiriet atzarojumam mērķi ar `--repo-rpo orders:test=24h` vai izmantojiet otru stratēģiju. `--exclude orders` izlaiž sākotnējo repozitoriju, bet `--exclude 'orders:*'` arī tā atzarojumus.

Atzarojuma izveide, dzēšana vai paaugstināšana ar rdc datorā atjaunina izvietoto grafiku. Grafiks paliek nemainīts pēc komandas, kas izpildīta caur mitināto pakalpojumu, kamēr notiek rezerves kopēšana, un tad, ja taimeros nav norādīts neviens kontu serveris. rdc tad to pasaka, un `rdc backup schedule -m server-1` grafiku atjaunina. Pēc paaugstināšanas sākotnējais repozitorijs saglabā savas rezerves kopijas, tagad ar paaugstinātā atzarojuma datiem.

Kad konfigurācijā sākotnējo repozitoriju izdzēš vai atzarojumu pārdēvē, atzarojums var kļūt par sākotnējo repozitoriju, kuru taimeri joprojām izlaiž. `rdc backup status` nosauc šādu lietotni un beidzas ar izejas kodu 1.

Grafiks, kas izvietots ar rdc 4.0.1, veido rezerves kopijas arī atzarojumiem. Pēc atjaunināšanas vienu reizi palaidiet `rdc backup schedule -m server-1` no konfigurācijas, kas to izvietoja. Izpilde vispirms izdrukā sākotnējos repozitorijus, kas paliek, un atzarojumus, kas tiek izlaisti, bet `--dry-run` izdrukā to pašu, neko nemainot. Atzarojumi, kuriem līdz tam tika veidotas rezerves kopijas, tiek nosaukti brīdinājumā kopā ar to ID, jo citā konfigurācijā kāds no tiem var būt sākotnējais repozitorijs. Jau saglabātie momentuzņēmumi netiek dzēsti.

Pirms `--include-forks` lietošanas atjauniniet rdc katrā datorā, kas koplieto konfigurāciju: rdc 4.0.1, saglabājot konfigurāciju, šo iestatījumu atmet.

## Piesaiste un izvietošana

Stratēģija, kas nav piesaistīta nevienai ierīcei, netiek izvietota. Piesaiste maina tikai lokālo konfigurāciju, tāpēc ierīce līdz izvietošanai netiek aiztikta.

1. Piesaistiet: `rdc backup strategy bind hourly-hot --machine server-1`. Atsauc ar `unbind`.
2. Priekšskatiet: `rdc backup schedule -m server-1 --dry-run`. Katra stratēģija tiek parādīta kā `created`, `updated`, `unchanged` vai `removed`.
3. Izvietojiet: `rdc backup schedule -m server-1`. Atkārtojiet pēc katras stratēģijas vai piesaistes izmaiņas. Kad pēdējā stratēģija ir atslēgta vai atsaistīta, izvietošana noņem taimerus no ierīces. Līdz tam tie turpina darboties. Vispirms tā pajautā, jo tas aptur visas šīs ierīces plānotās rezerves kopijas, un citas konfigurācijas taimeri var izskatīties tāpat. Skripts to apstiprina ar `--adopt-origin`.

Izvietošana skar tikai grafikus, kuru saturs ir mainījies, tāpēc atkārtota izpilde neko nedara. Ja stratēģijai, kas tūlīt mainīsies, notiek rezerves kopēšana, izvietošana apstājas ar ieteikumu to atcelt vai pievienot `--force`, kas piemēro izmaiņu nākamajā taimera reizē, nepārtraucot izpildi. `--reset-failed` pēc veiksmīgas izvietošanas notīra ierīces ierakstu par agrākām neizdevušām izpildēm, un pēc noklusējuma tas ir izslēgts, lai agrākās kļūmes paliktu redzamas brīdinājumu sistēmai.

Izvietošana salīdzina jaunos taimerus ar tiem, kas ir ierīcē. Tā nosauc katru sākotnējo repozitoriju, kura rezerves kopijas tiktu veidotas retāk, norādot garāko pārtraukumu vai rezerves kopiju skaitu nedēļā pirms un pēc. Vairākas rezerves kopijas vienas stundas laikā skaitās kā viena. Cilvēkam par to paziņo, un izvietošana turpinās, bet MI aģentam to atsaka. Laiks, kas iestatīts pašā ierīcē ar `systemctl edit`, paliek spēkā un netiek salīdzināts.


## Palaišana, pārbaude un atcelšana

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` sāk rezerves kopēšanu tūlīt, pat ja taimeri nav izvietoti. `status` rāda taimerus, nesenos rezultātus un vienu rindu katram galamērķim, kā arī nosauc katru repozitoriju, kura paša rezerves kopēšana ir apstājusies. Atzarojums, ko neaptver neviens grafiks, tiek uzrādīts kā neobligāts un netiek uzskatīts par konstatējumu. Ja stratēģijas nosaukumu izlaiž, darbība attiecas uz visām.

## Neiekļaujiet lielus repozitorijus biežās stratēģijās

Liels, pilnībā atjaunojams repozitorijs vai tāds, kura rezerves kopēšana aizņemtu vairāk laika nekā intervāls, jāiekļauj iknedēļas stratēģijā ar `--include`, jo, kamēr izpilde ieilgst, visas taimera reizes tiek izlaistas ([Aukstie momentuzņēmumi](/lv/docs/backup-restore-cold)). Bieži pietiek izveidot rezerves kopiju tikai neapstrādātajiem avotiem.

## Vieta datu krātuvē un pārtraukumi

Katra izpilde strādā ar datu krātuves acumirkļa momentuzņēmumu, tāpēc dati ir saskaņoti, kamēr repozitoriji turpina rakstīt. Līdz izpildes beigām šis momentuzņēmums patur kopīgos blokus, tāpēc dzēšana un [atbrīvošana ar trim](/lv/docs/repositories-storage#reclaim-space-with-trim) atbrīvo mazāk vietas. [Krātuves darbspējas pārskats](/lv/docs/monitoring#storage-health) rāda, cik daudz ir paturēts. Apturēšana vai pārstartēšana pārtrauc pārsūtīšanu, un nākamā izpilde turpina no jau saglabātajām šūnām.

## Saistītās lapas

- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Rezerves kopiju galamērķi](/lv/docs/backup-destinations)
- [Rezerves kopiju glabāšana un krātuve](/lv/docs/backup-restore-retention)
