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
sourceHash: "d1e215c6bfe4cba4"
sourceCommit: "e9636003f5fe29386f92d4d7aa9e2dfd368212ec"
---

# Organisatsiooni turvalisus

Portaali leht Org turvalisus määrab kaitsed, mis kehtivad kõigile organisatsiooni liikmetele. See leht käsitleb liikmete kaheastmelise autentimise olekut, kogu organisatsiooni kaheastmelise autentimise nõuet, portaali seansside, tokenite, agentide volituste ja järelevalveta akende piiranguid, kutsutavaid domeene ning kohustuslikke turvakirju.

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

## Seansi piirangud

Kaart Portaali seansi piirangud määrab, kui kaua portaali seanss kestab:

- **Jõudeoleku ajalõpp.** 15 kuni 10 080 minutit ilma klahvivajutuse ja kursori liikumiseta. Avatud vahelehe taustapäringud tegevuseks ei loe.
- **Seansi eluiga.** 1 kuni 8760 tundi pärast sisselogimist, olgu tegevust või mitte.

Mõlemad piirangud on vaikimisi väljas ja tühi väli lülitab piirangu välja. Mitme organisatsiooni liikmele kehtib neist kõige rangem piirang.

Portaal uuendab oma seanssi vähemalt iga 15 minuti järel ja iga uuendus kontrollib mõlemat piirangut. Piirangu ületanud seanss lõpeb, sisselogimisleht nimetab põhjuse (jõudeolek või eluiga) ja kirjutatakse sündmus `auth.session.expired`. CLI sisselogimised on API tokenid, seega kehtib neile hoopis allpool toodud tokenite piirang.

## Tokenite, volituste ja järelevalveta töö piirangud

Kaart Tokenite, volituste ja järelevalveta töö piirangud määrab, kui kaua iga juurdepääs organisatsioonis kõige kauem kehtib:

| Piirang | Vahemik | Vaikimisi |
|---|---|---|
| API tokeni maksimum | 1 kuni 365 päeva | 365 päeva |
| Iga API token peab aeguma | sees või väljas | väljas |
| Agendi volituse maksimum | 1 kuni 30 päeva | 30 päeva |
| Järelevalveta akna maksimum | 0 kuni 24 tundi, 0 lülitab välja | 24 tundi |

Piirangut ületav päring lükatakse tagasi koodiga `ORG_TTL_FLOOR`, mis nimetab maksimumi: liiga pika elueaga API token, aegumata token ajal, mil aegumine on nõutud, liiga pika elueaga agendi volitus või maksimumist pikem järelevalveta aken. Uus agendi volitus kehtib 7 päeva või maksimumini, kui see on lühem. Maksimum 0 tundi lükkab tagasi iga järelevalveta akna. CLI sisselogimistoken lõpeb hiljemalt API tokeni maksimumi juures.

Piirangu langetamine lühendab ka juba väljastatut. Iga pikem API token ja agendi volitus lõpeb uue maksimumi möödudes alates praegusest hetkest ning avatud järelevalveta aken lõpeb oma algushetk pluss uus maksimum. Aegumise nõudmine annab igale aegumata tokenile lõpu maksimumi möödudes alates praegusest. Midagi ei pikendata kunagi.

## Kutsutavad domeenid

Kaart Kutsutavad domeenid piirab, kes saab liituda. Kui loend on määratud, lükatakse tagasi kutse loendist väljaspool olevale aadressile ja ka sellise aadressiga kutse vastuvõtmine, mõlemal juhul koodiga `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` lubab ainult example.com aadresse.
- `*.example.com` lubab alamdomeene, näiteks `eu.example.com`, kuid mitte example.com ennast ega jäljendust, näiteks `example.com.evil.io`.
- Võrdlus ei arvesta suur- ja väiketähti.

Tühi loend lubab mis tahes domeeni ja see on vaikimisi. Loendist väljapoole jäävad senised liikmed jäävad liikmeteks ning partnerikutseid ei kontrollita.

## Kohustuslikud turvakirjad

Viis turvakirja on iga kasutaja jaoks valikulised: sisselogimine uuest seadmest, seadme kood kinnitatud, API token loodud, lukustus ebaõnnestunud sisselogimiste järel ja seanss tühistatud. Organisatsioon võib neist mis tahes kohustuslikuks teha. Liige, kes on kirjast loobunud, saab kohustusliku kirja ikkagi ning leht Teavitused näitab selle lülitit lukustatuna koos seda nõudva organisatsiooni nimega. Kasutaja, kes ühtegi sellisesse organisatsiooni ei kuulu, säilitab oma valiku.
