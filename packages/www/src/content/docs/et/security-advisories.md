---
title: Turvanõuanded
description: Kuidas Rediacci turvanõuanded meeskonnani jõuavad, kuidas kontrollitakse haavatavust, kuidas parandusi valitakse ja kinnitatakse ning kuidas saadavat juhtida.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: et
sourceHash: "8117b50e44767293"
sourceCommit: "aa931698b82ad88411d3961713e3e40129811a40"
---

# Turvanõuanded

Rediacc jälgib avalikke haavatavuse allikaid, valib välja olulised kirjed ja toimetab need igale meeskonnale juhtumina. Juhtum fikseerib, kas meeskonna konteinerid on mõjutatud, kes sellega tegeleb ning milline parandus valiti ja kinnitati.

## Allikad ja kureeritud voog

Portaali toidavad kaks kihti:

- **Allikakirjed.** OSV andmebaas ja CISA teadaolevalt ära kasutatud haavatavuste loend, mida iga paigaldus tõmbab. Allikas, millele ei pääse ligi, näidatakse kui kättesaamata alates kellaajast, mitte kunagi kui puhast.
- **Kureeritud nõuanded.** Rediacci avaldatud kirjed: mõjutatud komponendid ja versioonivahemikud, kokkupuutesond, põhiparanduse prompt, tõsidus, teadaoleva ärakasutamise lipp ja levitamise lipp. Need tõmmatakse allkirjastatud voona ning iga kirje allkiri kontrollitakse enne kasutamist. Paigaldus, mis vooni kätte ei saa, näitab siiski allikakirjeid baasparanduse promptiga.

Võrguühenduseta paigaldus impordib voofaili CLI-st käsuga `rdc advisory import <file>`.

## Eelistused

Seadete kaart **Turvanõuanded** juhib seda, mida kasutaja saab:

- Madalaim tõsidus.
- Vahelejäetavad komponendid.
- Kas levitusi vastu võtta.

