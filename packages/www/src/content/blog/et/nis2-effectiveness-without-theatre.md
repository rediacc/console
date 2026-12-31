---
title: "Iga-aastane läbistustest on vastavusteater. NIS2 artikkel 21(2)(f) tegi sellest probleemi."
description: "NIS2 nõuab tõendeid, et turva- ja taastemeetmed toimivad praeguses tootmises. Iganädalane harjutus värskel tootmiskoopial muudab ühe iga-aastase testi terveks aastaks dateeritud kirjeteks."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - sre
  - dr-testing
  - effectiveness
  - incident-reporting
featured: false
language: et
audience: "SRE juhid, operatsioonijuhid ja turvainsenerid NIS2 oluliste või tähtsate üksuste juures, kes korraldavad taaste- ja paikamisharjutusi."
readerProblem: "Audiitorid küsivad tõendeid, et kontrollimeetmed toimivad praeguses tootmises, ja meeskonnal on ainult iga-aastane test vananenud testkeskkonna vastu."
benefit: "Iganädalane harjutus värskel tootmiskoopial, dateeritud kirjetega, mida audiitor saab üle kontrollida, ja seda suudab läbi viia üks insener."
proofSource:
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/portal-runs.md
  - packages/www/src/content/docs/en/incident-reports.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
sourceHash: "7a9927b472b8694a"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
translatedFrom: en
---

> **Lühidalt.** Enamik turvameeskondi testib taastet kord aastas, testkeskkonna koopia vastu, mis lakkas tootmise moodi välja nägemast juba kuid tagasi, ja NIS2 artikkel 21(2)(f) nõuab nüüd tõendeid, et meetmed on tõhusad. Iganädalane harjutus värskel tootmiskoopial asendab selle ühe vananenud testi terve aasta jagu dateeritud tulemustega.
>
> - **Kellele:** SRE juhid, operatsioonijuhid ja insenerid, kes viivad harjutusi läbi olulises või tähtsas üksuses.
> - **Probleem:** „iga-aastane läbistustest testkeskkonna vastu" ei näita, et kontrollimeede toimib süsteemis, mis tegelikult töötab.
> - **Tulemus:** iganädalane rutiin, mida üks insener suudab läbi viia: kopeeri tootmine, testi muudatust, tõesta taaste, salvesta tulemus, kustuta koopia.
> - **Üks number:** 128 GB tootmishoidla kopeeriti [meie PocketOS-i testis](/et/blog/i-tested-rediacc-against-the-pocketos-incident) otsast lõpuni 7,2 sekundiga.

## Probleem

Küsige keskmise suurusega SRE meeskonnalt, millal nad viimati taastasid terve süsteemi (rakendused, andmebaasid ja seaded) ja kontrollisid, et see töötab. Tavaline vastus on „eelmise aasta lauaharjutusel".

NIS2 artikkel 21(2)(f) nõuab „põhimõtteid ja menetlusi küberturvalisuse riskijuhtimismeetmete tõhususe hindamiseks". Seal ei ole sõna „iga-aastane". Artikkel 21(2)(e) lisab „turvalisuse võrgu- ja infosüsteemide hankimisel, arendamisel ja hooldamisel, sealhulgas haavatavuste käsitlemise ja avalikustamise". Koos lugedes eeldavad need kaks meedet, et turvalisuse seisukohast olulisi muudatusi testitakse keskkonnas, mis näeb välja nagu praegune tootmine, ja et on tõendid selle kohta, et test andis tulemuse.

Artikkel 21(2)(c) lisab varunduse halduse ja avariitaaste. Varukoopia, mida pole kunagi taastatud, on kontrollimeede, mis on olemas, mitte kontrollimeede, mis on tõestatult toimiv. Vahe lausete „meil on varukoopia" ja „me taastasime selle eelmisel teisipäeval ja taastatud süsteem läbis suitsutesti" vahel on just see vahe, mille kohta audiitor nüüd küsib.

### Miks testkeskkond testi läbi kukub

Selleks ajaks, kui meeskond selle vastu testib, eraldavad testkeskkonda tootmisest kolm asja.

**Andmete kuju.** Tootmises on pikk saba: 8000-märgiline märkmeväli, vana rida NULL-iga, klient, kes importis terve CRM-i ajaloo. 1% valim seda kaasa ei too.

**Mastaap.** Päring, mis vastab 10 000 real 50 ms-ga, võib 12 miljonil real võtta 8 sekundit. Ressursside ammendumise vead sõltuvad andmemahust.

