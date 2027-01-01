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
sourceHash: "72a446ccf3fef951"
sourceCommit: "f9bb989b1824d9644c153dc6b7509a8920e4c4ed"
---

# Organisatsiooni turvalisus

Portaali leht Org turvalisus määrab kaitsed, mis kehtivad kõigile organisatsiooni liikmetele. See leht käsitleb liikmete kaheastmelise autentimise olekut, kogu organisatsiooni kaheastmelise autentimise nõuet, portaali seansside, tokenite, agentide volituste ja järelevalveta akende piiranguid, kutsutavaid domeene, kohustuslikke turvakirju, kolme turbetaset, kontrollnimekirja, kinnipeetud muudatusi ja vastavuse eksporti.

## Liikmete kaheastmelise autentimise olek

Omanikud ja adminid näevad lehel Liikmed veergu 2FA. Iga liige näitab väärtust TOTP, Pääsuvõti või Puudub ning filter Ilma 2FA-ta loetleb ainult liikmed, kellel pole kumbagi. Liige, kes pole omanik ega admin, veergu ei näe ning liikmete päring jätab välja ära.

Passkey, mis on seotud liikme mis tahes configi identiteediga, loetakse teiseks faktoriks samamoodi nagu autentimisrakendus.

## Varukoodid

Kui 2FA seadistus on varukoodid kuvanud, märgib nupp `Olen oma koodid salvestanud`, et liige on need talletanud. Kinnitus tühistub, kui koodid luuakse uuesti. Turvakontrollnimekirja rida Varukoodid on salvestatud järgib seda kinnitust. Vt [Konto turvalisus ja API ülevaade](/et/docs/account-security).

## Kaheastmelise autentimise nõue

