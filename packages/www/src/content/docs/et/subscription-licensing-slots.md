---
title: "Masinad ja klastrid"
description: "Mitut masinat litsents katab, miks uus masin on esimesed 7 päeva tasuta, mis juhtub üle piiri ja kuidas klastreid loetakse."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: et
sourceHash: "fe45ab4fe73577b3"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Masinad ja klastrid

Litsents katab kuni 5 masinat, milles töötavad kliendi rakendused, kõik samal ajal. Uus masin on esimesed 7 päeva tasuta, nii et lühike test, kolimine või asendus teises masinas ei vaja lisalitsentsi. Paketi litsentside arv on [hinnalehel](/et/pricing).

## Kuidas masinat loetakse

<!-- proof: machine-limits, machine-judgement -->

- Masin läheb arvesse alates kaheksandast päevast pärast esimest rakenduse litsentsi ja seni, kuni mõnel selles oleval rakendusel on litsents, mille uuendamise tähtpäev ei ole möödunud.
- Korraga võib uusi masinaid olla nii palju, kui pakett katab, ja mitte kunagi üle 100, kui tellimuses pole teisiti. Uus töö veel ühel masinal lükatakse tagasi ja midagi ei looda. Kliendi enda andmete taastamine toimib seal ikkagi; vanem `rdc` tuleb enne uuendada.
- Masinat tuntakse riistvara ja süsteemi identiteedi järgi. Uuele riistvarale viidud masin jääb samaks masinaks, kui selle litsentsi värskendatakse 40 päeva jooksul alates väljastamisest või tasuta paketil, mille eest pole kunagi makstud, 72 tunni jooksul alates väljastamisest. Uuesti paigaldatud süsteem on uus masin.
- Masin, mis ainult hoiab saadetud ja kunagi käivitamata koopiat, arvesse ei lähe.

| Pakett | Kaetud masinad | Uusi masinaid korraga |
|---|---|---|
| Tasuta konto | 2 | 2 |
| Professional, tingimustele vastajale tasuta | 3 (1, kuni kinnitamine on lõppenud) | 3 (1) |
| Professional | 5 litsentsi kohta | sama arv |
| Business | 5 litsentsi kohta | sama arv, kõige rohkem 100 |
| Enterprise | 5 litsentsi kohta või tellimuse arv | 100 või tellimuse arv |

## Masina eemaldamine

<!-- proof: new-work-judgement -->

Kui masinat enam ei kasutata, saab selle eemaldada ja selle koht vabaneb kohe. Kõik, mis selles töötab, töötab edasi: rakendused, litsentside uuendamine, varundamine ja kliendi enda andmete taastamine. Ainult uus töö ootab seal 7 päeva. Kui masin on 7 päeva pärast veel kasutusel, tuleb see ise tagasi ja läheb uuesti arvesse. Väljalülitatud masin jääb eemaldatuks. Omanik või administraator saab eemaldada iga masina ja selle 24 tunni jooksul tagasi võtta. Esimese 7 päeva jooksul saab masina eemaldada ka see, kes selle lisas, ja eemaldamise samamoodi tagasi võtta.

## Üle piiri

<!-- proof: machine-judgement, new-work-judgement -->

Kui masinaid on rohkem, kui pakett katab, ei peatu miski, mis töötab, ja lisatasu ei ole.

| Millal | Mis ootab | Mis jätkub |
|---|---|---|
| Alates päevast, mil masin läheb arvesse ja pakett on täis | Uus töö üleliigsetel masinatel: loomine, kopeerimine, sinna teisaldamine, proovitaastamine | Töötavad rakendused, taaskäivitused, uuendused, varundamine |
| 30 päeva pärast | Sama töö kõigil masinatel | Sama ning rakenduse teisaldamine kaetud masinasse |
| Kliendi enda andmete taastamine | Ei oota kunagi. Vanem `rdc` tuleb enne uuendada | Toimib igas masinas, ka eemaldatud masinas |
| Tagasi paketi piirides pärast masina eemaldamist või litsentsi lisamist | Mitte midagi | Kõik, kohe |

Üleliigsed on viimasena lisatud masinad, kui omanik või administraator ei vali teisi. Omanik saab e-kirja uue, üleliigseks muutuva masina 5. päeval, piiri ületamise päeval ning 7 ja 23 päeva hiljem. Kolm viimast nimetavad üleliigsed masinad ja päeva, millest alates jääb uus töö ootele kõigis masinates. See ajavahemik algab e-kirjast paketi piiri ületamise kohta. Kui arvestus tundub vale, võib e-kirjale vastata või kirjutada [toele](/et/contact): inimene kontrollib seda. Kuni vastuseni ei oota ükski töö arvestuse tõttu ja 30 päeva peatuvad.

## Kuised hoidla litsentsi väljastused

Portaali kasutuse leht ja `rdc plan status -m <machine>` näitavad jooksva kalendrikuu arvu (UTC). Rakendus läheb arvesse üks kord masina ja kuu kohta. Järgmine litsents samale rakendusele samas masinas, näiteks käsuga `rdc plan refresh`, ei lähe arvesse. Arvesse ei lähe ka masina enda uuendused ega ebaõnnestunud katsed.

## Klastrid

Klasterdamine kuulub Enterprise'i lepingu juurde, mille saab kohalikult sertifitseeritud partnerilt või otse Rediaccilt. See pole iseteenindusvalik.

1. **Sõlm on masin.** Klastrit ennast ei loeta, kuid iga sõlm, milles töötavad rakendused, läheb arvesse.
2. **Ehitamine on tasuta.** Klastri loomine, sõlmede liitmine ja juhttasandi püstitamine ei vaja litsentsi. Sõlm läheb arvesse, kui sinna paigutatakse rakendus, ja selle esimesed 7 päeva on tasuta nagu igal masinal.
3. **Klastri hargnemine olemasolevatel sõlmedel** ei lisa masinat. Iga hargnenud klastri hoidla saab esmakasutusel oma litsentsi.
4. **Klastri vähendamine** või hävitamine vabastab selle sõlmede kohad.
5. **Kasv ei peata midagi.** Klaster, milles on rohkem sõlmi, kui pakett katab, töötab edasi. Uus töö ootab, nagu on kirjeldatud jaotises [Üle piiri](#over-the-limit).

Klastrite masinate arv lepitakse kokku tellimuses. Selle vestluse alustamiseks vaata [Kontakt](/et/contact).

## Seotud

- [Tellimus ja litsentsid](/et/docs/subscription-licensing)
- [Litsentsi uuendamine masinates](/et/docs/subscription-licensing-renewal)