**Seadistuse triiv.** Tootmisse koguneb keskkonnamuutujaid, roteeritud saladusi, uuendatud sertifikaate ja funktsioonilippe, mis pidid väljas olema. Testkeskkonnas on eelmise suve seadistus. Turvavead elavad just nendes erinevustes.

Seega ütlevad testkeskkonnas läbinud paik, puhas läbistustesti raport testkeskkonna vastu ja testkeskkonna edukas taastamine vähem, kui paistab.

### Miks meeskonnad testkeskkonnaga leppivad

Tööriistad, mis testivad päris andmete vastu, on hinnastatud testi kaupa. Varundustarnijate kiirtaaste funktsioonid ühendavad varukoopia testi jaoks, aga iga testi planeerib ja viib läbi ikkagi insener, nii et enamik meeskondi teeb seda kord kvartalis. Andmebaaside virtualiseerimine annab realistlikud andmebaasikoopiad, kuid jätab välja rakendusteenused, seaded ja konteinerite oleku. Maskeerimistööriistad lahendavad testandmete privaatsuspoole, mitte seadistuse poolt. Käsitsi ehitatud „taastamine paralleelkeskkonda" võtab harjutuse kohta päevi. Kui iga harjutus läheb keskkonna kasvades kallimaks, muutuvad harjutused haruldaseks, ja haruldane ei ole pidev.

## Mis muutub

Kui tootmiskoopia võtab sekundeid ja maksab kettaruumis vähe, kuni see lahkneb, lakkab harjutus olemast projekt. Koopia (Rediacc nimetab seda forgiks) kannab hoidla andmeid, konteinereid, seadistust ja elutsükli konkse, töötab algsest isoleeritult ja kustutatakse, kui harjutus lõpeb. Kuidas forgid töötavad, kirjeldab [Hoidla forkimine](/et/docs/tutorial-forking).

NIS2 programmi jaoks tuleneb sellest kolm asja:

- **Testitav süsteem on praegune tootmine**, kopeeritud minutid enne testi, mitte eelmise suve testkeskkonna koopia.
- **Harjutusi saab teha iganädalaselt** ilma muudatusaknata, sest algne teenindab edasi, kuni koopia olemas on.
- **Väliste teenuste mandaadid jäävad koopiast välja**, kui neid hoitakse hoidla saladustena, nii et harjutus ei kutsu makseteenust ega meiliedastajat elavate võtmetega ([Hoidla saladused](/et/docs/repositories-secrets)).

## Kuidas see välja näeb

Iganädalane rutiin ühe tootmishoidla jaoks, mille viib läbi üks insener. Hoidla nimi on siin `orders`.

**1. Kopeeri tootmine.** Silt kannab ISO nädalat, nii et kirje on iseenesest loetav.

```bash
rdc repo fork orders --tag drill-2026w19
rdc repo up orders:drill-2026w19
```

**2. Rakenda testitav muudatus koopial.**

```bash
rdc term connect orders:drill-2026w19 -c "apt-get install -y openssl=3.5.5-1"
```

Seanss töötab ainult koopia sees. Hoidlate omavahelist isolatsiooni kirjeldab [Arhitektuur](/et/docs/architecture).

**3. Käivita meeskonna suitsutest koopia enda URL-i vastu.** See samm kuulub meeskonnale: tervisekontrolli otspunkt, sisselogimine, üks päris tehing.

**4. Tõesta taaste.** Hetktõmmise taastamine ajutise nime all ja selle võrdlemine näitab, et varukoopia avaneb ja klapib:

```bash
rdc backup verify orders --restore-test
rdc backup check orders
```

`--restore-test` taastab hetktõmmise ajutise nime all, võrdleb seda ja kustutab koopia. `rdc backup check orders` avab hiljutise hetktõmmise paroolifraasiga ja taastab ühe faili. Hetktõmmis, mis kontrolli läbib, märgitakse `proven` ([Varukoopiate kontrollimine ja parandamine](/et/docs/backup-restore-verify)).

**5. Salvesta ja korista.**

```bash
rdc repo delete orders:drill-2026w19 -y
```

Kui harjutus käib veebikonsooli kaudu või käsuga `rdc --proxy`, ilmub iga samm koos tulemusega organisatsiooni [käivituste ajalukku](/et/docs/portal-runs), nii et fork, testiseanss, kontroll ja kustutamine moodustavad ühe dateeritud jälje. Eraldi kirjutatakse `rdc` kaudu tehtud seadistusmuudatused, keeldumised ja paljastamised kohalikku logifaili, mille read on omavahel aheldatud ja mida kontrollib `rdc config audit verify` ([Auditilogi](/et/docs/ai-agents-safety-audit)).

