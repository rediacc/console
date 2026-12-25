---
title: Haldusportaal
description: Milleks on Rediacci haldusportaali ainult juurkasutajale mõeldud lehed, töölauast ja tellimustest klientide, AI krediitide ja arveteni.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: et
sourceHash: "7260bc5e08ebd1b7"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Haldusportaal

Haldusportaal on veebiportaali ainult juurkasutajale mõeldud osa, aadressil **/account/admin**. See on kontoserveri operaatorile: Rediaccile hostitud teenuse puhul või kohapealse juurutuse juurele, mis serveerib samu lehti. Kliendid ja partnerid seda kunagi ei näe. See leht katab paigalduse, tellimuste ja klientide halduse. Partnerite haldusel ning kontakti, tagasiside ja uudiskirja lehtedel on oma lehed.

## Paigaldus ja tellimused

| Leht | Tee | Kasutus |
|---|---|---|
| Töölaud | `/account/admin` | Kliendid, tellimused ja masinad, tellimused paketi ja oleku järgi ning viimased masinaaktiveerimised. Esimene peatuspaik teenuse tervise kontrollimiseks |
| Tegevus | `/account/admin/activity` | Kogu paigalduse sündmuste logi. Filtreeri kategooria, tüübi, kliendi ID ja tellimuse ID järgi ning ava sündmuse jaoks **View details** |
| Tellimused | `/account/admin/subscriptions` | Iga tellimus koos kliendi, paketi, oleku, masinate arvu ja aegumisega. Otsi, filtreeri, **View**, **Create New** ja kustuta |
| Uus tellimus | `/account/admin/subscriptions/new` | Väljasta tellimus käsitsi: kliendi e-post või ID, tüüp (tellimus või püsiv), maksimaalsed aktiveerimised ja valikuline aegumine |
| Tellimuse üksikasjad | `/account/admin/subscriptions/:id` | Pakett, funktsioonid, ressursipiirangud, kuised väljastuste loendurid ja aktiveeritud masinad viimase kontaktiga. **Edit** muudab piiranguid, **Delete** eemaldab tellimuse |

## Kliendid ja tugi

Kliendileht aadressil **/account/admin/customers/:id** näitab registreerimisandmeid, rolli ja tellimusi. **Unlock Account** kustutab sisselogimise lukustuse. Konsooli auditiseade teeb kliendi auditiajaloo nähtavaks valitud kuupäevast alates sõltumata paketist.

Leht aadressil **/account/admin/name-changes** vaatab üle liikmete kuvatava nime taotlused. **Approve** rakendab nime kohe. **Reject** nõuab märkust, mille liige näeb.

## AI krediidid

Leht aadressil **/account/admin/ai-credits** juhib Rediacc AI teenust.

1. Kasuta globaalset lülitit, et peatada või jätkata AI-d kõigile organisatsioonidele.
2. Organisatsiooni kaupa loe saldot ja kasuta **Block AI** või **Unblock AI**.
3. Vali **Grant credits**, et lisada partii koos summa, maksetunnuse ja aegumisega kuudes. Partii saab tagasi maksta.

## Arved

Leht aadressil **/account/admin/invoices** arhiveerib kõigi klientide arved koos arvete arvu, tasutud arvete ja tuluga. Otsi arve numbri järgi, filtreeri oleku (tasutud, avatud, tühistatud või sissenõudmatu) järgi ja kasuta **Regenerate PDF**, et dokument uuesti ehitada. Avatud arve real saab märkida panka jõudnud makse, täielikult või osaliselt, koos päeva ja panga viitenumbriga. Arve real saab märkida ka tagasimakse pärast raha saatmist pangas, koos summa, päeva ja põhjusega. Kui klienti tutvustas partner, muutub tasu ise. Põhjusest sõltub, kas müügiagent säilitab vahendustasu.

Leht **/account/admin/contract-notices** loetleb ülesütlemised ja taganemised. Iga avaldus loeb saabumise hetkest. Siduge see kontoga ja viige täide või vastake kliendile kirjalikult. Pärast taganemist näitab leht, kui palju raha ja mis päevaks tagasi läheb: saatke see pangast ja märkige seejärel tagasimakse arvele põhjusega „Taganemine“. Kirja või e-kirjaga saabunud avaldus sisestatakse samal lehel.

