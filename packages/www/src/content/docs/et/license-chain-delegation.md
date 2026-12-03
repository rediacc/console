---
title: "Delegeerimissertifikaadid"
description: "Kehtivusreeglid, ühe aktiivse sertifikaadi piirang ja portaali töövoog kohapealsete paigalduste delegeerimissertifikaatidele."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: et
sourceHash: "5e8e524ab767ac3f"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Delegeerimissertifikaadid

Delegeerimissertifikaat volitab kohapealset paigaldust allkirjastama litsentse oma võtmega, tellimuse piirides. Organisatsioonid, kelle masinad jõuavad Rediacci kontoserverini, seda ei vaja. Portaali leht aadressil **/account/delegation-certs** on nähtav igale kliendile ja ainult kehtivuspiirid erinevad plaani järgi.

## Mida sertifikaat kannab

Sertifikaat nimetab tellimuse ja põletab sisse selle plaani piirangud: masinad, hoidla suurus ja kuised väljastused. Samuti seab see ülempiiri väljastuste koguarvule, kohapealse serveri avaliku võtme, ahela alguspunkti ja kehtivusakna. Rediacc allkirjastab selle, seega ei saa seda muuta.

## Kehtivus

| Plaan | Vaikimisi kehtivus | Lagi |
|---|---|---|
| Community | 15 päeva | 30 päeva |
| Professional | 60 päeva | 120 päeva |
| Business | 90 päeva | 180 päeva |
| Enterprise | 120 päeva | 365 päeva |

Vaikeväärtus kehtib, kui pikkust ei taotleta, ja lagi on pikim, mida saab taotleda. Tugi saab tellimusele seada kohandatud väärtuse, mis asendab nii vaikeväärtuse kui lae, vahemikus 1 kuni 365 päeva. Iga sertifikaat on piiratud ka tellimuse lõppkuupäeva pluss 3-päevase armuajaga, seega saavad kuutellimused arveldustsükliga joondatud sertifikaadid.

Loomisdialoog näitab kehtivat pikkust eelvaates ja ütleb, miks seda lühendati: plaani lagi, tellimuse ülekirjutus või tellimuse lõpp.

Automaatselt uuenevad paigaldused uuenevad, kui kehtivusest on jäänud umbes kolmandik, mitte kunagi hiljem kui seadistatud lävend.

## Üks aktiivne sertifikaat

Tellimusel on kõige rohkem üks aktiivne sertifikaat. Iga paigaldus jõustab oma kvoote oma kohaliku pearaamatu vastu, seega korrutaksid mitu sertifikaati kvooti ilma ühitamise võimaluseta. Keskkonnad, näiteks tootmine, vaheetapp ja avariitaaste, vajavad igaüks ühte tellimust.

Teise sertifikaadi loomine näitab dialoogi kahe valikuga:

- **Uuenda (soovitatav).** Pikendab olemasolevat ahelat. Juba väljastatud litsentsid töötavad edasi.
- **Tühista ja loo uus.** Alustab uut ahelat. Vana sertifikaadi all väljastatud litsentsid lõpetavad kontrollimise, kui selle kehtivus lõpeb. Kasuta ainult pärast üleminekut uuele paigaldusele teise võtmega või pärast kompromiteeritud võtit.

Loomine on piiratud 10 katsega 24 liikuva tunni jooksul tellimuse kohta, ebaõnnestunud katsed kaasa arvatud. Portaal näitab, millal uuesti proovida.

## Kes mida teha saab

| Toiming | Omanik | Administraator | Liige |
|---|---|---|---|
| Loetle, vaata, laadi alla | Jah | Jah | Jah |
| Loo, tühista, loo automaatuuenduse token, töötle õhkvaakumiga uuendus | Jah | Jah | Ei |

## Automaatse uuendamise lubamine

1. Ava **/account/delegation-certs** ja vali **Hangi automaatuuenduse token**.
2. Kopeeri väärtused `UPSTREAM_URL` ja `UPSTREAM_API_KEY` kohapealsesse faili `.env`.

Token on ainult uuendamiseks, ei aegu kunagi ning ei saa midagi muud lugeda ega muuta. Seda saab luua ainult sellel lehel. Keskkonnaseaded on lehel [Kohapealne paigaldus](/et/docs/on-premise).

## Seotud

- [Litsentsiahelad ja delegeerimine](/et/docs/license-chain)
- [Õhkvaakumiga uuendamine ja audit](/et/docs/license-chain-air-gapped)
- [Kohapealne paigaldus](/et/docs/on-premise)
