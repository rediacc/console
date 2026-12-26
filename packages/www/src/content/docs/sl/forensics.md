---
title: "Forenzika: dokazi iz ogroženega repozitorija"
description: "Za vsak repozitorij na izbrani ravni zajema beležite omrežne tokove in odpiranja občutljivih datotek ter jih hranite kot podpisane, verižene dokaze, ki preživijo ogrozitev."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: sl
sourceHash: "a4fb641949a85020"
---

# Forenzika

Ko je programska oprema znotraj repozitorija ogrožena, forenzika odgovori na dve vprašanji: kdaj so bili podatki odneseni in kateri podatki. Rediacc ne more zapreti luknje v programski opremi tretjih oseb, zato beleži dokaze, ki preživijo ogrozitev. Zbiralnik na stroju zapise piše zunaj repozitorija, od tam pa se pošljejo v shrambo, ki je skrbniki stranke ne morejo spreminjati. Pri uporabniških računih, ki jih gosti Rediacc, je ta shramba načrtovana in še ni na voljo, zato se tam zapisi ne hranijo.

Zapisi dokazujejo količino, cilj in čas, ne pa vsebine. Bere jih [postopek ob incidentu](/sl/docs/incident-response), [poročila o incidentih](/sl/docs/incident-reports) pa jih spremenijo v podpisane dokumente za regulatorja.

## Kaj se beleži

Zajem se nastavlja za vsak repozitorij posebej.

| Zapis | Vsebina |
|---|---|
| Omrežni tok | Čas, proces, ciljni naslov in vrata, protokol, odhodni in dohodni bajti, ime DNS, ASN in država, kadar sta znana |
| Odpiranje datoteke | Čas, proces in pot, za pot na seznamu občutljivih poti |
| Utrip | Podpisana oznaka v vsakem paketu, da se ustavljen zbiralnik pokaže kot vrzel in ne le kot odsotnost zapisov |

Privzeti seznam občutljivih poti zajema datoteke `.env`, ključe, potrdila, zbirke gesel in izpise podatkovnih zbirk. Repozitorij lahko seznam razširi ali zamenja. Vsebina prenosov in datotek se nikoli ne beleži.

## Nastavite raven zajema

Vsak repozitorij ima eno raven. Višja raven beleži vse, kar beleži nižja.

| Raven | Kaj se beleži |
|---|---|
| `basic` | Povzetek vsakih 5 minut za vsak cilj, vrata in protokol |
| `standard` | Zapis o toku vsako minuto, s procesom in imenom DNS |
| `full` | Standard in odpiranja datotek na občutljivih poteh |

```bash
rdc forensics level mail standard
```

Raven je omejena na to, kar vključuje paket, paket brez kvote za forenziko pa ne beleži ničesar. Forenzika je samo za plačljive pakete, po nadgradnji pa zgodovine še ni. Kvota paketa za forenziko je četrtina njegove kvote shrambe varnostnih kopij ([Cene](/sl/pricing)).

Repozitorij, katerega odhodni promet močno preseže njegovo običajno raven, se samodejno za 24 ur preklopi na `full` ([Forenzika: zaznavanje](/sl/docs/forensics-detection)).

## Kvota in hramba

Ko je kvota polna, se najprej odstranijo najstarejši zapisi. Najnovejših 7 dni je zaklenjenih in se nikoli ne odstrani. Če samo zaklenjeni zapisi presežejo kvoto, so novi paketi zavrnjeni, raven pa pade na `basic`, kadar predvidena količina novih zapisov ne bi šla v kvoto. Lastniki in skrbniki so obveščeni pri 80 odstotkih kvote, ob padcu na `basic` in ob zavrnitvi.

Zapisi znotraj razglašenega incidenta se zadržijo še 30 dni po zaprtju incidenta ([Odziv na incidente](/sl/docs/incident-response)).

## Celovitost

Zapisi se pošiljajo v paketih vsakih 30 sekund. Vsak paket stroj podpiše in ga veriži s prejšnjim, zato odstranjen ali spremenjen paket pretrga verigo. Stroj lahko zapise dodaja, ne more pa jih prepisati ali izbrisati. Ob izpadu povezave paketi čakajo lokalno. Dnevne revizijske datoteke se verižijo na enak način.

`rdc forensics verify` in gumb **Preveri dokaze** na strani preiskave znova izračunata verige in navedeta vsako vrzel ali spremembo.

## Kaj lahko Rediacc prebere

Strežnik uporabniških računov bere cilje, vrata, imena procesov, imena DNS, število bajtov in poti občutljivih datotek, ker jih potrebujeta časovnica in zaznavanje. Naslovi dohodnih odjemalcev se shranijo okrajšani in se po 30 dneh v celoti izbrišejo, verigo pa je še vedno mogoče preveriti. Odhodni cilji ostanejo neokrajšani, ker so dokaz.

Stranke zapise berejo prek preiskave, za katero so potrebni plačljiv paket, vloga lastnika ali skrbnika in nedavno ponovno preverjanje pristnosti. Vsak ogled se zabeleži v revizijski dnevnik. Podpora Rediacc vidi forenzične podatke samo na podlagi časovno omejenega dovoljenja, ki ga izda stranka. Pogoji obdelave so v [pogodbi o obdelavi podatkov](/sl/data-processing-agreement).

## Povezane strani

- [Forenzika: zaznavanje](/sl/docs/forensics-detection)
- [Odziv na incidente](/sl/docs/incident-response)
- [Poročila o incidentih](/sl/docs/incident-reports)
