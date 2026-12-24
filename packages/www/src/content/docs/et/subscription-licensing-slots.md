---
title: "Masinad ja klastrid"
description: "Mitut masinat litsents katab, miks uus masin on esimesed 7 päeva tasuta, mis juhtub üle piiri ja kuidas klastreid loetakse."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: et
sourceHash: "7ab98f3ff45440c6"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Masinad ja klastrid

Litsents katab kuni 5 masinat, milles töötavad sinu rakendused, kõik samal ajal. Lisatud masin on esimesed 7 päeva tasuta.

## Kuidas masinat loetakse

- Masin läheb arvesse alates kaheksandast päevast pärast esimest rakenduse litsentsi, kuni tal on kehtiv litsents.
- Korraga võib uusi masinaid olla nii palju, kui pakett katab, ja mitte kunagi üle 100, kui tellimuses pole teisiti. Uus töö veel ühel masinal lükatakse tagasi ja midagi ei looda. Oma andmete taastamine toimib seal ikkagi; vanema `rdc` uuenda enne.
- Masinat tuntakse riistvara ja süsteemi identiteedi järgi. Uuele riistvarale viidud masin jääb samaks masinaks 40 päeva, tasuta paketil, mille eest pole kunagi makstud, 72 tundi. Uuesti paigaldatud süsteem on uus masin.
- Masin, mis ainult hoiab saadetud ja kunagi käivitamata koopiat, arvesse ei lähe.

| Pakett | Kaetud masinad | Uusi masinaid korraga |
|---|---|---|
| Tasuta konto | 2 | 2 |
| Professional, tingimustele vastajale tasuta | 3 (1, kuni kinnitamine on lõppenud) | 3 (1) |
| Professional | 5 litsentsi kohta | sama arv |
| Business | 5 litsentsi kohta | sama arv, kõige rohkem 100 |
| Enterprise | 5 litsentsi kohta või tellimuse arv | 100 või tellimuse arv |

## Eemalda masin

Eemalda masin, mida enam ei kasuta, ja selle koht vabaneb kohe. Mis selles töötab, töötab edasi. Kui see on 7 päeva pärast ikka kasutusel, tuleb see järgmise uuenduse või varukoopiaga ise tagasi ja läheb jälle arvesse. Omanik või administraator saab masina eemaldada ja selle 24 tunni jooksul tagasi võtta. Esimese 7 päeva jooksul saab masina eemaldada ka see, kes selle lisas.

## Üle piiri

| Millal | Mis ootab | Mis jätkub |
|---|---|---|
| Alates päevast, mil masin läheb arvesse ja pakett on täis | Uus töö üleliigsetel masinatel: loomine, kopeerimine, siia teisaldamine, proovitaastamine | Töötavad rakendused, taaskäivitused, uuendused, varundamine |
| 30 päeva pärast | Sama töö kõigil masinatel | Sama ning rakenduse teisaldamine kaetud masinasse |
| Oma andmete taastamine | Ei oota kunagi. Vanema `rdc` uuenda enne | Toimib igas masinas |
| Tagasi paketi piirides | Mitte midagi | Kõik, kohe |

Üleliigsed on viimasena lisatud masinad, kui omanik või administraator ei vali teisi. Omanik saab e-kirja uue, üleliigseks muutuva masina 5. päeval, piiri ületamise päeval ning 7 ja 23 päeva hiljem. Kui arvestus tundub vale, vasta e-kirjale: inimene kontrollib seda ja 30 päeva peatuvad.

## Kuised hoidla litsentsi väljastused

Portaali kasutuse leht ja `rdc plan status -m <machine>` näitavad jooksva kalendrikuu arvu (UTC). Rakendus läheb arvesse üks kord masina ja kuu kohta. Järgmine litsents samale rakendusele samas masinas, näiteks käsuga `rdc plan refresh`, ei lähe arvesse. Arvesse ei lähe ka masina enda uuendused ega ebaõnnestunud katsed.

## Klastrid

Klasterdamine kuulub Enterprise'i lepingu juurde, mille saab kohalikult sertifitseeritud partnerilt või otse Rediaccilt. See pole iseteenindusvalik.

1. **Sõlm on masin.** Klastrit ennast ei loeta.
2. **Ehitamine on tasuta.** Sõlm läheb arvesse, kui sinna paigutatakse rakendus, ja selle esimesed 7 päeva on tasuta nagu igal masinal.
3. **Klastri hargnemine olemasolevatel sõlmedel** ei lisa masinat.
4. **Klastri vähendamine** või hävitamine vabastab selle sõlmede kohad.

Klastrite aktiveerimiste arvud lepitakse kokku tellimuses. Selle vestluse alustamiseks vaata [Kontakt](/et/contact).

## Seotud

- [Tellimus ja litsentsid](/et/docs/subscription-licensing)
- [Litsentsi uuendamine masinates](/et/docs/subscription-licensing-renewal)
