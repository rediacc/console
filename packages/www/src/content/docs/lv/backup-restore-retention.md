---
title: "Rezerves kopiju glabāšana un krātuve"
description: "Nosakiet, cik ilgu momentuzņēmumu vēsturi glabāt, atlieciet destruktīvus pieprasījumus un skatiet aktīvo un gaidošo krātuvi."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: lv
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Rezerves kopiju glabāšana un krātuve

Glabāšanas noteikumus gabalu krātuvē nodrošina serveris, tāpēc tīrīšana klienta pusē nav vajadzīga. Politika attiecas uz repozitorija cilmes līniju: repozitorijam un tā atzarojumiem ir kopīga vēsture, un nosaukumam iestatīta politika attiecas uz visu saimi. Katra rezerves kopiju plūsma (viens repozitorijs vienā ierīcē) ir aizsargāta arī atsevišķi, tāpēc glabāšanas noteikumi nekad neizdzēš plūsmas jaunākos momentuzņēmumus vai tās pašreizējo enkuru, un atzarojums, tīrot savu vēsturi, nevar aizņemt citas plūsmas garantēto minimumu.

Ja politika nav noteikta, spēkā ir servera vai plāna noklusējums.

## Politikas noteikšana

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Spēkā esošo politiku un tās izcelsmi skatiet ar `rdc backup retention my-app`. Bez nosaukuma komanda uzskaita tikai iestatītās politikas, un lietotne ar tās atzarojumiem ir vienā rindā.
2. Palaidiet `preview`, lai redzētu, ko dzēstu nākamā tīrīšana un cik vietas tā atbrīvotu. Nekas netiek dzēsts.
3. Palaidiet `set` ar vismaz vienu noteikumu. `set` aizstāj visus noteikumus, tāpēc katru reizi norādiet visu politiku, un `set` bez noteikumiem tiek noraidīta.
4. Palaidiet `clear`, lai atgrieztos pie noklusējuma. Tad ir spēkā noklusējums, un arī tas dzēš vecākas rezerves kopijas. Ja ir atliktās dzēšanas logs, izmaiņa var stāties spēkā vēlāk.

| Noteikums | Saglabā |
|------|-------|
| `--keep-last <n>` | Jaunākos momentuzņēmumus |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Jaunāko momentuzņēmumu katrā no norādītā skaita periodu |
| `--keep-within <duration>` | Visus momentuzņēmumus šādā laikposmā no plūsmas jaunākā, piemēram, `24h` |
| `--stream <id>` | Piemēro politiku vienai plūsmai |

Stratēģija var saturēt politiku saviem repozitorijiem: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, un `--retention none` to noņem. Tā attiecas uz lietotnēm, ko aptver pati stratēģija. Stratēģija, kas aptver tikai atzarojumu, politiku neiestata, jo atzarojumam ir kopīga vēsture ar tā lietotni. Tā paša iemesla dēļ lietotnei iestatīta politika dzēš arī tās atzarojumu vecās rezerves kopijas.

Ja vienu un to pašu lietotni aptver divas stratēģijas ar atšķirīgām politikām, netiek nosūtīta neviena no tām, un `rdc backup schedule` nosauc abas. Piešķiriet tām vienādu `--retention`, izslēdziet lietotni no vienas vai iestatiet politiku pašai lietotnei ar `retention set`. Jau spēkā esoša politika paliek līdz tam, un `rdc backup retention clear my-app` atgriež noklusējumu.

Aizsargāti ir arī jaunākie momentuzņēmumi, kas izturējuši pārbaudi, skatiet [Pārbaude un labošana](/lv/docs/backup-restore-verify).

