---
title: "Repozitorija migrēšana"
description: "Pārceliet repozitoriju uz citu ierīci ar īsu dīkstāvi un iztīriet atlikumus pēc neizdevušām darbībām."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: lv
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Repozitorija migrēšana

`rdc repo migrate` pārceļ repozitoriju no vienas ierīces uz citu. Pirmā kopija tiek veidota, kamēr lietotne darbojas. Pēc tam lietotne apstājas, tiek pārsūtītas pa šo laiku radušās izmaiņas, un lietotne startē jaunajā ierīcē. Dīkstāvi veido lietotnes apturēšana, šī pēdējā kopēšana un startēšana jaunajā ierīcē; parasti tā ilgst no dažām sekundēm līdz dažām minūtēm.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Kā notiek migrācija

1. **Iepriekšēja kopēšana.** Dati tiek pārsūtīti, kamēr repozitorijs turpina darboties avotā.
2. **Pārslēgšana.** Repozitorijs avotā tiek apturēts, pēdējā piegājienā tiek sinhronizētas atlikušās izmaiņas, un repozitorijs tiek palaists mērķī.
3. **Maršruta maiņa.** Maršrutēšana norāda uz jauno ierīci un DNS tiek atjaunināts, ja vien nav norādīts `--skip-dns`.

Lietotne tiek pārcelta kopā ar saviem atzarojumiem. Vispirms tie visi tiek nokopēti, kamēr darbojas. Pēc tam katrs atsevišķi tiek apturēts, pārcelts un palaists, vispirms lietotne. Ja disks ir šifrēts un konfigurācijā nav tā paroles, paroli pieprasa, pirms kaut kas tiek kopēts.

Abās ierīcēs ir vajadzīga Rediacc versija, kas prot veikt šādu pārcelšanu. Ja vienā no tām ir vecāka versija, nekas netiek kopēts, un komanda nosauc atjaunināmo ierīci: `rdc machine setup <machine>`.

## Vecais disks

Vecā ierīce glabā katras lietotnes disku vismaz 7 dienas pēc tās palaišanas jaunajā ierīcē. Disks paliek ilgāk, ja vecā ierīce šajā laikā ir izslēgta, jo tiek skaitītas tikai tās stundas, kurās tā darbojas. No tā nekas netiek palaists. `rdc repo deleted list` parāda to kopā ar tā glabāšanas beigām. Ar `--keep-source` tas paliek, līdz cilvēks to izdzēš terminālī: `rdc repo delete my-app@server-1 --now`.

Lai pārceltu lietotni atpakaļ ar visu, kas kopš tā laika ierakstīts, izmantojiet to pašu komandu pretējā virzienā. Tas ir iespējams uzreiz. Kamēr vecais disks pastāv, tiek pārsūtītas tikai atšķirības:

```bash
rdc repo migrate my-app --to server-1
```

Vecais disks šim nolūkam tiek tikai lasīts. Tā glabāšanas beigas nemainās, tāpēc vecajā ierīcē tad ir divi lietotnes diski: tas, kas tiek izmantots, un vecākais. `rdc repo deleted list` nosauc abus. Vecāko cilvēks pie termināļa izdzēš ar `rdc repo delete my-app@server-1 --old-disk`. Līdz tam lietotni nevar izdzēst vai atkal pārcelt citur.

Lai paņemtu veco disku tādu, kāds tas ir, bez tā, kas kopš tā laika ierakstīts, vispirms izdzēsiet lietotni jaunajā ierīcē, lai divi tās eksemplāri nekad vienlaikus nepieņemtu jaunus datus, un tad atgūstiet veco disku:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Lietotni, kurai ir atzarojumi, dzēšanas komandā norāda kopā ar birku, šeit `my-app:latest@server-2`.

## Kad pārcelšana pārtrūkst