Üks insener, kes seda iganädalaselt teeb, lõpetab aasta ühe asemel 52 dateeritud harjutuskirjega.

### Kui juhtub intsident

NIS2 artikkel 23 seab kolm tähtaega: varajane hoiatus 24 tunni jooksul, teavitus 72 tunni jooksul ja lõpparuanne ühe kuu jooksul pärast seda teavitust. Kell tiksub ajal, mil meeskond alles teenust taastab.

Tavaline valik on kas taastada, et kliente teenindada, või külmutada, et tõendeid säilitada. Koopia kaotab selle valiku: forkige kompromiteeritud hoidla, et selle olek analüüsiks alles hoida, ja tooge teenus selle kõrvale üles viimasest puhtast varukoopiast.

```bash
rdc repo fork orders --tag forensic-2026-05-09
rdc repo pull orders:serving-2026-05-09 --from offsite
rdc repo up orders:serving-2026-05-09
```

Tasulistel pakettidel käivitab deklareeritud intsident 24 tunni ja 72 tunni kellad ning lõpparuande kuud arvestatakse teavitusest. Kolm etapiviisilist aruannet allkirjastatud JSON-i, STIX 2.1 või PDF-ina on kavas ega ole Rediacci majutatud kontodel veel saadaval ([Intsidendiaruanded](/et/docs/incident-reports)). Võrguvoogude kirjed on kavas ega ole Rediacci majutatud kontodel veel saadaval. Need näitavad mahtu ja sihtkohta, mitte sisu ([Digitaalne kriminalistika](/et/docs/forensics)).

## Tõendid

- **Kopeerimiskiirus:** 128 GB tootmishoidla forgiti otsast lõpuni 7,2 sekundiga peaaegu täis kettaga tootmismasinas ([PocketOS-i test](/et/blog/i-tested-rediacc-against-the-pocketos-incident)). Teine riistvara ja teised hoidlate ülesehitused annavad teised numbrid; harjutusrutiini tuleks ajastada meeskonna enda suurima hoidla peal.
- **Taaste tõendid:** hetktõmmis on `proven` alles siis, kui `rdc backup check orders` või `--restore-test` avas paroolifraasiga päris sisu ([Varukoopiate kontrollimine ja parandamine](/et/docs/backup-restore-verify)).
- **Rikkumise tõendid:** kohalik auditilogi aheldab iga rea eelmisega, nii et muudetud või kustutatud rida katkestab ahela sellest kohast alates ([Auditilogi](/et/docs/ai-agents-safety-audit)).

## Piirid

| Mida Rediacc annab | Mis jääb meeskonnale |
|---|---|
| Värske, isoleeritud tootmiskoopia iga harjutuse jaoks | Läbistustest ise: testimist teeb ikkagi punane meeskond või testimisfirma |
| Taastetestid, mis märgivad hetktõmmise `proven` | Suitsutestid ja see, mida „töötab" iga rakenduse puhul tähendab |
| Dateeritud ajalugu igast käsust, mis käivitati veebikonsooli või `--proxy` kaudu | Tegevusjuhendid: millal forkida, ümber lülituda, kliente teavitada, õiguskaitset kaasata |
| Intsidendikellad ja allkirjastatud etapiviisiliste aruannete mustandid (tasulised paketid) | Otsus, kas intsident on teatamiskohustuslik, ja selle esitamine asutusele |
| Tasulistele pakettidele on kavas voogude kirjed ja anomaaliateated hoidlatel, kus salvestamine on lubatud | SIEM ja 24x7 SOC: Splunki, Datadogi ega Sentineli konnektorit täna ei tarnita |

Veel kaks piiri. Fork jagab hosti tuuma, nii et tuuma ja operatsioonisüsteemi uuendusi sel viisil ei testita. Ja koopia, mis tehakse rakenduse töötamise ajal, on krahhikindel ehk samas olekus nagu pärast voolukatkestust, nii et andmebaasi taastumine käivitumisel on osa sellest, mida harjutus testib.

Kui vastus küsimusele „kes haldab SIEM-i, SOC-i ja artikli 23 teavitust" on „veel mitte keegi", tuleb see vestlus enne igasugust harjutustööriista.

## Järgmine samm

Lugege artiklite kaupa koostatud kaarti lehel [NIS2 ja DORA](/et/docs/legal-nis2-dora) ning tehke rutiini 1. samm ühe hoidlaga, järgides [Hoidla forkimine](/et/docs/tutorial-forking). Hankevaade on [tarneahela postituses](/et/blog/nis2-supply-chain-self-hosted) ja eelarvevaade postituses [tegelik arve](/et/blog/nis2-the-real-bill).
