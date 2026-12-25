---
title: Partnerportaal
description: Edasimüüjast partnerite lehed, soovitusprogramm, müügiagendi ala, teenistus ja edetabel.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: et
sourceHash: "4b54a5a125460a9c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partnerportaal

Partnerportaal on veebiportaali osa Rediacci partnerprogrammi liikmetele, aadressil **/account/partner**. See katab programmiga liitumise, sertifitseerimise, klientide ja testlitsentside haldamise ning tehingute registreerimise ja pakkumiste koostamise. Inimene, kes kuulub nii programmi kui tavakontosse, valib sisselogimisel ühe ja saab külgribalt vahetada. Programmist väljaspool olev konto näeb teadet, et partnerligipääs on vajalik. Kliente, tehinguid ja pakkumisi kirjeldab [Partneri kliendid, tehingud ja pakkumised](/et/docs/partner-portal-customers).

Soovitusprogrammil ja müügiagendi rollil on omad lehed aadressil **/account/partner-program**, mida kirjeldatakse alates peatükist [Soovitusprogrammiga liitumine](#join-the-referral-program). Need lehed ilmuvad, kui programm on avatud.

## Programmiga liitumine

1. Ava kutse e-kirjas olev link. See viib aadressile **/account/partner/invite/accept**.
2. Link liidab partnerorganisatsiooniga ja jätkab portaali.

Link ilma tokenita, aegunud link või juba kasutatud link näitab selgitust. Partneri administraator saab saata uue kutse. See kutse kuulub edasimüüjate programmi. Soovitusprogrammiga liitutakse portaalis endas.

## Töölaud, meeskond ja profiil

| Leht | Tee | Kasutus |
|---|---|---|
| Töölaud | `/account/partner` | Taseme edenemine koos järgmise taseme nõuetega, hoiatus, kui sertifikaadid aeguvad 30 päeva jooksul, hiljutised tehingud, saavutused ja harjutusseeria |
| Meeskond | `/account/partner/team` | Liikmed ja ootel kutsed. Partneri administraatorid saavad **Kutsu liige** töö e-posti järgi, **Eemalda** liikme ja **Tühista** kutse. Teised liikmed näevad ainult loendit |
| Avalik profiil | `/account/partner/profile` | Kirje avalikus kataloogis Find a partner. Kirjele lisamine on vabatahtlik. Väljad on kuvatav nimi, kirjeldus, logo URL, riigid, keeled ja teenused. **Salvesta kirje** salvestab need |
| Leping | `/account/partner/agreement` | Edasimüüja leping inglise ja saksa keeles, mida saab lugeda, allkirjastada ja alla laadida. Leht ilmub siis, kui Rediacc on selle avanud. Allkirjastada saab ainult organisatsiooni omanik või administraator ja ilma allkirjata ei lõpe midagi |

Administraator kiidab iga kirje heaks ja mis tahes avaliku välja muutmine saadab selle tagasi heakskiitmisele. Muuta saab ainult partneri administraator.

## Sertifitseerimine

1. Ava **/account/partner/study**. Kolm rada (müük, tehniline ja klasterdamine) on moodulite jadad.
2. Ava moodul. Selle õppetükis on interaktiivsed tegevused ja **Märgi lõpetatuks** avaneb pärast iga tegevuse proovimist.
3. Kui raja moodulid on tehtud, on järgmiseks sammuks **Soorita eksam**.
4. Ava **/account/partner/exam/:track** ja vali **Alusta eksamit**. Eksamil on 20 küsimust 30 minutiga. **Esita eksam** hindab selle.
5. Tulemus 10 või rohkem läbib ja väljastab standardsertifikaadi. Tulemus 17 või rohkem väljastab Pro sertifikaadi. Möödalaskmise järel soovitab tulemuse vaade mooduleid, mida üle vaadata.

Päevane harjutus aadressil **/account/partner/drill** on viis küsimust päevas ilma taimerita. Vale vastus ei maksa midagi, iga vastus näitab selgitust ja kokkuvõte näitab praegust ja pikimat seeriat.

## Sertifikaadid

Leht aadressil **/account/partner/certificates** loetleb sertifikaadid numbri, omaniku, raja, kuupäevade ja olekuga. **Laadi PDF alla** salvestab ühe ja **Kopeeri kinnituslink** annab lingi, mille igaüks saab avada. Uuendamise kuupäevad juhivad töölaua hoiatusi.

Avalik leht aadressil **/account/verify** kontrollib sertifikaadi numbrit ja **/account/verify/:certificateNumber** avab tulemuse otse. Sisselogimist pole vaja. See näitab omanikku, rada, programmi, olekut ja kuupäevi või ütleb, et numbrit ei leitud.

## Müügitugi

Register aadressil **/account/partner/enablement** koondab jutupunktid ja juhendid: mis on Rediacc, lift-pitch, põhivõimekused, esimese kohtumise juhend, vastuväidete käsitlemine, konkurentsipositsioneerimine, lahenduse valija, toode versus teenused ja hinnaselgitaja. Iga teema avaneb aadressil **/account/partner/enablement/:slug**.

## Soovitusprogrammiga liitumine

Kui programm on avatud, saab organisatsioon lehel **/account/partner-program/join** soovituspartneriks. Taotleda saab ainult organisatsiooni omanik või administraator. Leht juhatab läbi viis sammu:

1. **Riik**: kus ettevõte on registreeritud ja millisest riigist partneri tööd peamiselt tehakse, ning ettevõtluse liik, füüsilisest isikust ettevõtja või äriühing. Mõlemad riigid peavad olema avatud. Leht ütleb, kui üks seda ei ole, ja siis ei salvestata midagi. Mõni riik nõuab kinnitust või registrinumbrit. Leht näitab, mis seal kehtib, ja vastused saavad lepingu osaks.
2. **Ettevõte**: nimi, veebileht ja käibemaksu- või registrikood.
3. `Mida sa teenid`: tasutabel, boonus, ülempiir ja reeglid ühel lehel kehtivate summadega.
4. **Reeglid**: viis lühikest küsimust, mida saab korrata nii palju kui vaja.
5. **Leping**: nimi, ametikoht ja allkirjaõiguse kinnitus. Portaal võib enne küsida isikutuvastust.

Lepingul on inglis- ja saksakeelne tekst ning lüliti näitab üht või teist. Mõlemad allkirjastatakse koos ja on ühes PDF-is. Kehtib ingliskeelne tekst. Kus saksakeelne tekst on partnerile soodsam, võib partner sellele tugineda. Allkirja kõrval on üks küsimus, mis ei kuulu lepingusse: kas [edetabel](#leaderboard-and-leaving-it) võib nime näidata. Midagi pole ette valitud ning allkirjastada saab nii jah- kui ka ei-vastusega.

Taotlus võib jääda ootele, näiteks inimese läbivaatust, vaba partnerikohta või käibemaksukoodi kontrolli. Leht näitab põhjust ja järgmist sammu. Tagasilükatud taotluse juures on näha, mida läbivaataja kirjutas ja millal saab uuesti taotleda. Pärast allkirjastamist näitab tervitusleht isiklikku linki ja koodi ning pakub allkirjastatud lepingut. Partner, kelle leping on lõppenud, saab avalehelt uuesti liituda. Kontrollid tehakse uuesti ning kui Rediacc lõpetas eelmise lepingu või varasem ajalugu vajab vaatamist, otsustab esmalt inimene.

## Soovituspartneri avaleht ja link

Leht **/account/partner-program** on soovituspartneri avaleht. See näitab isiklikku linki ja koodi koos kopeerimisnuppudega ning valmis sõnumit, mis ütleb avalikult, et saatjale makstakse. Partner ütleb seda kõikjal, kus linki või koodi jagab, ning ei saada küsimata turunduskirju ega tee külmi kõnesid. Seda lehte näevad ainult organisatsiooni omanik või administraator. Tasud, etteteatamistähtaeg ja väljamaksereeglid tulenevad allkirjastatud lepingu versioonist, seega uued summad kehtivad partnerile alles pärast uut allkirja. Riba lehel palub selle allkirja ning allkirjastatud koopiad saab siit alla laadida.

Ettevõte läheb arvesse, kui ta registreerub lingi kaudu või sisestab koodi oma tellimuse lehel. Koodi võetakse vastu seal näidatud tähtaja jooksul, mida arvestatakse selle ettevõtte esimesest registreerimisest, ja ainult enne ettevõtte esimest makset. Ettevõte loetakse üheks kliendiks ka mitme konto korral, näiteks sama omaniku, ettevõtte e-posti domeeni või käibemaksukoodi puhul. Kui kaks partnerit tutvustavad sama ettevõtet, loeb varasem tutvustus. Klient näeb teadet, mis nimetab partnerit. Tutvustuste loend näitab staatust ja seni teenitud tasu, ilma kliendi eraandmeteta.

| Staatus | Tähendus |
|---|---|
| Registreerunud | Kliendil on konto. Midagi pole veel teenitud |
| Ostnud | Tellimus on olemas. Tasu järgneb maksele |
| Maksab | Klient maksab osade kaupa ja tasu kasvab iga maksega |
| Makstud | Klient on maksnud |
| Ei lähe arvesse | Tasu pole. Rida näitab põhjust, näiteks et teine partner jõudis enne |

Peatatud või lõpetatud partnerikonto säilitab loendi ja leht selgitab, mida see lingi jaoks tähendab.

Mõni tutvustus ei saa tasu tuua, sest partneril on kohustus ka kliendi ees. Seepärast esitab leht enne esimest makset mõne küsimuse, näiteks kas partner otsustab kliendi juures ostu üle või nõustab klienti tasu eest. Jah-vastus ei ole süüdistus. Inimene vaatab selle läbi ja räägib partneriga. Kui midagi muutub, saab uuesti vastata. Kord aastas küsib leht ka, kas suurem osa äritulust tuleb Rediaccilt. Selle vastuse pärast ei kao ükski tasu.

## Teenistus ja väljavõtted

Leht **/account/partner-program/earnings** näitab teenitud summat, järgmisele väljavõttele minevat, edasi kantud ja väljamakstud summat ning järgmise väljavõtte kuupäeva. Väljavõtteid on üks iga kuu kohta ja raha tuleb hiljemalt järgmise kuu viimasel päeval. Iga väljavõtet saab vaadata või PDF-ina alla laadida ning parandus on seal koos põhjusega.

Tasud arvutatakse USA dollarites ja makstakse eurodes. Väljavõte kasutab Euroopa Keskpanga viimast kurssi enne väljavõtte päeva. Pärast seda summa eurodes enam ei muutu.

Soovituspartneril kantakse lehel nimetatud väikseimast väljamaksest väiksem summa edasi ega lähe kaduma. See makstakse välja vähemalt kord aastas koos detsembri väljavõttega või järgmise väljavõttega, kui partner seda lehel palub. Müügiagendil väikseimat summat ei ole.

Kui klient saab raha tagasi, võib soovituspartneri tasu väheneda. Ühe kliendi eest ei ole see kunagi suurem kui kindel osa rahast, mis Rediaccile jääb. Leping nimetab selle osa ning väike tagasimakse ei muuda sageli midagi. Väljavõte näitab, kui palju saadi, tagastati ja alles jäi ning kui suur saab tasu siis kõige rohkem olla. Müügiagendi vahendustasu väheneb ainult siis, kui tagasimakse põhjus ei olnud Rediaccis.

Iga väljavõte on ühtlasi arve, kui partner ei vali **Soovin saata oma arved**. Alates järgmisest väljavõttest saadab partner siis arve PDF-ina aadressile contact@rediacc.com ja sisestab selle numbri väljavõtte lehel. Makse ootab seda numbrit.

**Midagi on valesti** väljavõttel saadab inimesele lühikese sõnumi kuni seal näidatud kuupäevani, ka pärast maksmist. See ei peata väljavõtte summa maksmist. Vastust ootab ainult see osa, mille kohta küsiti.

**Esitan arvele vastuväite** on midagi muud ja vale summa puhul seda vaja ei ole. Seadus lubab partneril väljavõttele kui arvele vastu vaielda. Siis ei ole dokument enam kohe arve ja lehel seda tagasi võtta ei saa. Summa makstakse ikkagi. Partner koostab oma arve ja sisestab selle numbri väljavõtte lehel.

## Maksu- ja väljamakseandmed

Teenistuse lehe kaardil on juriidiline nimi, aadress ja riik, käibemaksukood või maksukohustuslase number, kas lisatakse käibemaksu, konto omanik, IBAN ja soovi korral BIC. Väljamakseks peavad andmed olema täielikud. Salvestamisel küsitakse isikutuvastust. Seejärel on näha ainult maksunumbri ja IBAN-i neli viimast märki ning tühjaks jäetud väli säilitab salvestatud väärtuse. Iga pangakonto või konto omaniku muutmine saadab e-kirja ka organisatsiooni omanikele ja administraatoritele.

Pangakonto peab olema partneri enda või tema ettevõtte nimel. Kellegi teise nimel oleva konto vaatab kõigepealt üle Rediacci töötaja ja partner saab e-kirja. Raha jääb partnerile. Esimene makse uuele kontole ootab vähemalt kaks ja kõige rohkem seitse päeva ning enne seda helistab Rediacc partnerile. See kaitseb partneri raha.

## Kalkulaator

Leht **/account/partner-program/calculator** näitab, mida tellimus toob. Sisestatakse pakett, litsentside arv, igakuine või aastane arveldus ja soovi korral allahindlus. Tulemus näitab esimese aasta hinda, tasu ja suurimat summat, mida tellimus saab tuua. Soovituspartner näeb ka boonusastmeid. Kahe rolliga partner valib, kumba näidata. Edasimüüjad arvutavad oma pakkumised pakkumiste koostajas. Allkirjastanud partner näeb allkirjastatud versiooni summasid. Tutvustatud kliendi suure tellimuse müüb Rediacc otse ja see toob suurima tasu, kui edasimüüja pole seda klienti varem registreerinud.

## Müügiagendid

Müügiagendiks saadakse kutsega. Leht **/account/partner-program/agent** näitab käesolevat sammu:

1. **Taotlemine**: töötajate arv ja kus seda näha saab, tee sisse (soovituspartner, kelle kliendid on maksnud, või väljakujunenud ettevõte), kaks riiki oma küsimustega, ettevõtte andmed, mõned küsimused kogemuse kohta ja soovitajad. Agendid on ettevõtted, kus on vähemalt 3 töötajat. Väiksem ettevõte näeb teed soovitusprogrammi ja midagi ei salvestata. Iga taotlust loeb inimene.
2. [Intervjuu](#agent-interview) läbimine.
3. Kutse vastuvõtmine näidatud kuupäevaks, lugedes ja allkirjastades lepingu. Seejärel allkirjastab Rediacc ja PDF-i saab alla laadida. Kaks keelt ja küsimus nime kohta toimivad nagu [soovitusprogrammis](#join-the-referral-program).

Aktiivne agent näeb kaarti isikliku lingi ja koodiga, teenistust, linke väljavõtetele ja kalkulaatorile, oma kliente, materjali, mis tuleb enne klientidega suhtlemist läbi lugeda, ja lepingut. Allkirjastatud koopiad saab alla laadida. Kord aastas kinnitab lühike deklaratsioon, et töö on endiselt sõltumatu. Lepingu uus versioon näidatakse lugemiseks ja allkirjastamiseks.

Mõnikord tuleb klient agendi töö kaudu, kuid ilma lingi või koodita, või osalesid ka teised. Agent saab sellest kliendist samal lehel teada anda, ka pärast lepingu lõppu. Küsitakse nime, konto e-posti aadressi, esimese kontakti päeva ja seda, mida agent tegi. Enne teate saatmist ütleb agent sellest kliendi kontaktisikule. Otsustab inimene ja nimetab põhjuse. Kui klient on teisel partneril, võib agent saada osa.

## Agendi intervjuu

Leht **/account/partner-program/interview** on kutsutud kandidaadile ja agendi leht viitab sellele. Tervitusleht selgitab, mis toimub, ja enne esimest küsimust on nõusolekutekst. Vastata saab suuliselt või kirjalikult. Mõlemal viisil on samad küsimused ja need loevad võrdselt.

Vestluses räägib kandidaadiga tehisaru, mitte inimene. Kõigepealt kontrollitakse mikrofoni ning vestluse saab igal hetkel peatada ja jätkata kirjalikult. Kirjalik mustand salvestub kirjutamise ajal ja saadetud vastuseid muuta ei saa.

Vastused loeb läbi ja otsustab inimene. Punktisummat pole. Vastused säilitatakse tekstina lehel näidatud kuupäevani, heli ei säilitata. Samal lehel saab neid alla laadida või kustutada. Kui taotluse üle pole veel otsustatud, läheb see tagasi inimese kätte, kes võib kandidaadi uuele intervjuule kutsuda. Pärast vestlust saab kandidaat kirja pandud teksti lugeda ja kuni otsuseni märkida, mis selles valesti on.

## Lõpetamisest teatamine

Allkirjastatud lepingu võib lõpetada kumbki pool. Omanik või administraator esitab teate portaalis nupuga **Esita ülesütlemisteade** soovituspartneri avalehel või agendi lehel. Portaal näitab esmalt lõppkuupäeva ja võib küsida isikutuvastust. Kirja või e-kirjaga antud teade kehtib samuti ning Rediacci töötaja registreerib selle. Lõppkuupäevani läheb kõik edasi nagu seni. Etteteatamistähtaeg ja lõpetamisejärgsed reeglid on lepingus, mis jääb PDF-ina kättesaadavaks. Ise teate esitanud müügiagent võib lepingu lõpus ühest maksest ilma jääda, seega tasub see punkt enne läbi lugeda.

Pärast lõppu ei loe link ega kood uusi kliente, tutvustuste loend jääb nähtavaks ja teenitud tasud säilivad. Hiljem saab tagasi tulla ning mõnikord otsustab esmalt inimene.

Kontot ei saa sulgeda, kuni kehtib leping, raha on maksmata või tutvustatud klient võib veel tasu tuua. Pärast soovituslepingu lõppu võib omanik need tasud ära oodata või neist loobuda ja konto kohe sulgeda. Loobumist ei saa tagasi võtta. Müügiagendi vahendustasust loobuda ei saa, seega jääb see konto avatuks, kuni vahendustasu enam tekkida ei saa.

## Edetabel ja sealt lahkumine

Leht **/account/partner-program/leaderboard** näitab isiklikku edenemist ja märke. Kui osaleb piisavalt partnereid, lisandub võrdlus, seejärel ühised verstapostid ja hiljem kümme esimest partnerit, igaüks koos klientide vahemikuga. Nimi ilmub ainult siis, kui partner ütles jah. Kõik teised on kirjas kui „Partner“. See loend algab alles pärast etteteatamist koos eelvaatega. Raha ega seda, kes kliendid on, leht ei näita.

Nime kohta küsitakse allkirjastamisel. Partner valib näidatava nime ja see võib ettevõtte nimest erineda. Vastust saab sellel lehel igal ajal ühe klõpsuga muuta ning see ei muuda midagi lepingus ega tasus. Rediacci töötaja võib nime tagasi võtta, näiteks kui see kuulub teisele ettevõttele. Leht näitab siis põhjust ja partner saab valida teise nime.

**Lahku edetabelist** eemaldab partneri teiste vaatest kohe ja igal ajal. Leping ja tasud jäävad samaks ning **Tule tagasi** toob tagasi.

## Partnerite vestlus

Lehel **/account/partner-program/chat** vastab tehisaru toote ja partnerprogrammi küsimustele avaliku dokumentatsiooni ja müügijuhiste põhjal ning viitab allikatele. See võib eksida, seega tasub lingitud lehti kontrollida. Küsimused toimivad kõige paremini inglise keeles. Klientide nimed ja saladused vestlusesse ei kuulu ning leht selgitab, kuidas teksti käsitletakse. Vestlus on mõeldud aktiivsetele partneritele.

## Soovita ja teeni

Leht **/account/refer** on äriklientidele. Aktiivne partner jagab selle asemel oma partnerilinki. Seda kirjeldatakse lehel [Tellimus ja litsentsimine](/et/docs/subscription-licensing#refer-and-earn).

## Seotud

- [Partneri kliendid, tehingud ja pakkumised](/et/docs/partner-portal-customers)
- [Partnerite haldus](/et/docs/admin-portal-partners)
- [Tellimus ja litsentsid](/et/docs/subscription-licensing)