Sama lehe kaart **Nõustumise tõend** leiab, millega ühe e-posti aadressi all nõustuti: teenusetingimuste versioonid, e-kirjad uute tingimuste kohta ja nõusolekud järelevalveta režiimideks, igaüks oma kuupäevaga. See toimib ka pärast konto kustutamist, sest kustutatud konto leiab üles ainult selle aadressi järgi. Iga otsing nõuab värsket isikukontrolli ja tegevuslogi märgib, kes otsis, kuid mitte aadressi.

Iga tagasimakse kohta tekib kreeditarve, mille klient saab e-postiga. Tagasi kutsutud makse kohta seda ei teki, sest hind on endiselt võlgu. Kaart **Müük ELi ettevõtetele** loetleb käibemaksukohustuslase numbri järgi müügid, mille käibemaksu võlgneb klient, koos aruande tähtaja ja CSV-failiga. Selle all on perioodi kreeditarved ja tühistatud arved.

Kaart **Teenusekrediidid** märgib üles taastamise koos aegade, põhjuse ja võimaliku erandiga, ning arvutab krediidi. Selle kinnitab inimene. Krediit tasaarvestatakse kõigepealt tähtaja ületanud arvetega, vähendab siis järgmisi arveid igaüht kõige rohkem poole võrra ja seda ei maksta kunagi rahas. Iga taseme kokkulepitud aeg on välja lülitatud, kuni sinna on märgitud meie enda ajamõõtmisega katse sellel tasemel.

Loend **Tähtaja ületanud** näitab tasumata summat, päevi üle tähtaja ja viimast meeldetuletust ning iga arve kõrval on **Talleta makse**.

Makse juurde saate märkida, kes maksis. Kui see ei olnud klient, valige lühike põhjus ja makse loeb kohe. Raha läheb tagasi ainult kontole, kust see tuli: tagasimakse vorm näitab seda ja küsib kinnitust, teise konto jaoks on vaja põhjust. Eraisiku puhul on nimi ja vähemalt konto neli viimast numbrit kohustuslikud või lühike põhjus, miks pank neid ei näita. Kui arve maksti mitmelt kontolt, ei lähe kontole tagasi rohkem, kui sealt tuli.

## Riigid

Leht **Riigid** aadressil **/account/admin/countries** näitab iga riiki ja piirkonda koos tasuta paketi, ettevõtete ja eraisikute tasuliste pakettidega ning seda, kas partnerid saavad seal liituda. Otsige nime järgi või näidake ainult suletud kohti, veel avamata kohti või ootavaid tellimusi. **Üksikasjad** näitab kõike ühe koha kohta ja sisaldab selle toiminguid.

**Välista riik** sulgeb kõik, tasulised paketid või eraisikute tasulised paketid. Valige kuni kolm põhjust, mida külastajad loevad, ja lisage märkus, mida näevad ainult root-kasutajad. Enne salvestamist näitab vorm avalikke sõnu ja seda, mitut ootavat tellimust, avatud pakkumist ja kehtivat lepingut see puudutab. See kehtib kohe uutele tellimustele, pakkumistele ja kontodele. Kehtivaid lepinguid ei muudeta. **Ava uuesti** taastab varasema seisu.

**Ajalugu** näitab, kes, millal ja kuidas rida muutis. Iga muudatuse saab tagasi võtta. Seadusega suletud koht avaneb ainult kirjaliku põhjusega. Iga muudatus nõuab uut isikukontrolli. Iga tellimus säilitab oma riigi seisu tellimuse päeval.

## Juure API tokenid

Leht aadressil **/account/admin/root-tokens** loob juureulatusega tokeneid agendile, mis tegutseb juurena ühelt seotud IP-lt, TOTP-seansi taga.

1. Sisesta nimi ja aegumine päevades ning loo token.
2. Kopeeri saladus. See näidatakse üks kord.
3. Tühista kasutamata token enne järgmise loomist, kui elavate tokenite piir on täis.

Tabel näitab seotud IP-d, viimast kasutust ja aegumist ning **Revoke** lõpetab tokeni.

## Seotud

- [Partnerite haldus](/et/docs/admin-portal-partners)
- [Kontakti, tagasiside ja uudiskirja haldus](/et/docs/admin-portal-inbox)
- [Litsentsiahelad ja delegeerimine](/et/docs/license-chain)
- [Kohapealne paigaldus](/et/docs/on-premise)
- [Turvaintsidentidele reageerimine](/et/docs/security-incident-response)
- [Konfiguratsioonisalv](/et/docs/config-storage)
