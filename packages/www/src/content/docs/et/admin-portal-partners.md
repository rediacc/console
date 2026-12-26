---
title: Partnerite haldus
description: Kuidas juuradministraatorid haldavad partnereid, taotlusi, tehinguid, pakkumisi, sertifikaate, eksameid ja testlitsentse.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: et
sourceHash: "71e49d883362ae99"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partnerite haldus

Need ainult juurkasutajale mõeldud lehed jaotises **/account/admin** juhivad partnerprogrammi. Partneri poolt kirjeldab leht [Partnerportaal](/et/docs/partner-portal).

## Partnerid ja taotlused

| Leht | Tee | Kasutus |
|---|---|---|
| Partnerid | `/account/admin/partners` | Aktiivsete partnerite nimekiri koos ettevõtte, taseme ja liitumiskuupäevaga. Filtreeri taseme ja oleku järgi |
| Partneri üksikasjad | `/account/admin/partners/:id` | **Muuda taset**, peata ja aktiveeri uuesti, kiida heaks avalik kataloogikirje, kirjuta üle testlitsentside piirid, vastavuse kontrollnimekiri, liikmed, sertifikaadid ja tehingud |
| Taotlused | `/account/admin/partner-applications` | Liitumistaotluste järjekord. **Vaata üle** näitab üksikasju. **Kiida heaks** loob partnerorganisatsiooni ja saadab e-postiga sisselogimislingi. **Lükka tagasi** nõuab põhjust, mille taotleja näeb |

Kehtiv tase langeb tagasi tasemele Registreeritud, kui Hõbedal või kõrgemal puudub kaks kehtivat sertifikaati.

Partner jõuab kõrgemale astmele viimase 12 kuu tasutud tellimuste ja kehtivate sertifikaatidega. Loend ja partneri leht näitavad, kes on astme saavutanud ja kes on oma astme summast allpool. Otsustab inimene. Saavutatust kõrgem aste vajab põhjust ja madalam aste algab alles pärast edasimüüja lepingus ette nähtud etteteatamisaega. Partner saab e-kirja ja säilitab astme, kui jõuab enne seda päeva uuesti summani.

## Tehingud ja pakkumised

| Leht | Tee | Kasutus |
|---|---|---|
| Tehingud | `/account/admin/partner-deals` | Registreeritud tehingute järjekord. Domeen, mille on registreerinud rohkem kui üks partner, märgitakse konfliktiks. **Kiida heaks** käivitab 90-päevase kaitseakna. **Lükka tagasi** nõuab põhjust. Väljastatud pakkumine näitab oma loa olekut ja vajaduse korral nuppu **Anna käsitsi**. Kinnitamisest keeldutakse, kuni klienti hoiab teine registreering. |
| Pakkumised | `/account/admin/partner-quotes` | Väljastatud pakkumised partnerite lõikes koos kehtivuse ja olekuga. Kliendi hinda ja partneri marginaali ei näidata kunagi. Klient on nähtav ainult registreeritud tehingu korral. Filtreeri partneri ja selle järgi, kas litsents anti |
| Pakkumise üksikasjad | `/account/admin/partner-quotes/:id` | Mida partner tellib ja mida ta Rediaccile maksab, seotud tehing ja klient. Ilma registreeritud tehinguta avaneb kliendi nimi alles pärast põhjuse märkimist ja põhjus salvestatakse |

Pakkumise üksikasjade lehel **Registreeri makse ja anna litsents** uuendab kliendi tellimuse pakutud väljaandele, kui makse on saabunud. Andmist ei saa tagasi võtta ja aktiivne testlitsents asendatakse.

## Hinna sees olevad teenused

Pakkumise leht `/account/admin/partner-quotes/:id` loetleb pakkumise hinna sees olevad teenused. Rediacc osutab neid ise või lepib sertifitseeritud partneriga kokku kindla tasu:

