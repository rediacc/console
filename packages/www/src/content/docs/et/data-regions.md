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
sourceHash: "5f34880b7a0065fa"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

# Andmeregioonid

Konto luuakse ühes andmeregioonis ja selle andmeid hoitakse selle regiooni salvestusruumis. Valik on püsiv: kontot ei saa teise regiooni viia ja migratsiooniteed pole. Regioon peaks järgima seda, kus andmed peavad õiguslikult asuma, mitte seda, kus serverid täna on.

## Regioonid

| Regioon | Domeen | Asukoht |
|---|---|---|
| Euroopa (EU) | `eu.rediacc.cloud` | Euroopa Liit |
| Ameerika Ühendriigid (US) | `us.rediacc.cloud` | Põhja-Ameerika ida |
| Aasia ja Vaikse ookeani piirkond | `asia.rediacc.cloud` | Aasia ja Vaikse ookeani piirkond |

Asukoht on Cloudflare'i regioon, mitte andmekeskuse linn, ja Cloudflare, mis on USA ettevõte, linna ei luba.

Toode töötab domeenidel `rediacc.cloud`. Dokumentatsioon ja turundussait asuvad aadressil `www.rediacc.com`, mille regioonivalija soovitab registreerimisel regiooni külastaja asukoha järgi ning suunab sisselogimisel konto regiooni pärast lühikest, tühistatavat loendust. Ettevõtted, kellel on oma juurutus, kasutavad valija valikut „Enterprise customer?“. Regiooni leidmiseks saadetakse ainult e-posti domeen ja aadress ainult eeltäidab sisselogimislehe.

## Mis regiooni jääb

- **Konto andmed:** e-post, nimi, organisatsioon, meeskonna liikmesus, masinate nimed ja auditilogi. Need on Cloudflare'is loetavad.
- **Arvelduse ja tellimuse kirjed:** pakett, aktiveerimised ja litsentside väljastused.
- **Krüptitud konfiguratsiooniplokid:** kliendis krüptitud, serverile loetamatud.
- **Majutatud varukoopiad:** enne üleslaadimist krüptitud kliendi käes olevate võtmetega.
- **Tehingu e-post:** paroolide lähtestused, võlulingid ja teavitused, saadetakse regionaalsest lõpp-punktist. Aasia ja Vaikse ookeani piirkond kasutab EU lõpp-punkti.

## Mis on globaalne

- **CLI väljalaske artefaktid:** avalikud binaarfailid globaalses CDN-is.
- **Turundussait ja dokumentatsioon:** serveeritakse kogu maailmas servakohtadest.

## Infrastruktuur regiooni kohta

| Komponent | EU | US | Aasia ja Vaikse ookeani piirkond |
|---|---|---|---|
| Andmebaas | Ida-Euroopa vihje | Põhja-Ameerika ida vihje | Aasia ja Vaikse ookeani piirkonna vihje |
| Konfiguratsiooni-, varukoopia- ja auditisalv | EU jurisdiktsioon (garanteeritud) | Jurisdiktsioon puudub (parim pingutus) | Jurisdiktsioon puudub (parim pingutus) |
| E-post | Frankfurt | Virginia | Frankfurt |

EU regioonis on konfiguratsioonide, varukoopiate ja auditilogi salvestus seotud garanteeritud jurisdiktsiooniga, mida Cloudflare jõustab kõva piiranguna. Andmebaasi paigutus ning US ja Aasia ja Vaikse ookeani piirkonna salvestus kasutavad asukohavihjeid, mis on parima pingutuse alusel. Cloudflare ei garanteeri, et need töötavad vihjatud regioonis.

Cloudflare jääb USA seaduste alla kuuluvaks USA ettevõtteks. Iga kontoga pakett saab kontoteenust käitada ka oma serveris: vaata [On-Premise paigaldus](/et/docs/on-premise).

Igal regioonil on oma andmebaas ja salvestus ning regioonidevahelisi päringuid pole. Kolm andmevoogu ületavad neid. Aasia ja Vaikse ookeani piirkonna e-post väljub EL-i otspunktist. Kõigi regioonide telemeetria läheb ühte EL-i otspunkti. Kui organisatsioon on nõustunud Rediacc AI kohta käiva tekstiga, lähevad tema vestlused Cloudflare'i ülemaailmse võrgu kaudu Anthropicule. Anthropic võib neid töödelda Ameerika Ühendriikides, Euroopas, Aasias ja Austraalias ning säilitab andmeid Ameerika Ühendriikides. Üksikasjad on [andmetöötlusleppes](/et/data-processing-agreement).

## Konfiguratsiooni krüptimine

Konfiguratsiooniplokid krüptitakse kliendis enne üleslaadimist, seega hoiab server ainult šifritesti. Üks organisatsiooni võti krüptib iga konfiguratsiooni ja iga liige avab selle pääsuvõtme või taastekoodiga. Server ei hoia seda võtit kunagi. Vaata [Konfiguratsioonisalv](/et/docs/config-storage).

## Vastavuse ülevaateks

- Kasutajakonto on täpselt ühes regioonis.
- Igal regioonil on oma andmebaas ja salvestusämber.
- Rediacc salvestab organisatsiooni võtit ainult pitseeritud kujul ega saa seda avada. Majutatud käsuteenus saab nende konfiguratsiooni osade võtmed, mida see avab ([millised osad ja kui kauaks](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Seotud

- [GDPR-i vastavus](/et/docs/legal-gdpr)
- [Andmesuveräänsus](/et/docs/legal-data-sovereignty)
- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Kontohaldus](/et/docs/account-management)