Levitus on nõuanne, mille Rediacc saadab igale meeskonnale, sest mõju selgub alles kontrollimisel. Vaikimisi saajad on omanik ja meeskonna administraatorid ning iga kasutaja võib loobuda. Stackimärgenditega meeskonnad saavad ka nende märgenditele vastavaid nõuandeid. Vt [Agentne tegevus](/et/docs/agentic-operations#stack-labels).

Teate toimetavad kohale brauserihoiatused. Brauser näitab süsteemiteavitust ka siis, kui vaheleht on suletud, näiteks «Vaja kinnitust», ning hoiatuses pole hoidla andmetest midagi. Vt [Mobiilirakendus](/et/docs/mobile-app).

## Juhtumitahvel

**/account/advisories** loetleb meeskonna juhtumid koos tõsiduse, teadaoleva ärakasutamise lipu, oleku, mõjutatud hoidlate ja nende hinnangutega, haaranud liikme, jagatud vestluse ning ootel küsimuste ja kinnitustega.

Juhtumi olek on uus, kontrollimisel, mõjutamata, mõjutatud, töös, ootab kinnitust, parandatud, vahele jäetud, edasi lükatud või ebaõnnestunud.

Toimingud:

- **Kontrolli kohe** käivitab kokkupuutekontrolli.
- **Paranda tehisintellektiga** on nõusolekuklõps, mis käivitab mudeli liikme pakkujal.
- **Haara** märgib sellega töötava liikme. Haare kestab 2 tundi ja uueneb iga käiguga. Teine liige näeb, kes seda hoiab, ja liitub jagatud vestlusega.
- **Jäta põhjusega vahele** ja **Lükka edasi** 1, 7 või 30 päeva võrra.

## Kokkupuutekontroll

`rdc advisory check <advisory-id> [<repo-ref>...]` käivitab nõuande sondi konteinerite vastu ilma mudelikutseta. Sond loeb binaari versiooni, paketi versiooni, tõmmise keskkonnaväärtust, konfiguratsiooni vastet või konteineri kokkupuudet selle siltide ja avaldatud portide kaudu. Sond ei sisalda vaba käsku, ainult lubatud binaare ja argumente, ning selle allkiri kontrollitakse enne käivitamist.

Iga konteiner saab hinnangu:

- **Avatud**: mõjutatud ja ligipääsetav.
- **Haavatav, kättesaamatu**: mõjutatud, kuid ligipääsmatu.
- **Mõjutamata.**
- **Teadmata**: näidatakse teadmatuna, mitte kunagi turvalisena.

## Parandusstrateegiad

Agent pakub sobivaid strateegiaid, soovitatav esimesena, ühe küsimuskaardina koos oma vastuse väljaga. Andmekadu on igaühe juures nimetatud.

| Strateegia | Mis juhtub | Andmekadu |
|---|---|---|
| Proovi forkil, seejärel rakenda kohapeal | Parandus käib kõigepealt forkil, seejärel hoidlal pärast hetktõmmist. Soovitatav. | Edu korral puudub. Hetktõmmisele tagasipööramine kaotab hilisemad kirjutused. |
| Kohapeal hetktõmmisega | Hetktõmmis, rakendamine, kontroll. Paigataseme uuenduste jaoks. | Tagasipööramine kaotab hilisemad kirjutused. |
| Paranda forkil, seejärel tõsta üle | Fork tõstetakse üle ja vanad andmed säilivad varukoopia forkina. | Forki ja ülestõstmise vahelised kirjutused lähevad kaotsi. Kaart nimetab lünga minutites. |
| Ületõstmine kirjutamisfriisiga | Kirjutused külmutatakse, viimane fork parandatakse ja tõstetakse üle, seejärel kirjutused sulatatakse. | Puudub. Seisak võrdub friisiga. |
| Ületõstmine järelejõudmisega | Forkijärgsed muudatused liidetakse enne ületõstmist. | Võimalik, sest liitmine töötab failidel. Andmebaasiköidetega hoidlatel välja lülitatud. |
| Blue-green marsruudi vahetusega | Liiklus lülitub parandatud forkile ja saab kohe tagasi lülituda. | Kirjutused, mida fork ei näinud. |
| Kanaari | Kaalutud osa liiklusest läheb kõigepealt parandatud tõmmisele. Ainult klastrihoidlad. | Puudub. |
| Kõigepealt varukoopia | Varukoopia, kohapeal rakendamine, tõrke korral taastamine. | Taastamine kaotab hilisemad kirjutused. |
| Leevendamine ilma uuenduseta | Konfiguratsioonimuudatus eemaldab päästiku. | Kättesaadavus, mitte andmed. |
| Jäta vahele, lükka edasi või aktsepteeri risk | Juhtumi olek muutub koos põhjendusega. | Puudub. |

Enne proovifordi käivitamist küsib agent võrgu väljuva liikluse kohta: ainult register, register pluss loetletud hostid, avatud internet või mitte midagi. Samuti küsib ta, kas forki andmed ühendada kirjutuskaitstult. Soovitatav on kõige kitsam valik.

Agent näitab põhipromptit vestluses kirjutuskaitstult kui «Rediacci prompt, redaktsioon N».

## Kinnitused

Strateegia, kinnituse ulatuse, iga andmekao otsuse ja vahelejätmise vastab meeskonna administraator. Teised liikmed näevad teksti «Ootab meeskonna administraatorit» ning iga meeskonna administraator saab teate ja hoiatuse. Esimene vastus jääb kehtima ja salvestatakse vastaja nimega. Kolmas isik näeb teksti «Vastanud» ega saa uuesti vastata.

Mida üks kinnitus katab, on teine küsimus: seda sammu, kõiki valitud strateegia samme sellel hoidlal, mis ei saa andmeid kaotada, sama strateegiat meeskonna igal mõjutatud hoidlal või alalist luba nõuande ohututele sammudele nimetatud hoidlatel. Kinnitus on seotud plaani räsiga, seega vajab teistsugune plaan oma kinnitust, ja see aegub 24 tunni pärast.

Sammu, mis võib andmeid kaotada, ei kata kunagi ette. Igaüks esitab täitmisel oma küsimuse, nimetab lünga ning ükski luba, õigus ega järelevalveta aken seda ei tühista.

### Kinnitamine hoiatusest

Hoiatus avab **/account/approve/** koos taotlusega. Leht näitab plaani enne, kui midagi küsitakse. Meeskonna administraator kinnitab passkey'ga, mille väljakutse on seotud selle taotluse ja plaaniga. Passkey puudumisel kasutab leht sisselogitud sessiooni ja täiendavat kontrolli.

Sama leht kinnitab ka käsu, mille tekitas CLI, tehisintellekti vestlus või MCP-luba. Leht näitab grand-hoidlat, masinat, hoidlat, kes seda palus, seadet, kui ammu taotlus tehti, ja vastavuskoodi. Kinnita ainult siis, kui kood ühtib sellega, mida näidatakse seal, kus käsk jooksis. Taotlus on Ootel, Kinnitatud, Tagasi lükatud, Aegunud või Kinnitatud ja juba kasutatud ning aegunut ei saa enam kinnitada.

## Kureerimine (juur)

**/account/admin/advisories** on koostava paigalduse juurleht. See loetleb allikakirjed, loob ja muudab kureeritud nõuandeid, näitab neid sondi fixture'ite vastu eelvaates ning avaldab või võtab tagasi. Iga avaldamine tõstab redaktsiooni ja vestlus jätab meelde redaktsiooni, millest ta alustas.

**Koosta tehisintellektiga** kasutab Rediacci pakkujat ja Rediacci krediite. Nõuande levituse lipu seadmine avab juhtumi igale meeskonnale.