1. Vasta partneri küsimusele või vali partner ja seejärel **Küsi sellelt partnerilt**. Teine pool peab nõustuma.
2. Kui klient on teenuse kirjalikult kinnitanud, vali **Klient kinnitas** ning märgi kuupäev ja koht, kus kinnitus on.
3. Kui partneri arve on pangas makstud, vali **Arve makstud** ning märgi kuupäev ja panga viitenumber. Portaal raha ei saada.

**Võta tagasi** lõpetab kokkuleppe, kui partner teenust ei osuta. Seejärel osutab teenuse Rediacc või küsitakse teiselt partnerilt. Küsimused, maksmata arved ja hilinenud teenused on lehe `/account/admin/partner-quotes` ülaosas.

## Sertifitseerimine

| Leht | Tee | Kasutus |
|---|---|---|
| Küsimuste pank | `/account/admin/question-bank` | Loo ja muuda eksamiküsimusi suuna, teema ja raskuse järgi, koos valikute, õige vastuse ja selgitusega. **Deaktiveeri** eemaldab küsimuse uutest eksamitest ja jätab varasemad katsed lahendatavaks |
| Sertifikaadid | `/account/admin/certificates` | Sertifikaadid partnerite lõikes, filtreeritavad partneri järgi. **Tühista** võtab sertifikaadi kohe ära |
| Kataloogiversioonid | `/account/admin/catalog-versions` | Avaldatud pakkumisekoostaja kataloogid. **Vaata** näitab versiooni. Uue avaldamiseks kleebi selle JSON, mida enne salvestamist valideeritakse |

## Testlitsentside järelevalve

Leht aadressil **/account/admin/evals** loetleb partnerite välja antud testlitsentse koos partneri, kliendi, paketi, väljaandmise ja aegumise kuupäevaga. Filtreeri oleku järgi ja nende litsentside järgi, mis aeguvad seitsme päeva jooksul. **Tühista** lõpetab testlitsentsi, peatab kliendi tellimuse ja vabastab ühe partneri testlitsentsi koha.

## Partnerprogrammi haldamine

Leht **/account/admin/partner-program** haldab soovitusprogrammi ja müügiagendi rolli. Sellel on vahekaardid tänaste juhtumite, partnerite, agentide, raha, seadete, lülitite ja lepingute jaoks. Iga osa on välja lülitatud, kuni operaator selle sisse lülitab, ja vahekaart ütleb, millist lülitit ta vajab.

## Tänane nimekiri

Vahekaart **Today** loetleb inimest ootavad juhtumid. Iga otsus vajab põhjendust, mida partner võib eitava vastuse korral lugeda. Tagasilükatud taotlejal saab lubada uuesti taotleda.

| Juhtum | Otsus |
|---|---|
| Soovib liituda | Ettevõte kinnitada või tagasi lükata |
| Esimene makse | Iga partneri ülevaatus enne esimest väljamakset |
| Agendikandidaat | Kutsuda intervjuule või tagasi lükata |
| Agendi aastavastused | Vastused vastu võtta või märkida, et neid ei võeta |
| Partneri peatamine | Peatada või jätta aktiivseks |
| Kinni peetud väljamakse | Vabastada või hoida edasi kinni |
| Küsimus väljavõtte kohta | Õigus on partneril või väljavõte on õige. Väljavõtte summa makstakse mõlemal juhul õigel ajal |
| Vastuväide arvele | Märkida, kellel oli õigus. Dokument ei ole enam arve, partner saadab oma arve ja summa makstakse ikkagi |
| Käibemaks ebaselge või ELi väikeettevõtja number | Selgitada puuduv asjaolu või kontrollida numbrit |
| Saldo alla nulli | Paluda partnerilt raha või võtta see hilisematest tasudest |
| Preemia soovituse eest | Anda või mitte, kui mõlemad kontod registreeriti samalt internetiaadressilt |
| Agent näitab klienti | Arvestada klient agendile või mitte. Kui klient on teisel partneril, küsida enne mõlemalt ja valida osa |
| Paus lõpeb peagi | Paus lõpetada või lasta sel esialgu jätkuda |
| Huvide konflikt | Rääkida partneriga, seejärel tasu lubada või raha kinni pidada |
| Elab peamiselt Rediaccist | Märkida, kas leping veel sobib. Partner ei kaota ühtegi tasu |
| Partneri kliendi makse või tagasimakse | Märkida, kas midagi on valesti. Muud iseenesest ei juhtu |
| Riigi nõue | Märkida tehtuks või lahendamata. Ükski makse ei oota selle taga |
| Kolimine või muutunud asjaolud | Võtta uued riigid ja vastused üle või jätta varasemad. Midagi ei lõpe iseenesest |
| Kelle pangakonto see on? | Luba maksed sellele kontole või küsi teist. Enne otsust sinna raha ei lähe |

