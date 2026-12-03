---
title: Partnerportaal
description: Rediacci partnerprogrammiga liitumine, partnermeeskonna ja profiili haldamine ning sertifitseerimine.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: et
sourceHash: "bb7fd0f2e7b2f0e9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partnerportaal

Partnerportaal on veebiportaali osa Rediacci partnerprogrammi liikmetele, aadressil **/account/partner**. See katab programmiga liitumise, sertifitseerimise, klientide ja prooviversiooni litsentside haldamise ning tehingute registreerimise ja pakkumiste koostamise. Inimene, kes kuulub nii programmi kui tavakontosse, valib sisselogimisel ühe ja saab külgribalt vahetada. Programmist väljaspool olev konto näeb teadet, et partnerligipääs on vajalik. Kliente, tehinguid ja pakkumisi kirjeldab [Partneri kliendid, tehingud ja pakkumised](/et/docs/partner-portal-customers).

## Programmiga liitumine

1. Ava kutse e-kirjas olev link. See viib aadressile **/account/partner/invite/accept**.
2. Link liidab partnerorganisatsiooniga ja jätkab portaali.

Link ilma tokenita, aegunud link või juba kasutatud link näitab selgitust. Partneri administraator saab saata uue kutse.

## Töölaud, meeskond ja profiil

| Leht | Tee | Kasutus |
|---|---|---|
| Töölaud | `/account/partner` | Taseme edenemine koos järgmise taseme nõuetega, hoiatus, kui sertifikaadid aeguvad 30 päeva jooksul, hiljutised tehingud, saavutused ja harjutusseeria |
| Meeskond | `/account/partner/team` | Liikmed ja ootel kutsed. Partneri administraatorid saavad **Invite member** töö e-posti järgi, **Remove** liikme ja **Cancel** kutse. Teised liikmed näevad ainult loendit |
| Avalik profiil | `/account/partner/profile` | Kirje avalikus kataloogis Find a partner. Kirjele lisamine on vabatahtlik. Väljad on kuvatav nimi, kirjeldus, logo URL, riigid, keeled ja teenused. **Save listing** salvestab need |

Administraator kiidab iga kirje heaks ja mis tahes avaliku välja muutmine saadab selle tagasi heakskiitmisele. Muuta saab ainult partneri administraator.

## Sertifitseerimine

1. Ava **/account/partner/study**. Kolm rada (müük, tehniline ja klasterdamine) on moodulite jadad.
2. Ava moodul. Selle õppetükis on interaktiivsed tegevused ja **Mark complete** avaneb pärast iga tegevuse proovimist.
3. Kui raja moodulid on tehtud, on järgmiseks sammuks **Take the exam**.
4. Ava **/account/partner/exam/:track** ja vali **Start exam**. Eksamil on 20 küsimust 30 minutiga. **Submit exam** hindab selle.
5. Tulemus 10 või rohkem läbib ja väljastab standardsertifikaadi. Tulemus 17 või rohkem väljastab Pro sertifikaadi. Möödalaskmise järel soovitab tulemuse vaade mooduleid, mida üle vaadata.

Päevane harjutus aadressil **/account/partner/drill** on viis küsimust päevas ilma taimerita. Vale vastus ei maksa midagi, iga vastus näitab selgitust ja kokkuvõte näitab praegust ja pikimat seeriat.

## Sertifikaadid

Leht aadressil **/account/partner/certificates** loetleb sertifikaadid numbri, omaniku, raja, kuupäevade ja olekuga. **Download PDF** salvestab ühe ja **Copy verification link** annab lingi, mille igaüks saab avada. Uuendamise kuupäevad juhivad töölaua hoiatusi.

Avalik leht aadressil **/account/verify** kontrollib sertifikaadi numbrit ja **/account/verify/:certificateNumber** avab tulemuse otse. Sisselogimist pole vaja. See näitab omanikku, rada, programmi, olekut ja kuupäevi või ütleb, et numbrit ei leitud.

## Müügitugi

Register aadressil **/account/partner/enablement** koondab jutupunktid ja juhendid: mis on Rediacc, lift-pitch, põhivõimekused, esimese kohtumise juhend, vastuväidete käsitlemine, konkurentsipositsioneerimine, lahenduse valija, toode versus teenused ja hinnaselgitaja. Iga teema avaneb aadressil **/account/partner/enablement/:slug**.

## Seotud

- [Partneri kliendid, tehingud ja pakkumised](/et/docs/partner-portal-customers)
- [Partnerite haldus](/et/docs/admin-portal-partners)
- [Tellimus ja litsentsid](/et/docs/subscription-licensing)
