---
title: "Ühekordne sisselogimine ja lingitud kontod"
description: "Sisselogimine Google'i, GitHubi, Microsofti või GitLabi kontoga, nende linkimine ühe Rediacci kontoga ning see, kuidas seansid seotakse ühe organisatsiooniga."
category: Guides
tags:
  - account
  - security
  - sso
subcategory: account
order: 13.2
language: et
sourceHash: "42f1c346a7caa7a2"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# Ühekordne sisselogimine ja lingitud kontod

Sotsiaalse sisselogimisega pääseb portaali olemasoleva Google'i, GitHubi, Microsofti või GitLabi kontoga. See on saadaval igas paketis. Teenusepakkuja ilmub sisselogimislehele ainult siis, kui server on selle seadistanud.

## Sotsiaalne sisselogimine

1. Vali sisselogimislehel **Jätka teenusega** ja teenusepakkuja.
2. Teenusepakkuja küsib nõusolekut ja suunab tagasi Rediacci.
3. Lühike kinnituslehekülg aadressil **/account/sso/continue** lõpetab sisselogimise.

Iga teenusepakkuja peab e-posti aadressi eest vastutama, ja konto, mis seda ei suuda, lükatakse tagasi:

- **Google.** E-post peab olema kinnitatud.
- **GitHub.** Kontol peab olema kinnitatud peamine e-post ja see peab olema vähemalt 7 päeva vana.
- **Microsoft.** Isiklikud ja töökontod sobivad. Kontot tuvastatakse rentniku (tenant) ja objekti ID järgi, seega sama inimene kahes rentnikus loetakse kaheks kontoks.
- **GitLab.** E-post peab olema gitlab.com-is kinnitatud.

Kontot tuvastatakse teenusepakkuja püsiva ID järgi, mitte kunagi e-posti järgi. E-posti muutmine teenusepakkuja juures ei muuda seega seda, milline Rediacci konto avaneb.

## Linkimine olemasoleva kontoga

Kui teenusepakkuja e-post ühtib olemasoleva Rediacci kontoga, ei lingita midagi automaatselt. Linkimine lõpeb alles ühe järgmise sammu järel:

- Brauseris on selle konto seanss juba olemas.
- Sisestatakse konto e-posti aadressile saadetud 6-kohaline kood.

Kontota e-post loob konto seal, kus registreerumine on avatud, ja e-post märgitakse tõendatuks. Ettevõtterežiimis eksemplaris on registreerumine suletud ja sotsiaalne sisselogimine püsib väljas, kuni omanik selle sisse lülitab.

Lehel **Seaded** on lingitud kontod loetletud. Lingi eemaldamine lõpetab kõik selle teenusepakkuja kaudu sisse logitud seansid. Ainsat järelejäänud sisenemisviisi ei saa lahti linkida, seega tuleb enne lisada parool või teine teenusepakkuja.

## Mandaadilukk

Sotsiaalse kontoga alanud seanss ei ole mandaadiseanss. Parooli muutmine, pääsuvõtme registreerimine, kaheastmelise autentimise seadistamine või väljalülitamine, e-posti muutmine ja taastamisandmete puutumine, samuti konto lahtilinkimine vastavad vastusega 403 `LOCAL_FACTOR_REQUIRED`, kuni seanss tõendab kohalikku tegurit. Värske autentimisrakenduse kood või pääsuvõtme kontroll samas seansis eemaldab luku 10 minutiks. Võlulink või parool ei lähe arvesse ning teise seansi tõend ei luba midagi.

Sotsiaalsed seansid lõppevad ka 12 tundi pärast sisselogimist, olenemata tegevusest.

## Organisatsiooniga seotud seansid

Iga seanss kuulub ühele organisatsioonile, mis valitakse sisselogimisel. Kui organisatsioone on mitu ja ühtegi ei nimetata, seotakse seanss viimati kasutatuga.

- Päring, mis nimetab teist organisatsiooni, vastab 403 `ORG_SESSION_MISMATCH` ja portaal lukustab kõik lukustamata konfiguratsioonihoidlad.
- **Vaheta organisatsiooni** portaalis avab uue, sihtorganisatsiooniga seotud seansi ja lõpetab vana. Sotsiaalne seanss ei saa vahetada ning organisatsioon, mis nõuab oma sisselogimist, vastab 403 `SSO_REQUIRED` ja oma sisselogimise URL-iga.
- Serveri tühistatud seanss vastab 401 `SESSION_REBIND`. Enne seda sidumist loodud seansid logivad sisse veel ühe korra.

CLI muudab need vastused selgeteks teadeteks. Pärast sellist teadet logib `rdc auth login` uuesti sisse või kasutatakse teates olevat sisselogimise URL-i, ning käsk korratakse.
