---
title: Partnerportaal
description: Milleks Rediacci partnerportaali iga leht on, alates juhtpaneelist ja õppeprogrammist kuni klientide, tehingute ja pakkumisteni.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: et
sourceHash: "80b3664c74935763"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Partnerportaal

Partnerportaal on veebiportaali osa Rediacci partnerprogrammi liikmetele, aadressi **/account/partner** all. See hõlmab nelja ülesannet: programmiga liitumine, sertifitseerimine, klientide ja nende hindamislitsentside haldamine ning tehingute registreerimine ja pakkumiste koostamine. Kes kuulub nii programmi kui tavakontosse, valib sisselogimisel ühe ja saab külgribalt vahetada. Programmivälise konto näeb teadet, et vaja on partneri ligipääsu.

Iga allolev jaotis on üks leht, koos selle eesmärgi ja peamiste toimingutega.

## Partnerikutse vastuvõtmine

Leht aadressil **/account/partner/invite/accept** viib lõpule kutse liituda partnerorganisatsiooniga. Kutse e-kirja link kannab märgendit ning selle avamine liidab programmiga ja jätkab portaali. Märgendita, aegunud või juba kasutatud link näitab selgitust ning partneri administraator saab saata uue kutse.

## Partneri juhtpaneel

Juhtpaneel aadressil **/account/partner** võtab kokku partneri seisu: edenemine järgmise tasemeni koos selle nõuetega, hoiatus, kui sertifikaadid aeguvad 30 päeva jooksul, hiljutised tehingud, saadud saavutused ja praegune harjutusseeria. See on lähtepunkt, et otsustada, mida edasi teha, näiteks sertifikaadi uuendamine taseme hoidmiseks.

## Partneri tiim

Tiimi leht aadressil **/account/partner/team** loetleb partnerorganisatsiooni liikmed ja ootel kutsed. Partneri administraatorid saavad kasutada **Kutsu liige** (töö e-posti järgi), **Eemalda** liige ja **Tühista** kutse. Teised liikmed näevad ainult loendit.

## Avalik profiil

Profiili leht aadressil **/account/partner/profile** juhib ettevõtte kirjet avalikus kataloogis Leia partner. Kataloogis olemine on vabatahtlik. Väljad on kuvatav nimi, kirjeldus, logo URL, teenindatavad riigid, keeled ja teenused ning **Salvesta kirje** salvestab need. Administraator kinnitab iga kirje ja mis tahes avaliku välja muutmine saadab selle uuesti kinnitamisele. Muuta saab ainult partneri administraator.

## Õppeprogramm

Õppeleht aadressil **/account/partner/study** loetleb müügi-, tehnilise ja klasterdamise rajad, millest igaüks on moodulite jada. See on tee sertifikaadini: kõigepealt lõpetatakse raja moodulid ja siis on järgmine samm **Tee eksam**. Iga moodul näitab oma edenemist ning rada, millel pole avaldatud mooduleid, ütleb seda.

## Õppemoodul

Mooduli leht aadressil **/account/partner/study/:track/:moduleId** sisaldab õppetundi ja selle interaktiivseid tegevusi. **Märgi lõpetatuks** avaneb, kui iga tegevust on proovitud, ning Eelmine ja Järgmine liiguvad rajal edasi.

## Päevane harjutus

Harjutus aadressil **/account/partner/drill** on viis kiiret küsimust päevas, mis hoiavad tootetundmise värskena. Taimerit pole ja vale vastus ei maksa midagi. Iga vastus näitab selgitust ning kokkuvõte näitab tulemust ning praegust ja pikimat seeriat. Kui päeva harjutus on tehtud, palub leht tulla homme tagasi.

## Sertifitseerimiseksam

Eksami leht aadressil **/account/partner/exam/:track** viib läbi ühe raja eksami: 20 küsimust 30 minutiga ning läbimiseks on vaja 17 õiget vastust. **Alusta eksamit** käivitab taimeri ja **Esita eksam** hindab selle. Tulemusvaade näitab tulemust ja soovitab pärast ebaõnnestumist kordamiseks mooduleid. Läbimine annab sertifikaadi.

## Sertifikaadid

Sertifikaatide leht aadressil **/account/partner/certificates** loetleb saadud sertifikaadid numbri, omaniku, raja, väljastus- ja aegumiskuupäeva ning olekuga. **Laadi PDF alla** salvestab sertifikaadi ja **Kopeeri kontrolllink** annab lingi, mille igaüks saab kontrollilehel avada. Uuendamiskuupäevad määravad juhtpaneeli taseme hoiatused.

## Sertifikaadi kontrollimine

