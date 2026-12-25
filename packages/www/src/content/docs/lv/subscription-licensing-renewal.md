---
title: "Licenču pagarināšana ierīcēs"
description: "Kā ierīces pašas pagarina savas licences rezerves kopijām bez uzraudzības un kā saprast bloķētu rezerves kopiju."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: lv
sourceHash: "eae778938efb6be3"
---

# Licenču pagarināšana ierīcēs

Plānotās rezerves kopijas tiek veidotas bez uzraudzības, un tām vajadzīga licence, kas nav beigusies. Atzarojuma licence ir derīga ne ilgāk par 7 dienām, un ierīcēs nav konta piekļuves datu. To atrisina pašpagarināšana: ierīce pagarina licenci, izmantojot savu instalēto licenci, bez pilnvaras un bez pierakstīšanās.

## Kā notiek pagarināšana

Katrā licencē ir ierakstīta tā kontu servera adrese, kas to parakstījis. Ierīce iesniedz šim serverim instalēto licenci, serveris pārbauda savu parakstu un atgriež jaunu licenci ar jaunu derīguma termiņu. Ierīce to instalē un pārbauda vēlreiz. Ierīce, kas apkalpo divus kontu serverus, pagarina licences pie katra. Pēc VM migrācijas pagarināšana licenci arī no jauna piesaista ierīcei.

Pirms katras plānotās rezerves kopijas ierīce mēģina pagarināt licenci. Tas nav obligāts nosacījums, tāpēc atteikums, tīkla problēma vai vecāks Rediacc aģents nekad neliedz izveidot pašu rezerves kopiju. Licences var atsvaidzināt arī ar roku no darbstacijas:

```bash
rdc plan refresh -m <machine>
```

Ja esat pierakstījies, komanda ierīces licences no jauna iegūst no konta. Bez pierakstīšanās ierīce pati pagarina savas licences, kurām pienācis pagarināšanas laiks, tāpat kā pirms rezerves kopijas.

Viens repozitorijs, kura licence ir beigusies, nebloķē pārējos tajā pašā ierīcē.

## Kāpēc pagarināšana tiek atteikta

| Cēlonis | Risinājums |
|---|---|
| Abonements ir izbeidzies, apturēts vai tā labvēlības periods ir pagājis | Sakārtojiet norēķinus. Pagarināšana atsākas, kad abonements ir aktīvs |
| Deleģēšanas sertifikāts ir beidzies vai atsaukts | Pagariniet sertifikātu lokālajā serverī |
| Ierīce vairs nesakrīt, un 40 dienu labvēlības periods ir pagājis | Izsniedziet no jauna no pašreizējās ierīces |

Pagarināšana nekad netiek atteikta ierīču skaita dēļ, ne arī tāpēc, ka kāda ierīce ir noņemta.

Atteikta pagarināšana instalēto licenci neskar, un ierīce turpina ar to darboties, līdz tās derīgums pilnībā beidzas.

## Kā saprast bloķētu rezerves kopiju

Ja rezerves kopija tiek atteikta licences dēļ, ierīce to reģistrē. Pārbaudiet ar:

```bash
rdc machine status <machine> --licenses
```

Kolonnā `backups` ir `BLOCKED` ar iemeslu, un tas pats teksts zem tabulas tiek izvadīts kā kļūda. Kolonna `renewed` rāda pēdējās pagarināšanas bez uzraudzības iznākumu, arī servera atteikuma kodu, kas norēķinu problēmu atšķir no sertifikāta problēmas. Sekmīga pagarināšana vai rezerves kopija, kas iztur pārbaudi, atzīmi noņem. Nekas nav jāapstiprina.

## Saistītās lapas

- [Kas vajadzīgs katrai darbībai](/lv/docs/subscription-licensing-operations)
- [Ierīces un klasteri](/lv/docs/subscription-licensing-slots)
- [Licenču ķēde un deleģēšana](/lv/docs/license-chain)
