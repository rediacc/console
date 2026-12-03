---
title: "Andmeregioonid"
description: "Kus konto andmeid hoitakse, mida regiooni kohta garanteeritakse ja kuidas regionaalne andmete asukoht töötab."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: et
sourceHash: "5c388d4b0080063f"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Andmeregioonid

Konto luuakse ühes andmeregioonis ja kõik selle andmed jäävad sinna. Valik on püsiv: kontot ei saa teise regiooni viia ja migratsiooniteed pole. Regioon peaks järgima seda, kus andmed peavad õiguslikult asuma, mitte seda, kus serverid täna on.

## Regioonid

| Regioon | Domeen | Asukoht |
|---|---|---|
| Euroopa (EU) | `eu.rediacc.cloud` | Euroopa Liit |
| Ameerika Ühendriigid (US) | `us.rediacc.cloud` | Põhja-Ameerika ida |
| Aasia ja Vaikse ookeani piirkond | `asia.rediacc.cloud` | Aasia ja Vaikse ookeani piirkond |

Asukoht on Cloudflare'i regioon, mitte andmekeskuse linn, ja Cloudflare linna ei luba.

Toode töötab domeenidel `rediacc.cloud`. Dokumentatsioon ja turundussait asuvad aadressil `www.rediacc.com`, mille regioonivalija soovitab registreerimisel regiooni külastaja asukoha järgi ning suunab sisselogimisel konto regiooni pärast lühikest, tühistatavat loendust. Ettevõtted, kellel on oma juurutus, kasutavad valija valikut „Enterprise customer?“. Regiooni leidmiseks saadetakse ainult e-posti domeen ja aadress ainult eeltäidab sisselogimislehe.

## Mis regiooni jääb

- **Konto andmed:** e-post, nimi, organisatsiooni ja meeskonna liikmesus.
- **Arvelduse ja tellimuse kirjed:** plaan, aktiveerimised ja litsentside väljastused.
- **Krüptitud konfiguratsiooniplokid:** kliendis krüptitud, serverile loetamatud.
- **Tehingu e-post:** paroolide lähtestused, võlulingid ja teavitused, saadetakse regionaalsest lõpp-punktist. Aasia ja Vaikse ookeani piirkond kasutab EU lõpp-punkti.

## Mis on globaalne

- **CLI väljalaske artefaktid:** avalikud binaarfailid globaalses CDN-is.
- **Turundussait ja dokumentatsioon:** serveeritakse kogu maailmas servakohtadest.
- **Maksed:** käsitleb Stripe oma andmetöötluslepingu all.

## Infrastruktuur regiooni kohta

| Komponent | EU | US | Aasia ja Vaikse ookeani piirkond |
|---|---|---|---|
| Andmebaas | Ida-Euroopa vihje | Põhja-Ameerika ida vihje | Aasia ja Vaikse ookeani piirkonna vihje |
| Konfiguratsioonisalv | EU jurisdiktsioon (garanteeritud) | Jurisdiktsioon puudub (parim pingutus) | Jurisdiktsioon puudub (parim pingutus) |
| E-post | Frankfurt | Virginia | Frankfurt |

Garanteeritud jurisdiktsiooniga on seotud ainult EU konfiguratsioonisalv, mida Cloudflare jõustab kõva piiranguna. Andmebaasi paigutus ning US ja Aasia ja Vaikse ookeani piirkonna salvestus kasutavad asukohavihjeid, mis on parima pingutuse alusel. Cloudflare ei garanteeri, et need töötavad vihjatud regioonis.

Iga regioon käitab sõltumatut infrastruktuuri. Regioonidevahelisi päringuid ega andmevoogusid pole.

## Konfiguratsiooni krüptimine

Konfiguratsiooniplokid krüptitakse kliendis enne üleslaadimist, seega hoiab server ainult šifritesti. Üks organisatsiooni võti krüptib iga konfiguratsiooni ja iga liige avab selle passkey või taastekoodiga. Server ei hoia seda võtit kunagi. Vaata [Konfiguratsioonisalv](/et/docs/config-storage).

## Vastavuse ülevaateks

- Kasutajakonto on täpselt ühes regioonis.
- Igal regioonil on oma andmebaas ja salvestusämber.
- Stripe'i veebikonksu sündmused jõuavad kõigile regionaalsetele töölistele, kuid neid töötleb ainult regioon, kellele kliendikirje kuulub.
- Konfiguratsiooni krüptimisvõtmed ei lahku kunagi kliendi seadmest.

## Seotud

- [GDPR-i vastavus](/et/docs/legal-gdpr)
- [Andmesuveräänsus](/et/docs/legal-data-sovereignty)
- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Kontohaldus](/et/docs/account-management)