## Programmi partnerid ja agendid

Vahekaart **Partners** loetleb partnerid koos rolli, staatuse, lepingu versiooni, tutvustuste ja veel maksmata tasudega ning näitab aktiivsete partnerite piirangut. Igal real on **Suspend**, **End the suspension**, **End the agreement** ja **A customer forgot the code**. Peatatud partneri link ei loe uusi kliente ning juba teenitud raha makstakse edasi. Peatamise lõpetamisel saab pausi ajal tehtud registreerimised arvesse kanda. Leping lõpeb etteteatamistähtaja järel, ka kirja või e-kirjaga saabunud teate puhul, või kohe mõjuval põhjusel. Unustatud kood arvestatakse registreerimise päevast, seega tasub enne kliendilt küsida, kes ta tõi. Peatamisel on pikim aeg ning juhtum vahekaardil **Today** küsib enne selle lõppu.

Vahekaart **Agents** näitab taotlusi ja vastuseid. Kaart näitab, mida kontrolliti: alates 10 töötajast ja ilma lahtiste punktideta jääb üks klõps, 3 kuni 9 töötajaga tulevad enne lahtised punktid. Alati otsustab inimene. **Invite** saadab kutse ainult siis, kui reserv katab lepingu lõppedes võimaliku kohustuse.

## Raha ja reserv

Vahekaart **Money** märgib makseid ega saada ühtegi. Kõigepealt tehakse ülekanne pangas, seejärel salvestab **Mark as paid** kuupäeva ja panga viite. Seal saab kuvada pangakonto ning iga vaatamine logitakse. Muutunud konto kontrollitakse partneriga varem teada telefoninumbri või aadressi kaudu. **Recorded by mistake** tühistab kande ainult siis, kui raha pangast ei lahkunud, ja mitte enam pärast hilisema väljavõtte väljastamist. **Correct an amount** ja **Count a customer of another region for a partner** lisavad rea partneri järgmisele väljavõttele. Vahekaart loetleb ka tasutud arved, millel puudub tasu arvutamiseks mõni andmeväli, ning sõbra kutsumise preemiad, mida saab tagasi võtta. Agentide reserv näitab kõrvale pandud, vajalikku ja vaba summat ning kanne tehakse pärast raha liigutamist. Kliendi ID abil näitab vahekaart ka selle kliendi soovituslinki. Tingimuste rikkumise korral saab lingi välja lülitada ja hiljem uuesti sisse lülitada. Otsustatud juhtumi saab märkida vaidlusaluseks ja siis hoitakse seda alles, kuni märge eemaldatakse.

