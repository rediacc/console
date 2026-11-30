---
title: Haldusportaal
description: Milleks Rediacci haldusportaali iga leht on, alates juhtpaneelist ja tellimustest kuni partnerite, hinnapakkumiste ja küsimuste panganduseni.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: et
sourceHash: "bc5fd4d3fe00da96"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Haldusportaal

Haldusportaal on veebiportaali ainult root-kasutajale mõeldud osa, aadressi **/account/admin** all. See on kontoserveri haldajale: hallatud teenuse puhul Rediacc ise, kohapealse paigalduse puhul selle root, mis pakub samu lehti. Kliendid ja partnerid seda kunagi ei näe.

Iga allolev jaotis on üks leht, koos selle eesmärgi ja peamiste toimingutega. Delegeerimissertifikaatidel, kohapealsetel sertifikaatidel, turvaintsidentidel, konfiguratsioonisalve haldusel ja versioonipoliitikal on oma dokumentatsioon: vaata [Litsentsiahelad ja delegeerimine](/et/docs/license-chain), [Kohapealne paigaldus](/et/docs/on-premise), [Turvaintsidentidele reageerimine](/et/docs/security-incident-response), [Konfiguratsioonisalv](/et/docs/config-storage) ja [Väljalaskekanalid](/et/docs/release-channels).

## Halduse juhtpaneel

Juhtpaneel aadressil **/account/admin** annab paigalduse seisu ühe pilguga: klientide, tellimuste ja masinate koguarv, disainipartnerid, tellimused paketi ja oleku kaupa ning kõige hilisemad masinate aktiveerimised. See on esimene peatus, kui kontrollida, kas teenus on terve.

## Tegevus

Tegevuse leht aadressil **/account/admin/activity** on kogu paigalduse sündmuste logi. Filtrid kitsendavad seda kategooria, tüübi, kliendi ID ja tellimuse ID järgi. Iga rida näitab klienti, tellimust, tegutsejat ja allikat ning **Vaata üksikasju** avab täieliku sündmuse. See vastab küsimusele, kes mida ja millal tegi.

## Tellimused

Tellimuste leht aadressil **/account/admin/subscriptions** loetleb iga tellimuse koos kliendi, organisatsiooni, paketi, oleku, masinate arvu ja aegumisega. Otsi e-posti või ID järgi ning filtreeri paketi ja oleku järgi. **Vaata** avab tellimuse, **Loo uus** alustab käsitsi tellimust ning tellimuse saab loendist kustutada.

## Tellimuse loomine

Vorm aadressil **/account/admin/subscriptions/new** väljastab tellimuse käsitsi, tehingute jaoks, mis on suletud väljaspool iseteenindusega ostuvormi. See küsib kliendi e-posti või ID-d, tüüpi (tellimus, prooviperiood või ajatu), aktiveerimiste maksimumi ja valikulist aegumist.

## Tellimuse üksikasjad

Leht aadressil **/account/admin/subscriptions/:id** näitab ühte tellimust: paketi teave, funktsioonid ja ressursipiirangud, igakuised hoidlalitsentside väljastamise loendurid ning aktiveeritud masinad nende viimase sidumisega. **Muuda** muudab piiranguid ja **Kustuta** eemaldab tellimuse.

## Kliendi üksikasjad

Leht aadressil **/account/admin/customers/:id** näitab kliendi registreerimisandmeid, rolli ja tellimusi. Samuti katab see kaht tugitoimingut. **Ava konto lukustus** kustutab sisselogimise lukustuse ning konsooli auditi säte teeb kliendi auditiajaloo nähtavaks valitud kuupäevast alates, olenemata paketist.

## Tehisintellekti krediit

Leht aadressil **/account/admin/ai-credits** juhib teenust Rediacc AI. Globaalne lüliti peatab või jätkab tehisintellekti kõigile organisatsioonidele. Organisatsiooni kohta näitab leht jääki, **Blokeeri tehisintellekt** ja **Eemalda tehisintellekti blokeering** juhivad ligipääsu ning **Anna krediiti** lisab partii summa, makseviite ja kuudes aegumisega. Partii saab tagasi maksta.

## Arved

Leht aadressil **/account/admin/invoices** arhiveerib kõigi klientide arved. Kogusummad näitavad arvete arvu, tasutud arveid ja tulu. Otsi arve numbri järgi, filtreeri oleku järgi (tasutud, avatud, tühistatud või sissenõudmatu) ning **Loo PDF uuesti** ehitab arve dokumendi uuesti.

## Kontakti ülevaade

Leht aadressil **/account/admin/contact** loeb kontaktivormi saadetisi: kokku, viimased seitse päeva ja jaotus teema järgi. See on kokkuvõte saadetiste loendi kohal.

## Kontakti saadetised

Leht aadressil **/account/admin/contact/submissions** loetleb iga veebisaidi kontaktivormi sõnumi nime, teema, allika ja keelega. Filtrid katavad olekut (uus, loetud, vastatud, arhiveeritud) ja teemat ning saadetisele saab määrata oleku või selle kustutada.

## Tagasiside ülevaade

Leht aadressil **/account/admin/feedback** võtab kokku käsuga `rdc feedback` saadetud aruanded: eristuvate sõrmejälgede arv ja esinemiste koguarv, koos lingiga aruannetele.

## Tagasiside aruanded

