---
title: Agentne tegevus
description: Leiud, meeskonna lapsehoidja, automaatsed vestlused, järelevalveta aken ja masinavõti koos riskidega, stackimärgendid ning tagasiside jagamine Rediacci veebiportaalis.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: et
sourceHash: "17d41d0fb69cd96a"
sourceCommit: "22965a8093b04bca39db5ec0fa47924c44ed51c9"
---

# Agentne tegevus

Agentne tegevus muudab meeskonna masinate probleemid tööks, mida meeskond näeb ja millega saab tegeleda: peatunud teenus, kokkujooksvas tsüklis konteiner, ebaõnnestunud varukoopia, avatud komponent või katki agent avavad igaüks ühe jagatud vestluse. Neid leidvad kontrollid on deterministlikud ega kutsu ühtegi mudelit. Mudel käivitub alles inimese klõpsu järel.

## Leiud

Iga probleem on leid, millel on allikas, kood, tõsidus ja subjekt. Allikad on advisory, health, backup, forensics ja feedback. Tõsidus on info, warning, error või critical.

Iga kood kuulub parandusklassi, mis otsustab, kui palju autonoomiat agendil on:

- **Auto-safe.** Väikese riskiga parandused, näiteks konteineri taaskäivitamine või kasutamata tõmmiste kustutamine. Need võivad töötada meeskonnaliikme juuresolekul ja järelevalveta akna sees.
- **Auto-with-backup.** Töötab alles pärast õnnestunud hetktõmmist ja alles pärast seda, kui inimene on küsimuskaardile vastanud.
- **Operator-only.** Vestlus trükib täpse käsu ega käivita seda kunagi.

Iga nõuande parandusstrateegia jääb automaatsetest klassidest välja ja selle kohta küsitakse alati. Vt [Turvanõuanded](/et/docs/security-advisories).

Server hoiab koode, tõsidusi, olekuid ja räsitud subjekte, nii et loendurid ja vestluste loendid säilivad lehe uuesti laadimisel, teise liikme seadmes ja aegunud avamise korral. Hoidlate ja konteinerite nimed, logiread ja kõik muud üksikasjad jäävad krüpteeritud vestluse sisusse ning on loetavad alles pärast konfiguratsiooni avamist.

Leid on open, fixing, fixed, snoozed või dismissed. Leid, mis kaob, uuendab oma vestluse lahendatuks ja säilitab selle.

Varukoopia tõrked saabuvad põhjuskoodina kindlast loendist, näiteks salv kättesaamatu, autentimine ebaõnnestus, kvoot ületatud, hetktõmmis ebaõnnestus või ajalõpp. Vabateksti üksikasi krüpteeritakse masinas konfiguratsiooni avaliku võtmega ega lahku sealt kunagi avatud kujul.

## Meeskonna lapsehoidja

Meeskonna administraator määrab kontrolliintervalli meeskonna seadetes: väljas, iga 15 minuti, 30 minuti, 1 tunni või 4 tunni järel. Vaikimisi on see väljas.

Kontrollid töötavad selle meeskonnaliikme brauseris, kellel on konsool avatud ja lukust lahti. Ilma sellise liikmeta ei tööta midagi. 1 tunni intervalli korral avab kell 09:10 peatunud konteiner vestluse kella 10:10-ks.

Igal meeskonnal on üks kontrolliüür. Avatud sessioon nõuab selle endale, uuendab seda iga minut ja vabastab lukustamisel või sulgemisel. Teise liikme sessioon näeb üüri ja jääb tegevusetuks, nii et kontroll ei käivitu kunagi kaks korda. Kui hoidja vahelehe sulgeb, üür aegub ja teine avatud sessioon võtab üle.

Käivitus loeb masinate tervist, hoidlate tervist, tõrkuvate konteinerite forensikat ja meeskonna varukoopiate olekut, seob iga tulemuse leiuga ning postitab serverisse ainult koode, tõsidusi ja räsitud subjekte.

## Automaatsed vestlused

Iga uus või muutunud avatud leid avab või uuendab täpselt ühe automaatse vestluse. Vestlus algab leiust koostatud deterministliku tekstiga, näiteks konteiner, selle hoidla, väljumiskood ja viimased logiread.

Automaatsed vestlused jagatakse kogu meeskonnaga ja need on vestlusajaloo jaotises **Automaatsed**, Kinnitatute kohal, koos igaühe tõsiduse ja olekuga. Iga liige saab ühe avada ja sellele kirjutada.