Atsevišķu momentuzņēmumu dzēš ar `rdc backup snapshots delete my-app <snapshot-id>`. Datus, ko izmantoja tikai tas, noņem 7 dienas pēc [dzēšanas atlikšanas](#delayed-destruction). Atzarojuma momentuzņēmumu ar tā lietotnes nosaukumu dzēst neļauj, tāpēc norādiet atzarojumu, piemēram, `my-app:test`. Ja momentuzņēmuma repozitorija konfigurācijā vairs nav, šādu momentuzņēmumu izdzēš cilvēks terminālī, ierakstot momentuzņēmuma ID.

## Pēc repozitorija izdzēšanas

| Izdzēsts | Tā rezerves kopijas mākonī |
|---------|-------------------|
| Lietotne, ko izdzēš cilvēks, apstiprinot ar piekļuves atslēgu | Tās paliek, kādas ir, līdz pagājušas 7 dienas, kopš ierīce atbrīvojusi disku, vai līdz beidzas [dzēšanas atlikšana](#delayed-destruction), ja tas notiek vēlāk. Pēc tam 90 dienas glabā tikai 3 jaunākos katras plūsmas momentuzņēmumus, un tad to termiņš beidzas |
| Lietotne, ko izdzēš skripts vai MI, vai bez šāda apstiprinājuma | Tās paliek un tiek ieskaitītas plāna kvotā, līdz cilvēks tās izdzēš |
| Lietotne, ko izdzēš ar `rdc repo delete my-app --now --purge-backups` | Tās visas tiek izdzēstas, kad atlikšana beidzas, arī tās atzarojumu kopijas. To var izdarīt tikai cilvēks. Skriptā lietotne tiek izdzēsta, tās rezerves kopijas paliek, un komanda beidzas ar kļūdu, kurā nosaukta komanda to dzēšanai |
| Atzarojums | Tās paliek un tiek ieskaitītas plāna kvotā, līdz cilvēks tās izdzēš vai lietotnes glabāšanas politika tās noņem |

Ierīce glabā lietotnes disku vismaz 7 dienas, bet ar `--now` neglabā nemaz.

Izdzēsta atzarojuma momentuzņēmumi tiek glabāti kopā ar tā lietotnes momentuzņēmumiem. Cilvēks tos izdzēš pa vienam, kā aprakstīts iepriekš. `rdc backup purge my-app` izdzēš tos visus kopā ar visām lietotnes rezerves kopijām, kad beidzas dzēšanas atlikšana.

### Lietotne jau ir izdzēsta

Pēc dzēšanas ar `--now` komanda `rdc backup purge my-app` joprojām darbojas. Pēc jebkuras citas dzēšanas lietotnes nosaukuma konfigurācijā vairs nav, tāpēc tās rezerves kopijas dzēš pēc tās ID:

```bash
rdc backup purge --lineage <id>
```

1. Paņemiet komandu ar ID no dzēšanas komandas izvades vai palaidiet `rdc backup purge my-app`, kas to nosauc. `rdc backup usage` arī uzskaita ID.
2. Kad komanda to prasa, ierakstiet ID vēlreiz.
3. Lai to atsauktu, pirms beidzas atlikšana, palaidiet to pašu komandu ar `--cancel`.

Ja lietotnes atzarojumi vēl ir konfigurācijā, tiek izdzēstas arī to rezerves kopijas, un to var izdarīt tikai cilvēks terminālī. Arī bez rezerves kopijām lietotni vēl var atgūt ar `rdc repo undelete`, kamēr tās ierīce glabā disku.

## Atliktā iznīcināšana

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Ja logs ir `D` dienas (no 0 līdz 30, pēc noklusējuma 7), momentuzņēmuma dzēšana, repozitorija izdzēšana (`rdc backup purge`) un glabāšanas noteikumu maiņa, kas saglabā mazāk, gaida `D` dienas, un līdz tam tās var atsaukt ar `undelete` vai `purge --cancel`. Izdzēstu momentuzņēmumu gaidīšanas laikā joprojām var atjaunot, un īpašnieks un administratori tiek informēti uzreiz. Izmaiņa, kas saglabā vairāk, stājas spēkā nekavējoties. Repozitorija izdzēšana (purge) dzēš datus, kad logs beidzas. Pēc momentuzņēmuma dzēšanas vai izmaiņas, kas saglabā mazāk, datus noņem `D + 7` dienas pēc pieprasījuma.

Ierobežojumi: logu nodrošina kontu serveris, nevis objektu krātuve, tāpēc šī nav WORM krātuve. Tas neaizsargā pret īpašnieku vai administratoru, kas to nogaida, un pret pašas krātuves zudumu, ja galamērķis ir tikai viens.

## Aktīvā un gaidošā krātuve

`rdc backup usage` rāda divus skaitļus. Aktīvā krātuve ir tas, ko var atjaunot saglabātie momentuzņēmumi, un tikai tā tiek ieskaitīta plāna kvotā. Gaidošā ir krātuve, ko vairs nepiemin neviens saglabātais momentuzņēmums; to pirms dzēšanas glabā 7 dienas, un par to nav jāmaksā.

Gaidošās krātuves robeža ir divkārša plāna kvota. Virs robežas plūsmai, kas ierakstījusi mazāk nekā pirms 60 minūtēm, jaunu augšupielādi atsaka, līdz krātuve sarūk, un izpilde nesasniedz savu [aizsardzības mērķi](/lv/docs/backup-restore-critical). Plūsmu, kas darbojas reizi stundā vai retāk, nekad neatsaka. `rdc backup reconcile --check` salīdzina uzglabāto baitu uzskaiti ar krātuvi un atšķirības gadījumā beidzas ar kodu 1.

## Saistītās lapas

- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Tīrīšana](/lv/docs/pruning)
- [Rezerves kopiju galamērķi](/lv/docs/backup-destinations)
