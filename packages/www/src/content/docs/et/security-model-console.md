---
title: "Turvamudel: konsool, masinad ja brauser"
description: "Kuidas käsuteenus, masinapääsmed ja brauser saladusi kaitsevad ning mida ükski lahendus peatada ei suuda."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: et
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Turvamudel: konsool, masinad ja brauser

See leht kirjeldab, mis kaitseb veebikonsoolist käivitatud käsku, kuidas inimesed masinatele ligi pääsevad ja mida brauser kaitseb. Laiem mudel on lehel [Turvamudel](/et/docs/security-model).

## Käsuteenus

Käsuteenus käivitab käske [veebikonsooli](/et/docs/web-console) jaoks ([Proxy ja käitaja](/et/docs/proxy-and-executor)).

- Brauser kontrollib teenuse allkirjastatud võtit, mis on kinnitatud veebirakendusse ja CLI-sse, enne kui talle midagi pitseerib.
- Brauseri pitseeritu on seotud seansi, organisatsiooni ja sihtmärgiga.
- Seansid lõpevad 30 minuti jõudeoleku ja kõige rohkem 8 tunni järel.
- Iga käsk ja selle väljund liiguvad brauseri ja käsuteenuse vahel pitseeritult, nii et nende vahel olev kontoserver edastab ainult šifriteksti.
- [Järgmine jaotis](#what-the-hosted-command-service-opens-and-for-how-long) ütleb, mida majutatud käsuteenus avab.
- Masinat, millel pole salvestatud hostiidentiteeti, ei võeta vastu enne, kui administraator selle ühe korra salvestab: skaneeri ja siis kinnita.

## Mida majutatud käsuteenus avab ja kui kauaks

Konfiguratsiooni salvestatakse krüptitult, eraldi osadena. Brauser või `rdc` annab majutatud käsuteenusele nende osade võtmed, mille mingi tegevus avab, sellele teenusele pitseeritult. Teenus avab need osad oma töömälus. Kuni need on avatud, on need teenuse sees loetavad. Majutatud käsuteenus ei saa kunagi organisatsiooni võtit.

| Tegevus | Mida teenus avab | Mis ajani |
|---|---|---|
| Käsk masina või hoidla kohta | See masin või hoidla ja see, millest see sõltub, koos nende hulgas olevate hoidlate mandaatide ja saladustega. Alati ka põhiosad: konto kirje, vaikeväärtused, konfiguratsiooni SSH-võti, taristu seaded ja olekuosa (võrgu ID-d ning see võib sisaldada sertifikaadiandmeid) ning loend koopiatest, mille rdc on masinatesse jätnud | Käsk on lõppenud, samuti iga töö, mille edenemist see jälgib |
| Käsk, mis ei nimeta ühtegi masinat ega hoidlat, näiteks `repo list` kõigi masinate kohta | Kõik masinad, kõik hoidlad koos saladustega, andmehoidlad, klastrid, varundusstrateegiad, pilveteenuse pakkujate tokenid ja põhiosad. Mitte Cloudflare'i DNS-token ega AI-pakkujate võtmed | Sama mis eespool |
| Käsk konfiguratsiooni enda kohta, näiteks `config show` või `config set` | Kogu konfiguratsioon, sealhulgas kõigi AI-pakkujate võtmed. Üksikud neist käskudest avavad vähem. `backup store key set` ja `backup store key remove` avavad ainult selle hoidla võtme, mille nad nimetavad | Sama mis eespool |
| AI-vestlus | Kogu konfiguratsioon, mille põhjal vestlus töötab: SSH-võtmed, kõigi hoidlate mandaadid ja saladused, pilveteenuse pakkujate tokenid ja Cloudflare'i DNS-token. Kustutatud hoidlate kirje jääb brauserisse. Sinna jäävad ka võtmed, millega saab kustutada kliendi enda varukoopiahoidlates. AI-pakkujate võtmetest ainult kasutusel olev ja Rediacci pakutava mudeli puhul mitte ühtegi | Vastus on lõppenud ning kõik selle käivitatud tööd ja taustaülesanded on lõppenud |
| AI-pakkuja test, mudelite loend ja kõnesisend | Ainult see pakkuja: selle võti, aadress ja seaded | Vastus on lõppenud |
| Ajastatud käivitus, järelevalveta aken või masinavõti | Kinnitatud masinad ja hoidlad ning põhiosad. Mitte ühtegi pilveteenuse pakkujate tokenit ega AI-pakkujate võtit | Käivitus on lõppenud. Käimasolev ülesanne võib pärast akent jätkuda, kui akna avanud inimene nii valib, kuid mitte kunagi pärast kinnituse aegumist |
| Kaug-MCP kaudu ühendatud AI | Loa masinad ja hoidlad koos saladustega (kõik, kui luba piirangut ei sea) ja põhiosad. Mitte ühtegi pilveteenuse pakkujate tokenit ega AI-pakkujate võtit | Luba on lõppenud, uuem versioon on selle asendanud või teenus on uinunud. Osad jäävad kutsete vahel avatuks |
| Isehostitud käsuteenus või `rdc` ilma `--proxy` liputa | Majutatud käsuteenust ei kasutata ja see ei ava midagi. Rediacc ei saa konfiguratsiooni loetavaid võtmeid ega saladusi | Ei kohaldu |

- Mõni käsk avab rohkem kui masina, andmehoidla või klastri, mida ta nimetab, sest ta võrdleb seda ülejäänud konfiguratsiooniga:
  - Kõik hoidlad koos saladustega: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Kustutatud hoidlad, mida veel alles hoitakse: `machine prune`, `repo deleted list`, `repo delete --purge-backups` ning `repo undelete`, mis toob ühe neist tagasi
  - Kõik masinad: `cluster create`, `cluster scale`, `cluster destroy`
  - Kõik andmehoidlad: `datastore delete`, `config reconcile`, `cluster destroy`
  - Cloudflare'i DNS-token: `cluster create`, `cluster destroy`, `machine infra push`
- Teenus saab ka võtmed, mis avavad konfiguratsiooni ja organisatsiooni poliitika, ning ühe, mis kontrollib, milline samm kinnitati. Ükski neist ei ava konfiguratsiooni muud osa.
- Teenusel ei ole ühtegi võtit, millega saaks konfiguratsiooni salvestada. See tagastab iga muudatuse ning brauser või `rdc` kontrollib ja salvestab selle. Kaug-MCP kaudu tehtud muudatus ootab pitseeritult, kuni inimene selle brauseris kinnitab.
- Majutatud käsuteenuse kaudu loodud hoidla saab oma võtme seal; teenus tagastab selle pitseeritult ega salvesta koopiat.
- Kinnitust ootav AI-vestlus ei hoia midagi, välja arvatud juhul, kui mõni selle käivitatud töö veel käib. Ootav taustaülesanne hoiab konfiguratsiooni, kuni see lõpeb.
- Meeskonna vestlus ei ava organisatsiooni jagatud konfiguratsiooni, välja arvatud see üks AI-pakkuja, mida vestlus sealt kasutab.
- Pärast tabelis näidatud aega ei kasuta avatud osi enam miski. Mälu sel hetkel üle ei kirjutata.
- Mõned käsud kirjutavad ühendumise ajal ühe SSH-võtme ajutisse faili ja kustutavad faili pärast seda.
- Ükski konteiner ei teeninda kahte organisatsiooni.
- Ajastatud käivituse kinnitus on kontoserveris pitseeritult, kuni see aegub.
- `--proxy` lipuga töötab `rdc` selle käsuteenuse kaudu, millele see on suunatud, kas majutatud või isehostitud.

See jaotis käsitleb konfiguratsiooni. [Privaatsuspoliitika](/et/privacy-policy) ütleb, milliseid vestlusi, käskude tulemusi ja tegevusaruandeid Rediacc töötleb.

## Masinale ligipääs

Inimesed pääsevad masinatele ligi lühiajaliste masinapääsmetega: SSH-sertifikaadid, mis kehtivad umbes 8 tundi ja mille annab välja administraatorite hallatav autoriteet. Eemaldatud liige kaotab masinale ligipääsu pääsme aegumisel või kohe hädakatkestuse kaudu.

## Brauseris

- Organisatsiooni võti jääb ühte taustatöölisse ja seda ei saa eksportida.
- Lehed näitavad saladusi maskeeritult ja paljastavad ühe väärtuse korraga 2 minutiks.
- Range sisuturbepoliitika lubab skripte ainult veebirakenduse enda päritolust.

## Mida ükski lahendus peatada ei suuda

- Arendaja tööriistad inimese enda avatud brauseris.
- Lehel töötav skript, kui leht on avatud.
- Pahatahtlik veebirakendus, mida serveerib ebausaldusväärne server.
- Brauserilaiendused, millel on lehele ligipääs.

## Seotud

- [Turvamudel](/et/docs/security-model)
- [Veebikonsool](/et/docs/web-console)
- [Proxy ja käitaja](/et/docs/proxy-and-executor)