Avalik leht aadressil **/account/verify** kontrollib sertifikaadi numbrit ning aadress kujul **/account/verify/:certificateNumber** avab tulemuse otse. See ei vaja sisselogimist ning näitab omanikku, rada, programmi, olekut, väljastus- ja aegumiskuupäeva või teatab, et numbrit ei leitud. See on kliendile, kes soovib tõendit, et partner on sertifitseeritud.

## Müügitugi

Müügitoe register aadressil **/account/partner/enablement** koondab jutupunktid ja juhendid Rediacci tutvustamiseks ja müümiseks: mis on Rediacc, lifti-ettekanne, põhivõimekused, esimese kohtumise juhend, vastuväidetega toimetulek, konkurentsipositsioon, lahendusevalija, toode ja teenused ning hinnastuse selgitus.

## Müügitoe leht

Juhend aadressil **/account/partner/enablement/:slug** näitab ühte neist teemadest täielikult, koos lingiga tagasi registrisse. Tundmatu slug näitab teadet, et lehte ei leitud.

## Kliendid

Klientide leht aadressil **/account/partner/customers** loetleb organisatsioonid, mida partner haldab, koos otsinguga ettevõtte või kontakti järgi. **Lisa klient** küsib ettevõtet, kontakti nime ja valikuliselt kontakti e-posti. Kliendi lisamine ei saada e-kirja: kontakt saab sisselogimislingi, kui esimene pakkumine väljastatakse. Klient kuulub ainult ühele partnerile ning puuduva kontakti e-posti saab loendis ühe korra lisada.

## Kliendi üksikasjad

Leht aadressil **/account/partner/customers/:id** näitab ühe kliendi kontaktandmeid ja hindamislitsentse. **Saada sisselogimislink** saadab kliendile e-postiga sisselogimislingi. **Väljasta hindamislitsents** loob hindamislitsentsi valitud arvuks päevadeks kuni maksimumini, ühe aktiivse litsentsiga kliendi kohta ja piiranguga samaaegsetele. Iga litsentsi saab alla laadida, kliendile uuesti e-postiga saata või tühistada, mis lõpetab kliendi ligipääsu. Klient näeb neid vahekaardil Prooviperioodid, mida kirjeldab [Tellimus ja litsentsid](/et/docs/subscription-licensing).

## Tehingud

Tehingute leht aadressil **/account/partner/deals** loetleb registreeritud tehingud numbri, kliendi, väärtuse, oleku ja kaitseaknaga, filtreeritavad oleku järgi ning otsitavad kliendi või numbri järgi. Tehingu registreerimine kaitseb partneri marginaali müügivõimaluse juures 90-päevase akna jooksul, kui tehing on kinnitatud.

## Tehingu registreerimine

Vorm aadressil **/account/partner/deals/new** esitab müügivõimaluse kinnitamiseks. See küsib olemasolevat või uut klienti (ettevõte ja domeen), väärtust ja valuutat, eeldatavat sulgemiskuupäeva, mis on vähemalt kindla arvu päevi tulevikus, ning kirjeldust. Pikendusi ei saa registreerida uute tehingutena.

## Tehingu üksikasjad

Leht aadressil **/account/partner/deals/:id** näitab tehingu kirjeldust, oleku ajajoont, kaitseakent ja seotud pakkumisi. Kuni tehing on kinnitatud ja kaitseaknas, kehtib registreeritud tehingu allahindlus sellega seotud pakkumistele. **Märgi võidetuks** ja **Märgi kaotatuks** salvestavad tulemuse, ning ainult kuni kaitseaken on veel avatud.

## Pakkumised

Pakkumiste leht aadressil **/account/partner/offers** loetleb kliendipakkumised pakkumisnumbri, oleku ja viimase uuendusega. **Uus pakkumine** küsib pakkumise nime ja klienti. Iga rea saab avada, dubleerida, pärast väljastamist arhiveerida või kustutada, kuni see on mustand.

## Pakkumiste koostaja

Koostaja aadressil **/account/partner/offers/:id** seadistab pakkumise jaotis jaotise haaval: seadistus, maht, funktsioonid, koolitus, tugi, migreerimine, taastamine, turvalisus, avamised ja allahindlus. Aadress `/account/partner/offers/:id/:section` avab kindla jaotise. Muudatused salvestuvad automaatselt ja allahindluse jaotises saab siduda registreeritud tehingu. **Väljasta pakkumine** külmutab hetktõmmise, annab pakkumisnumbri ja muudab pakkumise kirjutuskaitstuks.

## Pakkumise ettepanek

Ettepanek aadressil **/account/partner/offers/:id/proposal** on pakkumise kliendile suunatud kuva. **Laadi PDF alla** loob saadetava dokumendi ja **Tagasi koostajasse** viib tagasi koostajasse.
