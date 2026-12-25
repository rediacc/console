---
title: "Odziv na varnostne incidente"
description: "Kako Rediacc obravnava lastne varnostne incidente: obveščanje strank po stopnjah, polja iz člena 33(3) GDPR, pot poročanja po CRA in kaj prejmejo stranke."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: sl
sourceHash: "5872c4e2491707fc"
---

Ta stran opisuje, kaj se zgodi, ko ima varnostni incident sam Rediacc, na primer vdor v njegove sisteme ali aktivno izkoriščano ranljivost v njegovih izdelkih. Incidente v lastnih repozitorijih strank preiskujejo in prijavljajo stranke same, Rediacc pa zagotavlja orodja za dokaze ([Odziv na incidente](/sl/docs/incident-response)). Prijave ranljivosti od zunaj potekajo po [politiki razkrivanja](/sl/docs/security-disclosure-policy).

## Stopnje

Pri vsakem incidentu začnejo roki teči, ko Rediacc izve zanj. Informacije se objavljajo po stopnjah, ker je celotna slika prvi dan redko znana, člen 33(4) GDPR pa dovoljuje posredovanje po delih.

| Stopnja | Rok | Vsebina |
|---|---|---|
| Zgodnje opozorilo | V 24 urah | Kaj je znano doslej in ali obstaja sum zlonamernih dejanj |
| Uradno obvestilo | V 72 urah | Narava incidenta, prva ocena in sprejeti ukrepi |
| Končno poročilo | V enem mesecu od uradnega obvestila; pri aktivno izkoriščani ranljivosti 14 dni po tem, ko je na voljo popravni ali omilitveni ukrep | Podroben opis, temeljni vzrok ter uporabljeni in tekoči ukrepi |

## Polja iz člena 33(3)

Vsaka stopnja vsebuje štiri elemente iz člena 33(3) GDPR:

1. Narava kršitve s kategorijami in približnim številom posameznikov, na katere se nanašajo osebni podatki, in zapisov.
2. Ime in kontaktni podatki kontaktne točke.
3. Verjetne posledice.
4. Sprejeti ali predlagani ukrepi, vključno z ukrepi za zmanjšanje škodljivih učinkov.

Vrednost, ki še ni znana, je tako označena, z datumom, do katerega bo znana.

## Kaj prejmejo stranke

Ko incident prizadene organizacijo:

- Vsaka stopnja prispe kot obvestilo v portalu in e-poštno sporočilo lastnikom, skrbnikom in varnostnemu stiku. Nastavitve obvestil tu ne veljajo, ker gre za varnostna sporočila.
- Pasica v portalu vodi na stran incidenta, ki prikazuje vse objavljene stopnje.
- Vsaka stopnja ponuja sveženj STIX 2.1 s kazalniki ogroženosti za varnostna orodja.

Organizacija, ki ni prizadeta, ne prejme ničesar. Varnostni stik v portalu določijo lastniki in skrbniki.

## Poročanje organom

- **GDPR.** Kadar je Rediacc obdelovalec, obvestilo po stopnjah brez nepotrebnega odlašanja obvesti upravljavca (člen 33(2)), upravljavec pa odloči o obveščanju svojega organa. Kadar je Rediacc upravljavec, pristojni nadzorni organ obvesti v 72 urah, če je to izvedljivo (člen 33(1)).
- **Akt o kibernetski odpornosti.** Od 11. septembra 2026 člen 14 Uredbe (EU) 2024/2847 od proizvajalca zahteva, da aktivno izkoriščano ranljivost ali hud incident prek enotne platforme za poročanje prijavi imenovani skupini CSIRT in agenciji ENISA, v enakih korakih po 24 urah, 72 urah in s končnim poročilom. En zapis o incidentu služi tako za obvestilo strankam kot za prijavo.

## Prijavite domnevni incident

Kdor sumi na incident, ki zadeva Rediacc, vključno s stranko, ki v komponenti Rediacc opazi nepričakovano obnašanje, naj piše na [security@rediacc.com](mailto:security@rediacc.com).

## Povezane strani

- [Politika razkrivanja ranljivosti](/sl/docs/security-disclosure-policy)
- [Odziv na incidente](/sl/docs/incident-response)
- [Poročila o incidentih](/sl/docs/incident-reports)
