---
title: "Odgovor na sigurnosne incidente"
description: "Kako Rediacc postupa s vlastitim sigurnosnim incidentima: obavijesti kupcima po fazama, polja iz čl. 33. st. 3. GDPR-a, put prijave prema CRA-u i što kupci dobivaju."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: hr
sourceHash: "5872c4e2491707fc"
---

Ova stranica opisuje što se događa kad sam Rediacc ima sigurnosni incident, na primjer kompromitiranje vlastitih sustava ili ranjivost u proizvodima koja se aktivno iskorištava. Incidente unutar kupčevih repozitorija istražuje i prijavljuje kupac, a Rediacc daje alate za prikupljanje dokaza ([Odgovor na incident](/hr/docs/incident-response)). Prijave ranjivosti izvana slijede [pravila o prijavljivanju](/hr/docs/security-disclosure-policy).

## Faze

Za svaki incident rok počinje teći kad Rediacc za njega sazna. Informacije se objavljuju u fazama, jer se cijela slika rijetko zna prvog dana, a čl. 33. st. 4. GDPR-a dopušta postupno pružanje informacija.

| Faza | Rok | Sadržaj |
|---|---|---|
| Rano upozorenje | Unutar 24 sata | Što je dotad poznato i sumnja li se na zlonamjerne radnje |
| Obavijest | Unutar 72 sata | Narav incidenta, početna procjena i poduzete mjere |
| Završno izvješće | Unutar mjesec dana od obavijesti; 14 dana nakon što je dostupna korektivna mjera ili mjera ublažavanja za ranjivost koja se aktivno iskorištava | Detaljan opis, temeljni uzrok te primijenjene mjere i mjere u tijeku |

## Polja iz čl. 33. st. 3.

Svaka faza sadrži četiri stavke iz čl. 33. st. 3. GDPR-a:

1. Narav povrede, s kategorijama i približnim brojem ispitanika i zapisa.
2. Ime i kontaktne podatke kontaktne točke.
3. Vjerojatne posljedice.
4. Poduzete ili predložene mjere, uključujući mjere za ublažavanje štetnih učinaka.

Vrijednost koja još nije poznata tako se i označava, uz datum do kojeg će biti poznata.

## Što kupci dobivaju

Kad incident pogodi organizaciju:

- Svaka faza stiže kao obavijest na portalu i e-poruka vlasnicima, administratorima i sigurnosnom kontaktu. Postavke obavijesti ne primjenjuju se jer su to sigurnosne poruke.
- Traka na portalu vodi na stranicu incidenta, koja prikazuje sve objavljene faze.
- Svaka faza nudi STIX 2.1 paket s pokazateljima kompromitacije za sigurnosne alate.

Organizacija koja nije pogođena ne dobiva ništa. Vlasnici i administratori na portalu određuju sigurnosni kontakt.

## Prijave nadležnim tijelima

- **GDPR.** Kad je Rediacc izvršitelj obrade, obavijest po fazama obavještava voditelja obrade bez nepotrebne odgode (čl. 33. st. 2.), a voditelj obrade odlučuje o obavješćivanju svojeg nadzornog tijela. Kad je Rediacc voditelj obrade, obavještava nadležno nadzorno tijelo u roku od 72 sata ako je to izvedivo (čl. 33. st. 1.).
- **Cyber Resilience Act.** Od 11. rujna 2026. čl. 14. Uredbe (EU) 2024/2847 obvezuje proizvođača da ranjivost koja se aktivno iskorištava ili ozbiljan incident prijavi imenovanom CSIRT-u i ENISA-i putem jedinstvene platforme za izvješćivanje, u istim koracima od 24 sata, 72 sata i završnog izvješća. Jedan zapis o incidentu služi i za obavijest kupcima i za prijavu.

## Prijava sumnje na incident

Svatko tko sumnja na incident koji pogađa Rediacc, uključujući kupca koji vidi neočekivano ponašanje neke Rediacc komponente, piše na [security@rediacc.com](mailto:security@rediacc.com).

## Povezano

- [Pravila o prijavljivanju ranjivosti](/hr/docs/security-disclosure-policy)
- [Odgovor na incident](/hr/docs/incident-response)
- [Izvješća o incidentima](/hr/docs/incident-reports)
