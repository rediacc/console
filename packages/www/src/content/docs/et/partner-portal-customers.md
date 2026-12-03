---
title: Partneri kliendid, tehingud ja pakkumised
description: Kuidas partnerid haldavad kliente ja prooviversiooni litsentse, registreerivad tehinguid ning koostavad klientide pakkumisi.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: et
sourceHash: "6a8cec7bd6e668fa"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partneri kliendid, tehingud ja pakkumised

Need lehed jaotises **/account/partner** katavad partneri kommertstöö: kliendid, prooviversioonid, registreeritud tehingud ja pakkumised.

## Kliendid

Leht aadressil **/account/partner/customers** loetleb organisatsioonid, mida partner haldab, otsitavad ettevõtte või kontakti järgi.

1. Vali **Lisa klient** ja sisesta ettevõte, kontakti nimi ning soovi korral kontakti e-post.
2. Lisamine ei saada e-kirja. Kontakt saab sisselogimislingi, kui esimene pakkumine väljastatakse.
3. Puuduva kontakti e-posti saab loendist ühe korra lisada.

Klient kuulub ainult ühele partnerile.

## Prooviversiooni litsentsid

Kliendileht aadressil **/account/partner/customers/:id** näitab kontaktandmeid ja prooviversiooni litsentse.

- **Saada sisselogimislink** saadab kliendile e-postiga sisselogimislingi.
- **Väljasta prooviversiooni litsents** loob prooviversiooni valitud arvuks päevadeks, kuni maksimumini. Igal kliendil on üks aktiivne litsents ja partneril on samaaegsete piir.
- Iga litsentsi saab alla laadida, uuesti e-postiga saata või tühistada. Tühistamine lõpetab kliendi ligipääsu.

Kliendid näevad prooviversioone vahekaardil Prooviversioonid, mida kirjeldab [Tellimus ja litsentsimine](/et/docs/subscription-licensing).

## Tehingud

Tehingu registreerimine kaitseb partneri marginaali võimaluse pealt 90 päeva, kui tehing on heaks kiidetud.

1. Ava **/account/partner/deals/new**.
2. Vali olemasolev klient või sisesta uus (ettevõte ja domeen).
3. Sisesta väärtus ja valuuta, piisavalt kauge eeldatav sulgemiskuupäev ja kirjeldus. Uuendusi ei saa uute tehingutena registreerida.
4. Esita heakskiitmiseks.

Loend aadressil **/account/partner/deals** näitab numbrit, klienti, väärtust, olekut ja kaitseakent, filtreeritav oleku järgi. Tehingu leht aadressil **/account/partner/deals/:id** näitab kirjeldust, oleku ajajoont, kaitseakent ja seotud pakkumisi. Kuni tehing on heaks kiidetud ja oma aknas, kehtib registreeritud tehingu allahindlus seotud pakkumistele. **Märgi võidetuks** ja **Märgi kaotatuks** töötavad ainult siis, kui aken on avatud.

## Pakkumised

Leht aadressil **/account/partner/offers** loetleb klientide ettepanekud koos pakkumise numbri, oleku ja viimase uuendusega. **Uus pakkumine** küsib nime ja klienti. Rida saab avada, dubleerida, väljastatuna arhiveerida või mustandina kustutada.

Koostaja aadressil **/account/partner/offers/:id** sisaldab jaotisi seadistus, maht, funktsioonid, koolitus, tugi, migratsioon, taaste, turvalisus, avamised ja allahindlus ning `/account/partner/offers/:id/:section` avab ühe. Muudatused salvestatakse automaatselt ja registreeritud tehing seotakse allahindluse jaotises. **Väljasta pakkumine** külmutab hetktõmmise, määrab pakkumise numbri ja muudab pakkumise kirjutuskaitstuks.

Ettepanek aadressil **/account/partner/offers/:id/proposal** on kliendile suunatud vaade. **Laadi alla PDF** loob saatmiseks dokumendi.

## Seotud

- [Partneriportaal](/et/docs/partner-portal)
- [Partnerite haldus](/et/docs/admin-portal-partners)