Komanda pasaka, kur ir lietotne un katrs atzarojums: vecajā ierīcē, jaunajā vai apturēts pusceļā ar visiem datiem. Pie katra ir komanda, ar kuru turpināt. Lielākoties tā atkal ir tā pati `rdc repo migrate`, kas pavaicā abām ierīcēm un turpina no vietas, kur pārcelšana apstājās. `rdc repo status my-app` nosauc arī vēl nepabeigtu pārcelšanu kopā ar abiem tālākajiem ceļiem: komandu, kas to pabeidz, un komandu, ar kuru no tās atsakās.

Lai atteiktos no pārcelšanas, kamēr lietotne vēl ir vecajā ierīcē, norādiet to pašu mērķi ar `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Lietotne paliek, kur tā ir, un kopija, kas gaida mērķī, tiek izdzēsta. Komanda arī pasaka, vai lietotne darbojas un kuri no tās atzarojumiem darbojas. Pārtrūkusi pārcelšana atstāj apturētu to, kas bija apturēts jau pirms tās. Uzreiz pēc pārtrūkšanas ierīce, iespējams, vēl tikai palaiž lietotni no jauna: tad komanda lūdz to atkārtot pēc dažām minūtēm. Ja pārcelšana jau ir tikusi tālāk, atteikšanās tiek noraidīta un tiek nosaukta komanda, kas to pabeidz. `--abandon` darbojas arī lietotnei, kas pa to laiku ir izdzēsta savā vecajā ierīcē. No šādas pārcelšanas var atteikties tikai cilvēks un tikai tik ilgi, kamēr vecā ierīce pierāda, ka tajā joprojām ir viss disks.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opcijas

| Opcija | Apraksts |
|---|---|
| `--to <place>` | Galamērķa ierīce vai klasteris |
| `--provision <provider>` | Vispirms izveidot mērķi pie mākoņpakalpojumu sniedzēja, piemēram, `hetzner` vai `linode` |
| `--checkpoint` | Šajā versijā netiek pieņemta. Lietotne startē no sava diska |
| `--bwlimit <limit>` | Pārsūtīšanas ātruma ierobežojums, piemēram, `12.5M`, `12Mi` vai `100Mbps` |
| `--skip-dns` | Nemainīt DNS ierakstus |
| `--keep-source` | Paturēt veco disku, līdz cilvēks to izdzēš. Bez šīs opcijas to noņem ne agrāk kā pēc 7 dienām |
| `--abandon` | Atteikties no pārtrūkušas pārcelšanas, kamēr lietotne vēl ir vecajā ierīcē |
| `--delta-base <guid>`, `--strategy <strategy>` | Pārslēgšanas deltas paplašināta vadība. Skatiet [delta pārraidi](/lv/docs/repo-branching-delta) |

## Push vai migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Darbība | Kopēšana | Pārcelšana |
| Avots pēc tam | Nemainīts | Apturēts, tā disku glabā vismaz 7 dienas vai ar `--keep-source`, līdz cilvēks to izdzēš |
| Dīkstāve | Nav | Īsa pārslēgšana |
| DNS atjaunināšana | Nē | Jā, ja nav `--skip-dns` |
| Parasts lietojums | Rezerves kopija, testa klons | Ierīces nomaiņa |

## Atlikumu tīrīšana

Pēc repozitoriju dzēšanas vai atkopšanas no neizdevušām darbībām var palikt pamesti montēšanas direktoriji un slēdzeņu faili. Vispirms priekšskatiet tos un tad noņemiet:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Tiek noņemti tikai resursi, kuriem nav atbilstoša repozitorija attēla, un netukši montēšanas direktoriji netiek noņemti nekad. Visas opcijas skatiet lapā [Tīrīšana](/lv/docs/pruning).

## Saistītās lapas

- [Repozitoriji](/lv/docs/repositories)
- [Migrācija darbības laikā](/lv/docs/tutorial-live-migration)
- [Migrācijas ceļvedis](/lv/docs/migration)