Summa eurodes on väljavõttel olev summa selle Euroopa Keskpanga kursiga. Kurssi loetakse iga päev ja puuduva saab käsitsi sisestada. **Hold** peab väljamakse kinni ja partner loeb põhjust. Vahekaart näitab ka raha, mille tagasimaksmist on partneritelt palutud, ning tasusid välismaa partneritele käibedeklaratsiooni jaoks. Tagasimakse kliendile märgitakse [arvete lehel](/et/docs/admin-portal#invoices) ja tasu muutub ise.

Väljamaksed lähevad ainult kontole, mis on partneri enda või tema ettevõtte nimel. Kui omanik ei ole ükski nimi, mida teame, ootavad väljamaksed, kuni otsustate juhtumi **Kelle pangakonto see on?** vahekaardil **Täna**. Varasemat kontot, kuhu on juba makstud, saab edasi kasutada. Sama konto kahel partneril avab samuti juhtumi ja kumbki neist ei saa teisest teada. Esimene makse uuele kontole ootab kuni seitse päeva, kõige kauem maksetähtpäevani, kuid alati vähemalt kaks päeva pärast muudatust, ja nõuab kõnet partnerile, mis pannakse vahekaardil kirja. Seni uut kontot ei näidata.

## Programmi seaded

Vahekaart **Settings** laadib esmalt kirjalike tingimuste põhjal versiooni 1. Riigid, mille reeglid on läbi loetud, on selles avatud, igaüks oma tingimustega. Iga hilisem muudatus on uus versioon, mis jõustub kohe või hilisemal kuupäeval, ja ajalugu säilitab vanemad. Juba teenitud summad ei muutu. Riik avatakse pärast selle reeglite lugemist ametlikust tekstist, märkides kuupäeva, lugeja, lingi ja liituda võivad isikud. Partnerile jäävad tema allkirjastatud lepinguversiooniga kaasnevad seaded. Uued summad või tähtajad jõuavad partneriteni ainult uue lepinguga ning vahekaart **Agreements** hoiatab, kuni seaded ja avaldatud tekst erinevad.

## Lülitid

Enne sisselülitamist näidatakse, mis peab olema valmis. Väljalülitamine mõjub kohe ega kustuta midagi. Siin saab ka edetabeli peatada. Sama vahekaardi ajalugu näitab, kes mille sisse või välja lülitas. Kui edetabel on sees, loetleb vahekaart ka nimed, mida partnerid lubasid näidata. **Take back** eemaldab nime kohe, näiteks kui see kuulub teisele ettevõttele. Partner loeb põhjust, on kirjas kui „Partner“ ja saab valida teise nime.

| Lüliti | Mida see avab |
|---|---|
| Joining | Soovituspartneri taotlused |
| Signing | Lepingute allkirjastamine |
| Sales agents | Agentide taotlused, kutsed ja lepingud |
| Reseller agreement | Lepingu, mida edasimüüjad portaalis loevad ja allkirjastavad |
| Calculators | Tasukalkulaator |
| Recording earnings | Tasud, mis märgitakse kliendi makse korral |
| Payouts | Väljavõtted ja väljamaksed |
| Invite a friend | Soovita ja teeni klientidele |
| Interviews | Agentide intervjuud |
| Leaderboard | Partnerite võrdlus |
| Partner chat | Tehisaru vestlus partneritele |

## Lepingud

Vahekaart **Agreements** lisab teksti mustandina ja avaldab selle pärast läbilugemist. Avaldatud teksti ei muudeta kunagi ning uus versioon võib nõuda uut allkirja. Soovituslepingud allkirjastatakse Rediacci nimel automaatselt. Agendilepingud allkirjastatakse käsitsi pärast agenti. Allkirjastatud faile saab alla laadida ja välise allkirjateenuse koopia saab talletada. Mustand võtab seadete versiooni summad ja tähtajad oma lisasse. Igal versioonil on inglis- ja saksakeelne tekst samade nummerdatud jaotistega ning allkirjastatud PDF sisaldab mõlemat. Kehtib ingliskeelne tekst ja partner võib tugineda saksakeelsele seal, kus see on talle soodsam.

## Agentide intervjuud

Leht **/account/admin/partner-program/interviews** loetleb intervjuud koos kandidaadi, kuupäeva, vestluse või kirjaliku vormi ja olekuga. Üksikasjade vaade näitab vastuseid iga küsimuse all koos tsitaatidega, vastamata küsimusi ja kogu vestlust. Tehisaru ainult sorteerib sõnu ega anna punkte. Inimene kinnitab või lükkab tagasi põhjendusega, mida kandidaat näeb.

## Seotud

- [Haldusportaal](/et/docs/admin-portal)
- [Partnerportaal](/et/docs/partner-portal)