Leht aadressil **/account/admin/feedback/reports** loetleb aruanded sõrmejälje järgi rühmitatult, koos käsu, vea, esinemiste, teavitajate, organisatsioonide, versioonide ning esimese ja viimase nägemisega. Rühma olekut muudetakse siin ja parandatud rühm salvestab versiooni, mis selle parandas.

## Uudiskiri

Leht aadressil **/account/admin/newsletter** annab aru uudiskirja kasvust: tellijad allika järgi, konversioonimäär ja tasuta ressursside allalaadimised.

## Uudiskirja tellijad

Leht aadressil **/account/admin/newsletter/subscribers** loetleb tellijad allika, keele ja olekuga (ootel, kinnitatud või tellimusest loobunud). Filtreeri oleku või allika järgi ning kustuta tellija.

## Tasuta ressursid

Leht aadressil **/account/admin/newsletter/lead-magnets** loetleb veebisaidi suletud ressursside allalaadimised koos ressursi ja kuupäevaga.

## Root API märgendid

Leht aadressil **/account/admin/root-tokens** loob root-ulatusega märgendeid, mis lasevad agendil tegutseda root-kasutajana ühelt seotud IP-lt, TOTP seansi taga. Märgendil on nimi ja aegumine päevades. Saladus kuvatakse loomisel üks kord ning aktiivsete märgendite piirang tähendab, et enne uue loomist tuleb üks tühistada. Tabel näitab seotud IP-d, viimast kasutust ja aegumist ning **Tühista** lõpetab märgendi.

## Partnerid

Leht aadressil **/account/admin/partners** on aktiivsete partnerite nimekiri koos ettevõtte, taseme ja liitumiskuupäevaga, filtreeritav taseme ja oleku järgi. Rea avamine viib partneri üksikasjadeni.

## Partneri üksikasjad

Leht aadressil **/account/admin/partners/:id** haldab ühte partnerit. **Uuenda taset** annab taseme ning kehtiv tase langeb tagasi väärtusele Registered, kui Silveril või kõrgemal pole kahte kehtivat sertifikaati. Lehel on ka peatamine ja taasaktiveerimine, avalikku kataloogi kirje kinnitamine, hindamislitsentsi piirangute erandid, vastavuskontrolli nimekiri, liikmed, sertifikaadid (koos tühistamisega) ja tehingud.

## Partnerite taotlused

Leht aadressil **/account/admin/partner-applications** on programmiga liitumise taotluste järjekord. **Vaata üle** näitab taotleja andmeid. **Kinnita** loob partnerorganisatsiooni ja saadab taotlejale e-postiga sisselogimislingi ning **Lükka tagasi** nõuab põhjust, mille taotleja näeb.

## Partnerite tehingud

Leht aadressil **/account/admin/partner-deals** on registreeritud tehingute järjekord. Domeen, mille on registreerinud mitu partnerit, märgitakse konfliktiks. **Kinnita** käivitab 90-päevase kaitseakna, **Lükka tagasi** nõuab põhjust ning väljastatud hinnapakkumine näitab oma andmise olekut, vajaduse korral koos valikuga **Anna käsitsi**.

## Partnerite hinnapakkumised

Leht aadressil **/account/admin/partner-quotes** loetleb kõigi partnerite väljastatud hinnapakkumised kliendi, lepingu kogumaksumuse, marginaali ja kehtivusega, filtreeritavad partneri järgi ja selle järgi, kas litsents anti.

## Partneri hinnapakkumise üksikasjad

Leht aadressil **/account/admin/partner-quotes/:id** näitab ettepaneku kokkuvõtet, partneri majandust, seotud tehingut ja klienti. **Registreeri makse ja anna litsents** uuendab kliendi tellimuse pakutud väljaandele, kui makse on laekunud. Andmist ei saa tagasi võtta ja aktiivne hindamislitsents asendatakse.

## Küsimuste pank

Leht aadressil **/account/admin/question-bank** haldab sertifitseerimiseksami küsimusi raja, teema ja raskuse järgi. Küsimusi luuakse ja muudetakse koos valikute, õige vastuse ja selgitusega. **Deaktiveeri** eemaldab küsimuse uutest eksamitest seda kustutamata, nii et varasemad katsed jäävad kuvatavaks.

## Partnerite sertifikaadid

Leht aadressil **/account/admin/certificates** loetleb kõigi partnerite sertifikaadid, filtreeritavad partneri järgi. **Tühista** võtab sertifikaadi omanikult kohe ära.

## Kataloogi versioonid

Leht aadressil **/account/admin/catalog-versions** loetleb avaldatud pakkumiste koostaja kataloogid. **Vaata** näitab versiooni sisu ning uus kataloog avaldatakse selle JSON-i kleepimisega, mida enne salvestamist valideeritakse.

## Hindamislitsentside järelevalve

Leht aadressil **/account/admin/evals** teeb järelevalvet partnerite väljastatud hindamislitsentside üle, koos partneri, kliendi, paketi ning väljastus- ja aegumiskuupäevaga. Filtrid katavad olekut ja litsentse, mis aeguvad seitsme päeva jooksul. **Tühista** lõpetab hindamise, peatab kliendi prooviperioodi tellimuse ja vabastab ühe partneri hindamiskoha.

## Nimemuutuse taotlused

Leht aadressil **/account/admin/name-changes** vaatab üle liikmete taotletud kuvatava nime muudatused. **Kinnita** uuendab nime kohe ja **Lükka tagasi** nõuab märkust, mis selgitab põhjust.
