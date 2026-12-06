---
title: "Organisatsiooni turvalisus"
description: "Vaata, millistel liikmetel on kaheastmeline autentimine, nõua seda kogu organisatsioonilt ja taasta peatatud liige."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 13.2
language: et
sourceHash: "2f543883188c8ce5"
sourceCommit: "e9636003f5fe29386f92d4d7aa9e2dfd368212ec"
---

# Organisatsiooni turvalisus

Portaali leht Org turvalisus määrab kaitsed, mis kehtivad kõigile organisatsiooni liikmetele. See leht käsitleb liikmete kaheastmelise autentimise olekut ja kogu organisatsiooni kaheastmelise autentimise nõuet.

## Liikmete kaheastmelise autentimise olek

Omanikud ja adminid näevad lehel Tiim veergu 2FA. Iga liige näitab väärtust TOTP, Passkey või Puudub ning filter Ilma 2FA-ta loetleb ainult liikmed, kellel pole kumbagi. Liige, kes pole omanik ega admin, veergu ei näe ning liikmete päring jätab välja ära.

Passkey, mis on seotud liikme mis tahes configi identiteediga, loetakse teiseks faktoriks samamoodi nagu autentimisrakendus.

## Varukoodid

Kui 2FA seadistus on varukoodid kuvanud, märgib nupp Koodid salvestatud, et liige on need talletanud. Kinnitus tühistub, kui koodid luuakse uuesti. Turvakontrollnimekirja rida Varukoodid on salvestatud järgib seda kinnitust. Vt [Konto turvalisus ja API ülevaade](/et/docs/account-security).

## Kaheastmelise autentimise nõue

Omanik või admin lülitab lehel Org turvalisus sisse valiku Nõua kaheastmelist autentimist. Muudatus vajab kolme asja:

- Muudatuse tegijal on 2FA sisse lülitatud. Ilma selleta lükatakse päring tagasi.
- Tõstetud õigustega seanss.
- Armuaeg 1 kuni 30 päeva, vaikimisi 14. Armuaja hilisem muutmine ei liiguta käimasolevat tähtaega.

Sisselülitamisel on tähtaeg sisselülitamise hetk pluss armuaeg ning leht näitab seda kuupäeva enne muudatuse kinnitamist. Organisatsioonil, mis pole seadet kunagi muutnud, on nõue välja lülitatud.

Iga muudatus kirjutab sündmuse `org.security.setting_changed` vana ja uue väärtusega.

## Armuaeg ja peatamine

Iga liige ilma 2FA-ta on ühes kolmest olekust:

| Olek | Tähendus |
|---|---|
| Nõuetekohane | Tal on TOTP või passkey või ta on omanik. |
| Armuaeg | Tal pole kumbagi ja tähtaeg pole veel möödas. |
| Peatatud | Tal pole kumbagi ja tähtaeg on möödas. |

Liige, kes liitub pärast nõude sisselülitamist, saab täieliku armuaja liitumispäevast alates. Omanikke ei peatata kunagi.

Peatamine kehtib ainult sellele ühele organisatsioonile. Liikmesus, tiimid ja andmed säilivad ning sama inimene jääb täielikult ligi organisatsioonides, mis kaheastmelist autentimist ei nõua. Peatatud liikmele vastatakse igale organisatsiooni päringule koodiga `ORG_TWO_FACTOR_REQUIRED`: portaali lehed, configid, API tokenid ja agendi load. Sisselogimine, konto seaded, kaheastmelise autentimise seadistus, organisatsioonide loend, organisatsiooni vahetus ja organisatsioonist lahkumine jäävad kasutatavaks.

Portaalis näeb peatatud liige seadistusekraani koos lingiga konto seadetele. CLI-s peatub käsk reaga, mis nimetab organisatsiooni ja seadistuse URL-i.

## Meeldetuletusmeilid

Liikmed ilma 2FA-ta saavad meili nõude sisselülitamisel ning uuesti 7, 3 ja 1 päeva enne tähtaega. Kui armuaeg on 7 päeva või lühem, jäävad ära sisselülitamise meil ja meeldetuletused, mis langeksid enne seda: esimene meil on selle akna oma, kuhu sisselülitamine langeb, ehk 7 päeva meeldetuletus 4 kuni 7 päeva armuaja korral, 3 päeva meeldetuletus 2 kuni 3 päeva korral ja 1 päeva meeldetuletus 1 päeva korral. Pärast tähtaega järgneb üks peatamisteade. Omanikud ja adminid saavad tähtajal ühe kokkuvõtte peatatud liikmetest. Iga meil saadetakse ainult üks kord.

## Ligipääsu taastamine

Peatatud liige lülitab konto seadetes sisse TOTP või lisab passkey. Ligipääs naaseb järgmise päringuga, uuesti sisselogimata. Selle liikme tokenid ja agendi load hakkavad samal hetkel uuesti tööle.

Kaheastmelist autentimist nõudva organisatsiooni omanik ei saa oma 2FA-d välja lülitada. Kõigepealt tuleb nõue välja lülitada.

Nõude väljalülitamine kustutab tähtaja.
