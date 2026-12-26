---
title: "Aukstie momentuzņēmumi"
description: "Kā uz iesaldēšanas brīdi apturēt repozitoriju, lai saglabātais attēls būtu konsekvents lietotnes līmenī, un ko aukstā izpilde noraida."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: lv
sourceHash: "2836918c2216fdac"
---

# Aukstie momentuzņēmumi

Karstais momentuzņēmums ir konsekvents kā pēc strāvas pārtraukuma (crash-consistent), un tam nevajag dīkstāvi. Vairums datubāzu un rindu no šāda stāvokļa atkopjas. Aukstais momentuzņēmums pirms iesaldēšanas aptur repozitorija konteinerus, tāpēc lietotne atver attēlu bez iepriekšējas atkopšanas. Šo garantiju iegūstat par īsas dīkstāves cenu.

```bash
rdc backup snapshot my-app --cold
```

## Kas notiek aukstajā izpildē

Katram izvēlētajam repozitorijam:

1. Aptur tā konteinerus ar Rediaccfile `down()` āķi.
2. Ieraksta repozitorija datus diskā.
3. Pārliecinās, ka konteineri ir apturēti.
4. Acumirklī izveido repozitorija kopiju konkrētā laika brīdī.
5. Atkal palaiž konteinerus.

Augšupielāde sākas tikai tad, kad visi repozitoriji atkal darbojas. Dīkstāve ir apturēšana un palaišana, un tā nepieaug līdz ar repozitorija izmēru, jo kopija jebkurā gadījumā top acumirklī. Repozitorijam bez strādājošiem konteineriem momentuzņēmumu izveido bez dīkstāves.

Parastais apturēšanas un palaišanas laiks vienam repozitorijam: 5-15 s nelielam, 20-45 s tīmekļa lietotnei ar kešatmiņu, 60-120 s datubāzei ar rindām un pastu. Repozitoriji tiek restartēti vienlaicīgi, tāpēc kopējais izpildes laiks ir atkarīgs no resursdatora.

## Ko aukstā izpilde noraida

Aukstā izpilde nekad netiek klusām pārvērsta par karsto.

- **Konteineri, kas neapstājās.** Repozitorijs tiek noraidīts. Ja apturēšanu neizdodas apstiprināt, uzskata, ka konteineri nav apturēti.
- **Nenolasāma licence.** Šāds repozitorijs tiek izlaists, to neapturot. Ja nenolasāma ir katra licence, izpilde tiek noraidīta, pirms kaut kas apturēts.
- **Otra aukstā izpilde tajā pašā datu krātuvē.** To uzreiz noraida, jo slēdzene ir aizņemta.

Ja izpilde tiek pārtraukta, kamēr konteineri ir apturēti, tie tiek palaisti no jauna, pirms izpilde beidzas. Ja izpildes procesa vairs nav, tos palaiž ierīces atkopšana.

## Rezultāta pārbaude

Ja `up()` pēc momentuzņēmuma neizdodas, konteinerus restartē tieši, un uzraugs turpina mēģinājumus, līdz tie darbojas, neatkarīgi no to restartēšanas politikas.

1. Izpildiet `rdc machine status <machine> --containers` un salīdziniet ar gaidīto konteineru kopu.
2. Izlasiet izpildes pēdējo žurnāla rindu `Cold backup: post-snapshot restart summary`. Ja `failed_repos` nav tukšs, pārbaudiet tajā nosauktos repozitorijus.

## Grafiki, kas pārklājas

Izpilde, kas ilgst ilgāk par grafika intervālu, neieliek rindā nākamo. Taimera signāli izpildes laikā tiek atmesti bez brīdinājuma un bez atkārtošanas vēlāk, un arī `Persistent=true` tos neizpilda. Ar `systemctl show <unit> -p ActiveEnterTimestamp` pārbaudiet, vai pakalpojums neaktivizējas ilgāk, nekā gaidīts. Lai izpildītos katrs cikls, `OnCalendar` vietā lietojiet `OnUnitInactiveSec`: tad katra izpilde sākas pēc iepriekšējās beigām, un diennakts laiks pakāpeniski nobīdās.

## Karstais vai aukstais

| | Karstais | Aukstais |
|---|-----|------|
| Konsekvence | Kā pēc strāvas pārtraukuma | Lietotnes līmenī |
| Dīkstāve | Nav | Apturēšana un palaišana katram repozitorijam |
| Biežums | Reizi stundā vai biežāk | Reizi dienā vai nedēļā |

Abi raksta tajā pašā gabalu krātuvē, un dati, kas ir abos, tiek glabāti vienu reizi. Vienam repozitorijam var būt karstā stratēģija reizi stundā un aukstā reizi nedēļā. Stratēģijas ir aprakstītas lapā [Plānotās rezerves kopijas](/lv/docs/backup-restore-schedules).

## Saistītās lapas

- [Rezerves kopiju momentuzņēmumi](/lv/docs/backup-restore-snapshots)
- [Automātiskā palaišana un atkopšana](/lv/docs/autostart-recovery)
