---
title: "Õhkvaakumiga uuendamine ja audit"
description: "Uuenda delegeerimissertifikaati ilma väljuva ligipääsuta, tuvasta jagatud sertifikaadid ja seadista e-post kohapealsetele serveritele."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: et
sourceHash: "e0bfa479a963d287"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Õhkvaakumiga uuendamine ja audit

Kohapealne paigaldus ilma väljuva HTTPS-ligipääsuta uuendab oma delegeerimissertifikaati käsitsi liigutatava allkirjastatud faili kaudu.

## Sertifikaadi uuendamine võrguühenduseta

1. Vali kohapealse administraatori lehel **Laadi alla uuendustaotlus**. Fail sisaldab kohaliku ahela positsiooni ja on paigalduse poolt allkirjastatud.
2. Liiguta fail portaaliligipääsuga masinasse, USB-pulga või krüptitud e-postiga.
3. Vali portaalis aadressil **/account/delegation-certs** **Laadi üles uuendustaotlus** ja vali fail.
4. Laadi uus sertifikaat alla ja liiguta see tagasi kohapealsesse serverisse.
5. Laadi see üles kohapealse administraatori lehel.

Ülesvool lükkab tagasi taotluse, mis on vanem kui 7 päeva, allkirjastati teise võtmega kui aktiivne sertifikaat või millel pole uuendatavat aktiivset sertifikaati. Ahela mittesobivuse tõttu tagasi lükatud taotlus on tuvastatud hargnemine (allpool). Tagasi lükatud taotlus jätab praeguse sertifikaadi paika.

Paigaldus väljastab litsentse edasi, kuni fail on teel. Kui uus sertifikaat on üles laaditud, aktsepteerib paigaldus selle, kui see seostub kohaliku pearaamatu tuntud punktiga. Sertifikaat, mis on kohalikust ahelast ees või sellega ei nõustu, lükatakse tagasi koodiga `chain-ahead` või `chain-fork`. Kirjutuskülmutust pole vaja.

## Hargnemise tuvastamine

Kaks serverit, mis töötavad ühe sertifikaadiga, loovad kaks erinevat ahelat. Uuendatud sertifikaat nimetab seda taotlenud serveri ahelapositsiooni ja server, mille enda ahel sellega ei sobi, keeldub sellest koodiga `chain-ahead` või `chain-fork`. Ülesvool keeldub uuendusest koodiga `CHAIN_FORK_DETECTED`, kui teatatud positsioon on vastuolus litsentsiga, mille ta ise tellimusele väljastas. Kohapealse serveri väljastatud litsentse ta ei näe, seega ei märka ta iga jagatud sertifikaati.

## Audit soovi korral

Uuenduste vahel automaatset auditit ei ole. Kui ahelas on kahtlusi, saab Rediacci tugi võrrelda sinu saadetud ahelapositsioone oma kirjega. Vastus on kehtiv või esimene järjenumber, kus need erinevad.

## E-posti transport

Kohapealne server saadab konto e-posti (võlulingid, parooli lähtestused, turvateated) ühe kahest transpordist, mis valitakse käivitamisel muutujaga `EMAIL_TRANSPORT`.

| Transport | Seaded |
|---|---|
| `ses` (vaikimisi) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Sobib iga SMTP-server, näiteks Exchange, Postfix, SendGrid või Mailgun. Mallid on transportide lõikes identsed.

## Seotud

- [Delegeerimissertifikaadid](/et/docs/license-chain-delegation)
- [Litsentsiahelad ja delegeerimine](/et/docs/license-chain)
- [Kohapealne paigaldus](/et/docs/on-premise)