Omanik või admin lülitab lehel Org turvalisus sisse valiku Nõua kaheastmelist autentimist, või kinnitab selle pääsuvõtmega kaardil [assistendi vestluses](/et/docs/ai-console#portal-settings-in-the-chat). Muudatus vajab kolme asja:

- Muudatuse tegijal on 2FA sisse lülitatud. Ilma selleta lükatakse päring tagasi.
- Tõstetud õigustega seanss.
- Armuaeg 1 kuni 30 päeva, vaikimisi 14. Armuaja hilisem muutmine ei liiguta käimasolevat tähtaega.

Sisselülitamisel on tähtaeg sisselülitamise hetk pluss armuaeg ning leht näitab seda kuupäeva enne muudatuse kinnitamist. Organisatsioonil, mis pole seadet kunagi muutnud, on nõue välja lülitatud.

Iga muudatus kirjutab sündmuse `org.security.setting_changed` vana ja uue väärtusega. Nõude sisselülitamine või ajapikenduse lühendamine kehtib kohe; väljalülitamine või ajapikenduse pikendamine leevendab organisatsiooni kaitset, seega peetakse muudatus kinnitamiseks kinni (vaata [Kinnipeetud muudatused](#held-changes)).

## Armuaeg ja peatamine

Kui nõue on sisse lülitatud, on iga liige ühes kolmest olekust:

| Olek | Tähendus |
|---|---|
| Nõuetekohane | Tal on TOTP või pääsuvõti või ta on omanik. |
| Armuaeg | Tal pole kumbagi ja tähtaeg pole veel möödas. |
| Peatatud | Tal pole kumbagi ja tähtaeg on möödas. |

Liige, kes liitub pärast nõude sisselülitamist, saab täieliku armuaja liitumispäevast alates. Omanikke ei peatata kunagi.

Peatamine kehtib ainult sellele ühele organisatsioonile. Liikmesus, tiimid ja andmed säilivad ning sama inimene jääb täielikult ligi organisatsioonides, mis kaheastmelist autentimist ei nõua. Peatatud liikmele vastatakse igale organisatsiooni päringule koodiga `ORG_TWO_FACTOR_REQUIRED`: portaali lehed, configid, API tokenid ja agendi load. Sisselogimine, konto seaded, kaheastmelise autentimise seadistus, organisatsioonide loend, organisatsiooni vahetus ja organisatsioonist lahkumine jäävad kasutatavaks.

Portaalis näeb peatatud liige seadistusekraani koos lingiga konto seadetele. CLI-s peatub käsk reaga, mis nimetab organisatsiooni ja seadistuse URL-i.

## Meeldetuletusmeilid

Liikmed ilma 2FA-ta saavad meili nõude sisselülitamisel ning uuesti 7, 3 ja 1 päeva enne tähtaega. Kui armuaeg on 7 päeva või lühem, jäävad ära sisselülitamise meil ja meeldetuletused, mis langeksid enne seda: esimene meil on selle akna oma, kuhu sisselülitamine langeb, ehk 7 päeva meeldetuletus 4 kuni 7 päeva armuaja korral, 3 päeva meeldetuletus 2 kuni 3 päeva korral ja 1 päeva meeldetuletus 1 päeva korral. Pärast tähtaega järgneb üks peatamisteade. Omanikud ja adminid saavad tähtajal ühe kokkuvõtte peatatud liikmetest. Iga meil saadetakse ainult üks kord.

## Ligipääsu taastamine

Peatatud liige lülitab konto seadetes sisse TOTP või lisab pääsuvõtme. Ligipääs naaseb järgmise päringuga, uuesti sisselogimata. Selle liikme tokenid ja agendi load hakkavad samal hetkel uuesti tööle.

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

## Turbetasemed

Kaart Turbetase pakub kolme eelseadistust. Standardne on see, mis organisatsioonil on enne mis tahes muutmist, välja arvatud kaheastmelise autentimise armuaeg, mis on alguses 14 päeva. Tugevdatud ja Range seavad kumbki allpool toodud seadetele rangema alampiiri. Väärtused on kirjas nii, nagu vastavuse eksport need kirjutab: `off` tähendab piirangut pole, `none` tühja loendit ja `≤ 60` ülempiiri minutites.

| Seade | Ekspordi võti | Standardne | Karmistatud | Range |
|---|---|---|---|---|
| Nõua kahefaktorilist autentimist | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Kahefaktorilise autentimise ajapikendus (päeva) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Seansi tegevusetuse ajalimiit (minutit) | `session.idleMinutes` | `off` | `720` | `60` |
| Seansi kestus (tundi) | `session.absoluteHours` | `off` | `168` | `24` |
| API tokeni maksimaalne kehtivus (päeva) | `token.apiMaxDays` | `365` | `90` | `30` |
| API tokenid peavad aeguma | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Agendiloa maksimaalne kehtivus (päeva) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Järelevalveta akna maksimaalne kestus (tundi) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Kohustuslikud turvakirjad | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Hoidla tegevusetuse lukustuse maksimum (minutit) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Kinnitusakna maksimum (minutit) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Ohtlik lubamine | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Kutsu uuesti pärast võtmevahetust | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Täiendava kinnituse miinimum | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Tehisintellekti režiimid keelatud | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| SSH-pääsme ajahorisont (päeva) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Hoidla ülevõtmine teise organisatsiooni poolt | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Hoidla ülevõtmise seade määrab, kuidas teine tasuline organisatsioon saab üle võtta hoidla, mis on seotud selle organisatsiooniga: hoidla võtme tõendamisega, millele järgneb 7 või 30 päeva vastuväidete esitamiseks, või ainult omaniku või toe kinnitusel. Tõendamisega ülevõtmine ei ole veel saadaval, seega vajab üleandmine praegu igal tasemel seda kinnitust.

Tugevdatud ja Range muudavad ka mõned turvakirjad kohustuslikuks. Konfiguratsioonihoidla seaded kehtivad ainult organisatsioonile, kellel see on. Eelseadistus ei puuduta kunagi kontrollnimekirja kaitseid, näiteks pääsuvõtme nõuet või turvakontakti.

## Kohandatud ja täidetud tase

Kaart näitab praegust silti ja taset, mida organisatsioon täidab. Täidetud tase on kõrgeim tase, mille kõiki alampiire praegused väärtused järgivad. Silt on rakendatud tase seni, kuni selle iga alampiir peab. Kui seade muudetakse rakendatud taseme alampiirist leebemaks, muutub silt Kohandatuks, seade karmistamine üle taseme aga silti ei muuda. Kohandatud režiimis saab iga seadet eraldi muuta.

Organisatsioon, kes pole kunagi taset rakendanud, saab ühe korra märgi tasemest, mida ta täidab; ükski tema seade sealjuures ei muutu.

## Eelvaade ja rakendamine

Taseme valimine näitab enne mis tahes muutust eelvaadet: iga seade, mis muutub, koos vana ja uue väärtusega, ning mõju:

- kaheastmelise autentimiseta liikmed ja ajapikendus, mille nad saavad;
- seansid, mis lõpevad järgmisel uuendusel, ja nende liikmed;
- API tokenid ja agentide volitused, mida lühendatakse, ning järelevalveta aknad, mis lõpevad;
- liikmed, kelle loobutud kirjad muutuvad kohustuslikuks;
- liikmete jõudeoleku luku valikud, mida kärbitakse.

Kinnitamine rakendab täpselt eelvaate plaani ja nõuab kõrgendatud seanssi. Kui mõni väärtus on pärast eelvaadet muutunud, lükatakse rakendamine tagasi koodiga `LEVEL_PREVIEW_STALE` ja vaja on uut eelvaadet. Iga seade, mida plaan karmistab, kehtib kohe; seaded, mida see leevendab, ootavad koos ühe kinnipeetud muudatusena. Lisakinnituse miinimum ja tehisintellekti režiimide loend kuuluvad konfiguratsioonihoidla pitseeritud poliitikasse, mida server kirjutada ei saa, seega jätab rakendamine need ootele, kuni need salvestatakse lukust avatud konfiguratsioonihoidlast. Tase märgitakse üles alles siis, kui see on tervenisti rakendatud: kuni mõni samm on ootel või muudatus kinni peetud, lähtub silt endiselt varem üles märgitud tasemest (vt [Kohandatud ja täidetud tase](#custom-and-meets)) ning kui tase pärast selle osa tegemist uuesti rakendada, märgitakse see üles.

## Turvakontrollnimekiri

Kaart Turvakontrollnimekiri loetleb kaitsed, mida ükski eelseadistus ei sea, igaühel olek ja, kuni see on avatud, parandamise link:

- konfiguratsioonihoidla avamiseks nõutav pääsuvõti;
- eraldi kinnitusvõti;
- meeskondade isoleerimine ja selle jõustamine masinas;
- turvakontakt;
- omaniku taastamine: teine omanik või administraator või omaniku taastekomplekti pesa;
- varukoodid, mille on salvestanud omanik ja iga administraator, kes kasutab autentimisrakendust;
- kaheastmeline autentimine igal omanikul ja administraatoril;
- määratud kutsutavad domeenid.

Rida on tehtud, tegemata, pole veel saadaval (kaitse, mida Rediacc seni ei paku, näiteks IP-lubade loend või auditi eksport) või ei kohaldu (konfiguratsioonihoidla rida organisatsioonis, kellel hoidlat pole, või meeskondade eraldamine organisatsioonis, mis pole sellele kunagi üle läinud, kuna üleminek pole selles versioonis saadaval). [Ühekordne sisselogimine](/et/docs/single-sign-on), SCIM ja kinnitatud domeenid on valikulised: igaüks loetakse tehtuks, kui see on kasutusel, enne seda mittekohalduvaks, ega muuda skoori. Skoor on täidetud kaal kohalduva kaalu suhtes 100-st, arvestades ridu ja iga taseme seadet; taseme seade loetakse täidetuks alates Karmistatud taseme alampiirist või rangemast.

## Kinnipeetud muudatused

Muudatus, mis leevendab taseme seadet, ei kehti kohe, olenemata lehest, kust see tuleb: organisatsiooni seaded, konfiguratsioonihoidla seansi-, kinnitus- ja SSH-pääsme seaded, Ohtlik lubamine, uuesti kutsumise lüliti, poliitika kirje või taseme rakendamine. Samal viisil peetakse kinni ka kahte liiki tasemeta seadeid: ühendatud tehisarude tehtavate kustutamiste vastane lüliti ja piirangud sellele, kes rakendustele ligi pääseb. Vastus on HTTP 202 muutmata väärtustega ja kaart Ootel turvamuudatused näitab muudatust.

- Teine omanik või administraator, mitte muudatuse ettepaneku tegija, kinnitab selle kaheastmelise autentimise ja kõrgendatud seansiga ning see kehtib kohe.
- Organisatsioon, kellel pole teist omanikku ega administraatorit, rakendab selle 24 tunni pärast, kui omanik või administraator seda enne ei tühista.
- Kinnipeetud muudatus aegub 7 päeva pärast ega rakenda midagi.

Karmistamine kehtib kohe. Pääsuvõtme nõue, eraldi kinnitusvõti ja kutsutavad domeenid kehtivad kohe mõlemas suunas. Iga muudatuse ettepanek nõuab ettepaneku tegija enda kaheastmelist autentimist.

## Kõrvalekalde hoiatused

Kui rakendub leevendus või silt muutub Kohandatuks, salvestab sündmus `org.security.posture_drift` vana ja uue sildi, seaded, tegutseja ja kinnitaja. Iga omanik saab teate ning iga omanik ja turvakontakt saavad kirja. Hoiatus on kohustuslik: ükski teavitusseade ei lülita seda välja.

## Vastavuse eksport

Kaart Vastavuse eksport laadib omanikele ja administraatoritele alla JSON- või CSV-faili: üks rida seade kohta praeguse väärtuse, väärtuse igal tasemel, sildi ja täidetud taseme, SOC 2 ja ISO 27001 kontrollide ning viimase muudatusega koos tegutseja ja kinnitajaga, seejärel kontrollnimekirja read ja skoor. Iga allalaadimine kirjutab sündmuse `org.security.exported`. Lehed [SOC 2](/et/docs/legal-soc2) ja [ISO 27001](/et/docs/legal-iso27001) seovad iga ekspordi võtme selle kontrollidega.
