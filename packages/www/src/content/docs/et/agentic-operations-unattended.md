---
title: Järelevalveta aken ja masinavõti
description: "Lase agendil öö läbi edasi töötada, kui kedagi pole kohal: 8-, 12- või 24-tunnine aken või masinavõti ning kummagi riskid."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: et
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Vaikimisi ei juhtu meeskonna masinates midagi, kui kedagi pole kohal. Meeskonna administraator saab lubada agendil töötada edasi järelevalveta kindla akna jooksul ja organisatsiooni omanik saab selle asemel valida masinavõtme, mis töötab kõige rohkem 30 päeva. Mõlemad kehtivad ainult automaatselt ohutute parandustele ([Agentne haldus](/et/docs/agentic-operations#findings)).

## Akna avamine

1. Avamisel märgib meeskonna administraator ruudu **Lase agendil töötada, kui kedagi pole siin**.
2. Vali 8, 12 või 24 tundi.
3. Loe allolevat hoiatust ja märgi selle ruut. See algab märkimata ning aken avaneb alles pärast selle märkimist. Nõusolek salvestatakse teksti versiooni, aja, kasutaja ja organisatsiooniga. Uus teksti versioon küsib enne järgmist kasutust uuesti.

Akna ajal:

- Käitaja avab oma töömälus kinnitatud masinad ja hoidlad ning konfiguratsiooni SSH-võtme ja seaded ([üksikasjad](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Kinnitus on kontoserveris pitseeritult, kuni see aegub.
- See käivitab kontrollid meeskonna intervalliga ja rakendab ainult automaatselt ohutuid parandusi.
- Iga muu parandus ja iga valik, mis võib andmeid kaotada, ootab küsimuskaardina automatiseeritud vestluses ning meeskonna administraatorid saavad teate ja häire.
- Käitaja annab aru iga 2 minuti järel. Aken, mis on vaikinud 10 minutit, märgitakse peatunuks, avaneb leid „agent peatunud“ ning akna avanud administraatorit ja meeskonna administraatoreid hoiatatakse.

## Akna lõpp

Käitaja ei alusta uut tööd ja palub akna avanud administraatoril valida kahe vastuse vahel. **Jätka, kuni praegune ülesanne on lõpetatud (kuni 2 tundi)** lubab käimasoleval ülesandel jätkuda, kuni see on valmis, hiljemalt kinnituse aegumiseni, ja eemaldab seejärel konteineri. **Eemalda konteiner kohe** eemaldab selle otsekohe. Kui töö on lõppenud, loobub käitaja konfiguratsiooni avatud osadest. Agendi vestlusajalugu säilib.

## Riskid

Kui keegi ei jälgi, võib agent teenuse peatada, kustutada andmeid, mida parandus puudutab, või rakendada vale muudatuse. Rediacc kasutab tehisintellekti ja tehisintellekt võib eksida. Rediacci tingimused kehtivad kõigele, mida agent aknas teeb.

Andmekaoga sammud ei kuulu kunagi akna, lubatud hulga ega loa alla. Igaüks küsib oma küsimuse, kui seda täidetakse. Režiim jääb igas paigalduses välja lülitatuks, kuni kehtiv nõusolekutekst on Rediacci poolt üle vaadatuks märgitud, ja seni on valik selle põhjusega keelatud.

## Masinavõti

Organisatsiooni omanik saab valida võtme, mida hoiab masin, järelevalveta kontrollideks ilma aknata. See avab kinnitatud masinad ja hoidlad ning konfiguratsiooni SSH-võtme ja seaded ega sisalda organisatsiooni võtit. Sellel on sama automaatselt ohutu piir ja sama ülevaatusvärav.

Ohutekst on rangem: kuni see tühistatakse või aegub (hiljemalt 30 päeva pärast), saab masinas olev võti avada kinnitatud masinad ja hoidlad koos nende saladustega. Nõusolek salvestatakse eraldi ja võti on loetletud nupuga **Tühista**. Varastatud võti on rikkumine ning omanikku teavitatakse rikkumisteatega. Luba see ainult masinas, mis on füüsiliselt ja haldusmõttes usaldatud.

## Seotud

- [Agentne haldus](/et/docs/agentic-operations)
- [Turvanõuanded](/et/docs/security-advisories)
- [Turvamudel](/et/docs/security-model)
