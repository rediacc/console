---
title: "Reaģēšana uz incidentiem: izmeklēt, pieteikt un saglabāt pierādījumus"
description: "Sāciet repozitorija vai ierīces izmeklēšanu, pārbaudiet pierādījumus, piesakiet incidentu, lai tos iesaldētu un sāktu 24 stundu un 72 stundu termiņus, un eksportējiet to ar rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: lv
sourceHash: "6d60d39c552007d6"
---

# Reaģēšana uz incidentiem

Šī darbplūsma attiecas uz incidentu klienta paša repozitorijos. Tā izmanto ierakstus, kas aprakstīti lapā [Kriminālistika](/lv/docs/forensics). Rediacc mitinātajos kontos šie ieraksti ir plānoti un vēl nav pieejami. Incidentiem Rediacc sistēmās skatiet [Reaģēšana uz drošības incidentiem](/lv/docs/security-incident-response).

## Piekļuve

Izmeklēšanai vajag maksas plānu un īpašnieka vai administratora lomu. Sākot izmeklēšanu, nesen jābūt veiktai atkārtotai autentifikācijai. Pēc tam izmeklēšana paliek atvērta 60 minūtes. Katru skatīšanos reģistrē audita žurnālā. Rediacc atbalsta dienests datus redz tikai ar klienta izsniegtu atļauju, kas ir spēkā ilgākais 7 dienas un ko jebkurā laikā var atsaukt.

Lasīšanai no CLI vajag tvērumu `forensics:read`, bet pieteikšanai un slēgšanai vajag `incident:manage`. Īpašnieki un administratori abus saņem pēc paaugstināta apstiprinājuma pārlūkā portālā.

## Laika līnijas lasīšana

**Izmeklēt** portālā vispirms prasa norādīt lietotni vai serveri un laiku. Sarakstā ir atzīmēta katra lietotne un serveris, kas nav atsūtījis ierakstus. Lietotnes lapā un servera lapā ir poga **Izmeklēt**, kas ved tieši uz to laika līniju.

Lapa „Izmeklēt” par vienu repozitoriju vai ierīci vienā laika līnijā apkopo audita notikumus, izpildes, tīkla plūsmas, failu atvēršanu un anomālijas. Laika logs var būt līdz 31 dienai. Posms bez pierādījumiem parādās kā pārtraukuma rinda, kurā nosaukta ierīce un iemesls. Tie paši dati pieejami no CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` un `--until` pieņem ISO 8601 laika momentu vai laika sprīdi atpakaļ no šī brīža, piemēram, `90m`, `24h` vai `7d`. Noklusējuma logs ir pēdējās 24 stundas.

## Pierādījumu pārbaude

**Pārbaudīt pierādījumus** pārlūkā pārrēķina jaucējķēdes šim logam un uzskaita visus pārtraukumus un labojumus. Pierādījumi, kas pārsniedz 2 GiB, pārlūkam ir par lielu, tāpēc pārbaudiet tos no direktorija:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Komanda beidzas ar kodu `1`, ja atrod pārtraukumu vai labojumu. `--machine-key` norāda 64 rakstzīmju ierīces atslēgu no vietas ārpus direktorija, un šo opciju var atkārtot.

## Incidenta pieteikšana

Pieteikšana iesaldē pierādījumus: incidentu reģistrē ar tā laika logu, pieteicēju un uzzināšanas laiku, logs tiek aizsargāts pret noņemšanu, repozitoriju atzaro kā momentuzņēmumu ar birku `incident-<id>`, un tveršana pārslēdzas uz `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

No uzzināšanas brīža sākas trīs termiņi. Šo brīdi var iestatīt agrāku par pieteikšanu, bet nekad vēlāku:

| Termiņš | Jāizpilda |
|---|---|
| Agrīnais brīdinājums | 24 stundas pēc uzzināšanas |
| Paziņojums | 72 stundas pēc uzzināšanas |
| Galīgais ziņojums | Viens kalendārais mēnesis pēc paziņojuma |

`rdc incident status [id]` katram termiņam rāda, vai tas ir gaidīšanā, beidzas 6 stundu laikā, ir kavēts vai izpildīts.

Ja kāds ierīces solis neizdodas, ieraksts saglabājas, komanda beidzas ar kodu `1` un nosauc komandu, kas atkārto tikai neizdevušos soļus:

```bash
rdc incident declare mail --resume <id>
```

`--resume` saglabā sākotnējo logu un uzzināšanas laiku, tāpēc to nevar lietot kopā ar `--since`, `--until` un `--aware-at`.

## Pierādījumu eksportēšana

```bash
rdc incident export <id> --out ./incident-evidence
```

Eksportā ir incidenta ieraksts, laika līnija un neapstrādātie pierādījumu faili. Eksportējot ķēdes tiek pārbaudītas, un rezultāts ir failā `verification.json`. Komanda beidzas ar kodu `1`, ja pierādījumos ir pārtraukums vai labojums. Ar `--stage` tā tā vietā ieraksta parakstītu ziņojumu ([Incidentu ziņojumi](/lv/docs/incident-reports)).

## Incidenta slēgšana

```bash
rdc incident close <id>
```

Pierādījumu aizsardzība beidzas 30 dienas pēc slēgšanas.

## Saistītās lapas

- [Kriminālistika](/lv/docs/forensics)
- [Incidentu ziņojumi](/lv/docs/incident-reports)
- [Reaģēšana uz drošības incidentiem](/lv/docs/security-incident-response)
