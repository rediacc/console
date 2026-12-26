---
title: "Repozitorija resursu ierobežojumi"
description: "Ierobežojiet repozitorija atmiņu, CPU, diska I/O un procesu skaitu un piešķiriet tam RAM sējumu."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: lv
sourceHash: "80b5e823cf4a4121"
---

# Repozitorija resursu ierobežojumi

Pēc noklusējuma repozitorijam nav atmiņas, CPU vai I/O ierobežojuma, tāpēc viens noslogots repozitorijs var atņemt resursus resursdatoram un visiem pārējiem repozitorijiem tajā. Ierobežojums attiecas uz repozitoriju kopumā: tā konteineriem, Rediaccfile funkcijām `up()` un `down()` un RAM sējumu.

## Ierobežojumu iestatīšana

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Karodziņš | Nozīme |
|---|---|
| `--memory-max` | Atmiņas limits (`10G`). Sasniedzot limitu, viens repozitorija konteiners atmiņas trūkuma dēļ tiek piespiedu kārtā apturēts (OOM), bet ārpus repozitorija nekas netiek aiztikts |
| `--memory-high` | Bremzēšanas slieksnis zem limita, virs kura atmiņu atbrīvo neatlaidīgāk |
| `--cpu-max` | CPU limits kodolos (`4`, `2.5`) vai procentos (`250%`) |
| `--io-max` | Diska limits: jebkura kombinācija no `rbps=`, `wbps=` (baiti sekundē), `riops=`, `wiops=` (operācijas sekundē) |
| `--pids-max` | Procesu limits |
| `--ram-volume` | RAM sējuma lielums (skatiet tālāk) |
| `--clear-limits` | Noņemt visus ierobežojumus un RAM sējumu |
| `--force` | Atļaut atmiņas limitu, kas mazāks par repozitorija pašreizējo patēriņu |

- Vērtība `max` noņem vienu ierobežojumu, piemēram, `--memory-max max` vai `--io-max wbps=max`.
- Palaistam repozitorijam izmaiņas stājas spēkā bez restartēšanas.
- Sasniedzot limitu, tiek apturēts tikai tas konteiners, kurā ir lielākais process. Pārējie konteineri un visi citi repozitoriji turpina darboties.
- `rdc machine status` parāda atmiņas patēriņu attiecībā pret limitu, OOM apturēšanas un RAM sējumu un nosauc katru repozitoriju bez atmiņas limita.

## Kas var mainīt ierobežojumus

Repozitorija konteineri, Rediaccfile un termināļa sesijas nevar ne nolasīt, ne mainīt tā ierobežojumus. MI aģentam, kas maina pamatrepozitorija ierobežojumus, vajadzīgs `REDIACC_ALLOW_GRAND_REPO`, tāpat kā ceļa atļaujai. Atzarojumam neko nevajag.

Atzarojums pārmanto sākotnējā repozitorija ierobežojumus un RAM sējumu, tāpēc ierobežota repozitorija atzarojums nekad nedarbojas bez ierobežojumiem.

## RAM sējums

`--ram-volume 8G` piešķir repozitorijam RAM disku mapē `.ram` tā montējuma iekšienē. Konteineri piesaista ceļu tajā tāpat kā jebkuru repozitorija ceļu, piemēram, `./.ram/data:/var/lib/data`.

Tā atmiņas lapas ieskaita atmiņas limitā, tāpēc limitam jābūt vismaz 1 GB virs sējuma lieluma. `--memory-max 10G --ram-volume 8G` tiek pieņemts, bet `--memory-max 8G --ram-volume 8G` tiek noraidīts.

| Notikums | Kas tiek zaudēts |
|---|---|
| `repo down --unmount`, plānota pārstartēšana | Viss, ko `down()` nesaglabā |
| Avārija, strāvas zudums, neplānota pārstartēšana | Viss kopš pēdējās `down()` |
| Rezerves kopija vai atzarojums | Sējums nav attēla daļa. Atzarojuma `up()` atjauno datus no sākotnējā repozitorija pēdējā saglabājuma |

Kamēr sējums ir piemontēts, `up()` un `down()` saņem `REDIACC_RAM_DIR`. Shēma: funkcijā `up()` atjaunojiet saglabātos datus mapē `$REDIACC_RAM_DIR` tikai tad, ja trūkst `$REDIACC_RAM_DIR/.restored`, un pēc tam izveidojiet šo marķieri. Funkcijā `down()` apturiet pakalpojumus un tad kopējiet datus uz saglabāšanas mapi repozitorijā.

## Atzarojuma izejošā datplūsma

`--egress <policy>` nosaka, ko atzarojums var sasniegt tīklā: `none`, `registry`, `open` vai ar komatiem atdalītu resursdatoru sarakstu. `--egress-shells bound|exempt` nosaka, vai šī politika attiecas uz termināļa un VS Code čaulām.

## Saistītās lapas

- [Repozitoriji](/lv/docs/repositories)
- [Repozitorija krātuve un izmēri](/lv/docs/repositories-storage)
- [Pakalpojumi](/lv/docs/services)
