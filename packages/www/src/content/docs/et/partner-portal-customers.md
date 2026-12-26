---
title: Partneri kliendid, tehingud ja pakkumised
description: Kuidas partnerid haldavad kliente ja testlitsentse, registreerivad tehinguid ning koostavad klientide pakkumisi.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: et
sourceHash: "8923f161751aa8d1"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Partneri kliendid, tehingud ja pakkumised

Need lehed jaotises **/account/partner** katavad partneri kommertstöö: kliendid, testlitsentsid, registreeritud tehingud ja pakkumised.

## Kliendid

Leht **/account/partner/customers** loetleb partneri hallatavad organisatsioonid, otsitavad ettevõtte või kontakti järgi. Sisestatud aadress ei loo kontot ega saada e-kirja. Klient seob end lingi vastuvõtmisega:

1. Valida **Lisa klient** ja sisestada ettevõte, kontaktisiku nimi ja soovi korral e-post. E-post on ainult märkus.
2. Kopeerida portaali näidatud link ja saata kliendile. See toimib üks kord, näidatud kuupäevani.
3. Klient avab lingi, logib sisse oma kontoga ja võtab vastu. Vastu saab võtta ainult tema organisatsiooni omanik.

Seejärel on klient ootel asemel märgitud vastuvõtnuks. Kuni ta ootab, muudab **Loo uus link** vanad lingid kehtetuks ning kontaktaadressi saab lisada või parandada. Klient kuulub ainult ühele partnerile.

### Vale vastuvõtu tühistamine

Kui vastu võttis vale konto, avab partneri administraator kliendi lehe ja valib **Vale konto?**. Klient jääb taas ootele, vanad lingid ei toimi ja saata saab uue. Portaal keeldub, kuni kliendil on aktiivne testlitsents (enne tühistada), väljastatud pakkumine (enne arhiveerida) või kehtiv tasuline litsents (pöörduda toe poole). Tugi tegeleb ka kliendiga, kes ühendati enne kliendilinkide olemasolu.

## Testlitsentsid

Kliendi leht **/account/partner/customers/:id** näitab kontaktandmeid ja testlitsentse. Järgmised toimingud eeldavad vastu võtnud klienti.

- **Saada sisselogimislink** saadab kliendile sisselogimislingi e-postiga.
- **Väljasta testlitsents** on mõeldud kliendile, kes kaalub tõsiselt Enterprise'i. Litsents kehtib valitud arvu päevi, kuni ülempiirini. Kliendi kohta on üks testlitsents; kogemata väljastatud litsentsi saab 24 tunni jooksul tühistada ja uuesti väljastada. Partneril on piirang, mitu litsentsi võib korraga kehtida.
- Iga litsentsi saab alla laadida, uuesti saata või tühistada. Tühistamine lõpetab kliendi juurdepääsu.

Kliendid näevad oma testlitsentsi vahekaardil Test licenses, mida kirjeldab [Tellimus ja litsentsimine](/et/docs/subscription-licensing).

## Tehingud

Tehingu registreerimine kaitseb partneri marginaali võimaluse pealt 90 päeva, kui tehing on heaks kiidetud. Selle aja jooksul saab klienti hoida ainult üks kinnitatud registreering ning klient tuvastatakse ettevõtte domeeni järgi. Teist registreeringut saab siiski esitada. Portaal teatab siis, et kinnitatud registreering on olemas, ja teist ei saa kinnitada, kuni esimene kehtib.

1. Ava **/account/partner/deals/new**.
2. Vali olemasolev klient või sisesta uus (ettevõte ja domeen).
3. Sisesta väärtus ja valuuta, piisavalt kauge eeldatav sulgemiskuupäev ja kirjeldus. Uuendusi ei saa uute tehingutena registreerida.
4. Esita heakskiitmiseks.

Loend aadressil **/account/partner/deals** näitab numbrit, klienti, väärtust, olekut ja kaitseakent, filtreeritav oleku järgi. Tehingu leht aadressil **/account/partner/deals/:id** näitab kirjeldust, oleku ajajoont, kaitseakent ja seotud pakkumisi. Kuni tehing on heaks kiidetud ja oma aknas, kehtib registreeritud tehingu allahindlus seotud pakkumistele. **Märgi võidetuks** ja **Märgi kaotatuks** töötavad ainult siis, kui aken on avatud.

## Pakkumised

Leht aadressil **/account/partner/offers** loetleb klientide ettepanekud koos pakkumise numbri, oleku ja viimase uuendusega. **Uus pakkumine** küsib nime ja klienti. Rida saab avada, dubleerida, väljastatuna arhiveerida või mustandina kustutada.

Koostaja aadressil **/account/partner/offers/:id** sisaldab jaotisi **Seadistus**, **Maht** ja **Funktsioonide vähendamine**, ühte iga teenuse kohta (koolitus, tugi, migratsioon, taaste ja turvalisus), **Hinna sees olevad teenused** ja **Allahindlus** ning `/account/partner/offers/:id/:section` avab ühe. Muudatused salvestatakse automaatselt ja registreeritud tehing seotakse jaotises **Allahindlus**. **Väljasta pakkumine** külmutab hetktõmmise, määrab pakkumise numbri ja muudab pakkumise kirjutuskaitstuks.

Ettepanek aadressil **/account/partner/offers/:id/proposal** on kliendile suunatud vaade. **Laadi alla PDF** loob saatmiseks dokumendi.

## Hinna sees olevad teenused

Suur tehing toob tasuta kaasa lisateenuseid: turvapaketi, rohkem kohti avalikul grupikoolitusel ja kõige suuremate tehingute puhul ööpäevaringse toe. Koostaja jaotis **Hinna sees olevad teenused** näitab, millised neist tehingul on ja mis on järgmisest puudu. Rediacci meeskonna teenused algavad allkirjastatud lepingus märgitud kuupäeval.

- Need lisanduvad ise. Pakkumisdokument nimetab iga teenuse koos hinnakirjaväärtusega ja ütleb, kes seda osutab.
- Lävi arvestab tehingu hinnakirjaväärtust kogu perioodi eest. Partneri enda allahindlus seda ei muuda.
- Rediacc maksab nende eest ja osutab neid. Partner ei maksa nende eest midagi ega teeni nendelt midagi.
- Suurem pakett, mis sisaldab hinna sees olevat paketti, maksab ainult vahe. Partner ostab selle vahe oma tavalise ostuhinnaga.

Kehtiva sertifikaadiga partner võib kindla tasu eest osutada Rediacci eest turvapaketi või koolituskohad:

1. Väljasta pakkumine, ava jaotis **Hinna sees olevad teenused** ja vali **Küsi, kas saad seda osutada**. Pooled lepivad selles iga tellimuse puhul kokku. Ka Rediacc võib partnerilt küsida. See küsimus ilmub lehele **Pakkumised**.
2. Kui pooled on kokku leppinud, nimetab pakkumisdokument partnerit Rediacci nimel. Partner osutab teenuse 90 päeva jooksul pärast tellimust.
3. Kui klient on teenuse kinnitanud, saadab partner oma arve ja sisestab selle numbri lehel **Pakkumised**. Rediacc maksab 30 päeva jooksul.

## Seotud

- [Partnerportaal](/et/docs/partner-portal)
- [Partnerite haldus](/et/docs/admin-portal-partners)
