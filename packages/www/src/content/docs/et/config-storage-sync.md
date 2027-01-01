---
title: Konfiguratsioonisalve registreerimine ja sünkroonimine
description: "Ühenda CLI konfiguratsioonisalvega, ka brauserita serveris (masinasaladusega), loe võrguühenduseta ja taasta versioone."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: et
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Registreerimine ja sünkroonimine

`rdc vault enable` ühendab aktiivse CLI konfiguratsiooni krüptitud salvega. Pärast ühendamist sünkroonitakse konfiguratsioon igal käsul, lugemised töötavad võrguühenduseta ja vanu versioone saab taastada.

## CLI ühendamine

1. Logi sisse käsuga `rdc auth login`.
2. Käivita `rdc vault enable`. CLI prindib lingi ja **sidumiskoodi**, näiteks `7KQ2-M9XD-P4RT`.
3. Ava link brauseris, mis on sisse logitud samale kontole, ja sisesta terminalist sidumiskood.
4. Ava avamisvõtmega.
5. CLI salvestab oma seadmevõtme operatsioonisüsteemi võtmehoidlasse ja teatab õnnestumisest.

Päring aegub 10 minuti pärast ja Ctrl+C tühistab selle. CLI ja brauser ei räägi kunagi otse, seega töötab see serveris ilma brauserita, WSL-is, kus brauser on Windowsis, või telefoniga. Vahetatud link ebaõnnestub sidumiskoodi võrdlusel ja midagi ei vabastata.

Kui salv on tühi, külvab lubamine selle kohalikust konfiguratsioonist ja tõmbab tagasi, et tõestada edasi-tagasi teekond. Kui serveris olev koopia on veel tühi, näiteks pärast esmast seadistamist portaalis, pakub CLI võimalust laadida kohalik konfiguratsioon sinna üles. Kui salves on juba sisu, ühitab lubamine sellega ja katkestab tõelise lahknevuse korral, kui pole antud `--force`. `--config-id <id>` ühendub olemasoleva konfiguratsiooniga.

## Peata masinad

Server või CI-jooksja ilma brauserita registreeritakse masinasaladusega.

1. Loo saladus lehel **Masinasaladused**, kui salv on avatud. `RM1-` saladus näidatakse üks kord koos ID-ga ja see kehtib portaalis valitud meeskonnale.
2. Loo samale meeskonnale API token ulatusega `config:enroll`. Teise meeskonna tokeniga ei saa seda saladust kasutusele võtta.
3. Registreeri:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Saladus tuleb muutujast `REDIACC_MACHINE_SECRET`, muidu standardsisendist, muidu peidetud küsimusest ja see ei ole kunagi käsurea argument. Masinasaladus tegutseb liikmena, kes selle lõi. Selle tühistamine peatab uued registreerimised ja selle tokenid.

## Võrguühenduseta lugemised ja kirjutused

- **Lugemised töötavad võrguühenduseta** krüptitud vahemälust, vananemishoiatusega, mis nimetab vahemällu salvestatud versiooni ja aja.
- **Kirjutused vajavad serverit** ja ebaõnnestuvad suletult. Õnnestunud käsk tähendab, et muudatus on serveris.
- **Samaaegsed muudatused** kahes masinas ühendatakse tõmbamise, kordusesituse ja pushiga, seega ei kirjutata mujal tehtud samaaegset muudatust üle.
- **Kohalik konfiguratsioon** ilma plokita `remote` töötab täielikult võrguühenduseta.

## Suletud kohalik vahemälu

Kaugsalvestusega konfiguratsioon suletakse kettal vaikimisi. Iga vahemälufailis olev saladus on salvestatud šifreeritud kujul juhusliku võtmega, mida hoitakse operatsioonisüsteemi võtmehoidlas (Secret Service, Keychain, DPAPI või Linuxi tuuma võtmehoidla). Avalikud väljad, näiteks masinate ja hoidlate nimed, jäävad loetavaks, nii et nende loetlemiseks pole võtit vaja.

- **Sulgemine toimub järgmisel kirjutamisel.** Olemasolev kaugkonfiguratsioon suletakse järgmisel salvestamisel, sealhulgas vahemälu värskendamisel, ja selle `.bak`-koopia kirjutatakse üle suletud baitidega. Kohalikku konfiguratsiooni nii ei suleta.
- **Valikuline peaparool.** `rdc config master-password set` lisab võtmehoidla võtme peale parooli ning `change` ja `remove` haldavad seda. Parool loetakse küsimuse kaudu või failist `--password-file`, mitte kunagi väärtusega lipust.
- **Loobumine.** `rdc config seal off` jätab konfiguratsiooni sulgemata, `rdc config seal on` sulgeb selle uuesti ja `rdc config seal status` näitab olekut.
- **Kui võtmehoidla võti kaob**, näiteks pärast taaskäivitust, mis tühjendab Linuxi tuuma võtmehoidla, tõmbab CLI konfiguratsiooni salvest uuesti, sulgeb selle uue võtmega ja prindib ühe teate. Võrguühenduseta loetlemine toimib edasi ja saladuse lugemine viitab käsule `rdc vault refresh`. Salvestatud API tokenit ei saa pärast võtme kadumist lugeda, seega tuleb käivitada `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` keelab sulgemise.** Võti asuks konfiguratsiooni kõrval avatekstina, seega kirjutamine jätkub suletuseta koos teatega ja `rdc config seal on` ebaõnnestub.
- **Salve keelamine** käsuga `rdc vault disable` või `--local` eemaldab konfiguratsiooni sulgemise ja kustutab võtmehoidla kirje.

## Mis sünkroonitakse

Sünkroonitakse kõik konfiguratsioonis, välja arvatud need seadmekohalikud väljad: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` ja `account.e2ePublicKey`.

## Versioonid ja taastamine

Server hoiab iga konfiguratsiooni viimast 50 versiooni.

```bash
rdc vault versions
rdc vault restore <version>
```

Taastamine avaldab vana sisu uue versioonina praeguse peal ja iga seade saab selle järgmisel tõmbamisel. `rdc vault status` näitab ühendust ja `rdc vault disable` katkestab selle.

## Seotud

- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Võtmed ja taaste](/et/docs/config-storage-keys)
- [Seadistuse struktuur](/et/docs/architecture-config)