Vastus on nõusolekuklõps, mis käivitab mudeli selle liikme enda tehisintellekti pakkujal. Auto-safe parandus ilmub ühe klõpsuga toiminguna. Iga muu parandus läheb läbi küsimuskaardi ja kinnitajale märgitud kaardile vastab meeskonna administraator. Vt [Kinnitused](/et/docs/security-advisories#approvals).

Haaramine märgib leiuga töötava liikme, nii et teine liige näeb, kes sellega tegeleb, ja liitub sama vestlusega, selle asemel et alustada uut.

## Järelevalveta aken

Vaikimisi ei juhtu midagi, kui kedagi pole kohal. Meeskonna administraator võib lubada agendil töötada edasi kindla akna jooksul.

Avamisel märgib administraator **Lase agendil töötada, kui kedagi pole kohal** ja valib 8, 12 või 24 tundi. Ohukast tuleb märkida esimesena. Kast on algul märkimata ning nõusolek salvestatakse teksti versiooni, aja, kasutaja ja organisatsiooniga. Uus teksti versioon küsib enne järgmist kasutamist uuesti.

Akna ajal:

- Täitja hoiab konfiguratsioonivõtit ainult mälus, mitte kunagi kettal, kuni aken lõpeb.
- See käivitab kontrolle meeskonna intervalliga ja rakendab ainult auto-safe parandusi.
- Iga muu parandus, iga nõuande strateegia ja iga valik, mis võiks andmeid kaotada, ootab küsimuskaardina automaatses vestluses ning meeskonna administraatorid saavad teate ja hoiatuse.
- Täitja saadab südamelöögi iga 2 minuti järel. Aken, millel pole 10 minutit südamelööki, märgitakse peatatuks, avatakse leid agent-stopped ning hoiatatakse akna avanud administraatorit ja meeskonna administraatoreid.

Akna lõpus ei alusta täitja uut tööd ja küsib akna avanud administraatorilt: jätkata, kuni praegune ülesanne lõpeb, või eemaldada konteiner kohe. Jätkamine laseb käimasoleval ülesandel lõpule jõuda kuni 2 tunni jooksul ning eemaldab seejärel konteineri. Mõlemal juhul võti kõrvaldatakse ja agendi vestlusajalugu säilib.

### Riskid

Kui keegi ei jälgi, võib agent peatada teenuse, kustutada andmeid, mida parandus puudutab, või rakendada vale muudatuse. Rediacc kasutab tehisintellekti ja tehisintellekt võib eksida. Rediacci tingimused kehtivad kõigele, mida agent aknas teeb.

Režiim jääb igas paigalduses välja, kuni kehtiv nõusolekutekst on Rediacci poolt üle vaadatuks märgitud. Seni on valik selle põhjusega keelatud.

Andmekaoga samme ei kata kunagi aken, luba ega õigus. Igaüks esitab täitmisel oma küsimuse.

## Püsiv masinavõti

Organisatsiooni omanik võib selle asemel valida masina hoitava võtme, mis avab organisatsiooni võtme koopia järelevalveta kontrollideks ilma aknata. Sellel on sama auto-safe piir ja sama ülevaatuse värav.

Selle ohutekst on rangem: masinas olev võti saab lugeda kõiki organisatsiooni konfiguratsioone, kuni see tühistatakse. Nõusolek salvestatakse eraldi, võti on loendis Tühista-nupuga ning varastatud võti on rikkumine, millest omanikku teavitatakse olemasoleva rikkumisteate kaudu. Selle tohib lubada ainult masinas, mida usaldatakse nii füüsiliselt kui ka haldusliku poole pealt.

## Stackimärgendid

Stackimärgendid nimetavad komponente, mida hoidla käitab, näiteks nginx, postgres või php. Need ütlevad Rediaccile, millised turvahoiatused hoidlat puudutavad, nii et kiireloomuline parandus jõuab kõigepealt õige meeskonnani ja agent alustab õigest komponendist. Need salvestatakse krüpteerimata.

Märgendid pärinevad nõuannetes kasutatavate komponentide kindlast loendist. Neid saab seada kahel viisil:

- **Märgendite pakkumine.** Klõps hoidlal käivitab lühikese vestluse agendiga, mis loeb compose-faile, tõmmiseid, töötavaid protsesse ja paketihaldureid. Dokument, mis tehnoloogiat vaid mainib, ei ole tõend: märgend vajab töötavat protsessi, tõmmise kihti või paigaldatud paketti. Iga pakutud märgend kannab ühe rea tõendit.
- **Käsitsi valimine.** Mis tahes loendis oleva komponendi saab agendita lisada või eemaldada.

Ettepanek näidatakse enne mis tahes salvestamist. Iga märgend kinnitatakse, muudetakse või lükatakse tagasi.

## Tagasiside jagamine

**Jaga tagasisidet** asub koostaja pluss-menüüs oma ikooniga. Kui täitja jookseb kokku, samm ebaõnnestub või tekib lehe tõrge, näitab vestlus väikest kaarti, mis küsib, kas tagasisidet jagada. Mudelit ei kutsuta enne, kui kaardile on klõpsatud.

Agent küsitleb kasutajat küsimuskaartide kaudu: mida oodati, mis valesti läks ja kuidas saaks paremini. Seejärel koostab ta aruande, millest on tundlikud üksikasjad eemaldatud. Mustandit saab muuta ja Rediaccile ei saadeta midagi enne selle kinnitamist. Vestlus, milles oli päris tõrge, annab alati mustandi, mis tõrke nimetab.

## Tehisintellekti märkus

Vestlusriba all olev rida kõlab «Rediacc kasutab tehisintellekti ja võib eksida.» ning viitab sellele lehele.
