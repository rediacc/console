---
title: Järelevalveta aken ja masinavõti
description: Lase Rediacci agendil töötada edasi, kui kedagi pole kohal, kindla akna või püsiva masinavõtmega, ning kummagi riskid.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: et
sourceHash: "a72ea4f03ce4025c"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Vaikimisi ei juhtu meeskonna masinates midagi, kui kedagi pole kohal. Meeskonna administraator saab lubada agendil töötada edasi järelevalveta kindla akna jooksul ja organisatsiooni omanik saab selle asemel valida püsiva masinavõtme. Mõlemad kehtivad ainult automaatselt ohutute parandustele ([Agentne haldus](/et/docs/agentic-operations#findings)).

## Akna avamine

1. Avamisel märgib meeskonna administraator ruudu **Lase agendil töötada, kui kedagi pole siin**.
2. Märgi esmalt ohuruut. See algab märkimata ning nõusolek salvestatakse teksti versiooni, aja, kasutaja ja organisatsiooniga. Uus teksti versioon küsib enne järgmist kasutust uuesti.
3. Vali 8, 12 või 24 tundi.

Akna ajal:

- Käitaja hoiab seadistuse võtit ainult mälus, mitte kunagi kettal, kuni aken lõpeb.
- See käivitab kontrollid meeskonna intervalliga ja rakendab ainult automaatselt ohutuid parandusi.
- Iga muu parandus, iga nõuandev strateegia ja iga valik, mis võib andmeid kaotada, ootab küsimuskaardina automatiseeritud vestluses ning meeskonna administraatorid saavad teate ja häire.
- Käitaja annab aru iga 2 minuti järel. Aken, mis on vaikinud 10 minutit, märgitakse peatunuks, avaneb leid „agent peatunud“ ning akna avanud administraatorit ja meeskonna administraatoreid hoiatatakse.

## Akna lõpp

Käitaja ei alusta uut tööd ja palub akna avanud administraatoril valida kahe vastuse vahel. Jätka lubab käimasoleval ülesandel lõpule jõuda kõige rohkem 2 tunniga ja eemaldab seejärel konteineri. Eemalda kohe eemaldab selle otsekohe. Mõlemal juhul võti kustutatakse ja agendi vestlusajalugu säilib.

## Riskid

Kui keegi ei jälgi, võib agent teenuse peatada, kustutada andmeid, mida parandus puudutab, või rakendada vale muudatuse. Rediacc kasutab tehisintellekti ja tehisintellekt võib eksida. Rediacci tingimused kehtivad kõigele, mida agent aknas teeb.

Andmekaoga sammud ei kuulu kunagi akna, lubatud hulga ega loa alla. Igaüks küsib oma küsimuse, kui seda täidetakse. Režiim jääb igas paigalduses välja lülitatuks, kuni kehtiv nõusolekutekst on Rediacci poolt üle vaadatuks märgitud, ja seni on valik selle põhjusega keelatud.

## Püsiv masinavõti

Organisatsiooni omanik saab valida masinas hoitava võtme, mis avab organisatsiooni võtme koopia järelevalveta kontrollideks ilma aknata. Sellel on sama automaatselt ohutu piir ja sama ülevaatusvärav.

Ohutekst on rangem: kuni tühistamiseni saab masinas olev võti lugeda organisatsiooni kõiki seadistusi. Nõusolek salvestatakse eraldi ja võti on loetletud nupuga **Tühista**. Varastatud võti on rikkumine ning omanikku teavitatakse rikkumisteatega. Luba see ainult masinas, mis on füüsiliselt ja haldusmõttes usaldatud.

## Seotud

- [Agentne haldus](/et/docs/agentic-operations)
- [Turvanõuanded](/et/docs/security-advisories)
- [Turvamudel](/et/docs/security-model)
