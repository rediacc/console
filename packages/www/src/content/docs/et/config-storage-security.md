---
title: Konfiguratsioonisalve turvalisus
description: "Kas Rediacc saab salvestatud paroole ja võtmeid lugeda? Mida konfiguratsioonisalv kaitseb, mida mitte ja kuidas levinud vigu lahendada."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: et
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Konfiguratsioonisalve turvalisus

Rediacc ei saa salvestatud konfiguratsioonist paroole, võtmeid ega muid väärtusi lugeda, sest tema serveris pole ühtegi võtit, mis selle avaks. Majutatud käsuteenuses töötava käsu või vestlusega on teisiti: see teenus avab vajalikud osad piiratud ajaks oma töömälus ([mida see avab ja kui kauaks](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Konfiguratsioonisalv on ehitatud nii, et serverisse salvestatud andmete kompromiteerimine ei paljasta konfiguratsiooni. Muudetud veebirakendust serveeriv server on teine juhtum. See leht kirjeldab, mis on kaitstud, mida ükski lahendus peatada ei suuda ja kuidas levinud vigu lahendada.

## Mis on kaitstud

Salvestatud konfiguratsioonid jäävad serveri kompromiteerimise vastu konfidentsiaalseks: sel pole organisatsiooni võtit, avamissaladust ega privaatvõtit. Iga konfiguratsioon on seotud oma salve, meeskonna ja versiooniga, nii et server ei saa ühtegi märkamatult vahetada ega muuta.

Vaikimisi on meeskonnad eraldatud **serveripoolse ligipääsukontrolliga, mitte krüptograafilise eraldatusega**: üks organisatsiooni võti krüptib kõigi meeskondade konfiguratsioonid ja server jõustab, milliseid meeskondi liige tohib lugeda. Kui [meeskondade eraldamine](/et/docs/config-storage#team-isolation) on sees, on igal meeskonnal oma võti; organisatsiooni üleminek sellele pole selles versioonis saadaval.

## Mida ükski lahendus peatada ei suuda

Arendaja tööriistad inimese enda avatud brauseris, lehel töötav skript, kui leht on avatud, pahatahtlik veebirakendus, mida serveerib ebausaldusväärne server, ja brauserilaiendused, millel on lehele ligipääs.

## Mida server saab ja ei saa teha

| Server saab | Server ei saa |
|---|---|
| Näha konfiguratsiooni ID-sid, meeskondi, versiooninumbreid, ajatempleid, bloki suurusi, väljade arvu ja tüüpe ning kliendi IP-aadresse | Näha masina, hoidla või salvestuse nimesid (need on pimendatud) ega ühtki konfiguratsiooni väärtust |
| Näha konfiguratsiooni pitseeritud osade arvu (iga masin, hoidla ja AI-pakkuja on omaette osa, samuti seaded ja võtmed) ning seega näha, et mõni osa lisati või eemaldati | Näha osa nime |
| Keelduda konfiguratsioonidest ja nende ajaloost, neid viivitada või kustutada | Serveerida ühe konfiguratsiooni sisu teise omana ega seda muuta, ilma et seade seda märkaks |
| Serveerida vana versiooni seadmele, mis pole uuemat kunagi näinud | Serveerida CLI-le versiooni, mis on vanem kui see, mille see juba nägi |
| Peita versiooni teie eest või hoida alles koopiat versioonist, mille te kustutasite | Esitada üht versiooni teise pähe |

## Brauseris

- Organisatsiooni võti jääb brauseri ühte taustatöölisse ja seda ei saa eksportida. Üks avamine teenindab kõiki avatud vahelehti.
- Saladused ilmuvad maskeeritult ja üks väärtus korraga paljastatakse 2 minutiks.
- Konfiguratsioon lukustub nõudmisel, väljalogimisel või pärast liikme valitud jõudeaega (5 minutit kuni 4 tundi, vaikimisi 30 minutit), mida organisatsioon piirab. Lukustus lõpetab ka käsuseansid ja režiimi Ohtlik lubamine.

## Muud kaitsemeetmed

- **Kustutamine nõuab teadmist.** Salvestatud väärtuse eemaldamine nõuab väärtuse teadmise tõestamist, seega ei saa osalise ligipääsuga agent väljasid vaikselt maha jätta.
- **Roteeruvad tokenid.** Konfiguratsiooni tokenid roteeruvad igal päringul, on seotud esmakasutuse IP-aadressiga ja aeguvad pärast 7 päeva kasutamata olekut.
- **Suletud puhkeolekus.** kohalik vahemälu ja tokenifailid hoiavad saladusi ainult šifreeritud kujul operatsioonisüsteemi võtmehoidla võtmega, nii et kopeeritud konfiguratsioonifail või varukoopia neid ei paljasta seni, kuni sulgemine on sees (`rdc config seal off` ja `REDIACC_SECRET_STORE=file` lülitavad selle välja; vt [Konfiguratsioonisalvestuse sünkroonimine](/et/docs/config-storage-sync)).
- **Tühistamine.** Liikme eemaldamine kustutab tema võtmed ja tokenid kohe. See, mille ta juba tõmbas, jääb tema seadmesse ning järgmine võtme vahetus hoiab ta vana võtme hilisemaid versioone avamast.

## Probleemide lahendamine

| Viga | Põhjus | Parandus |
|---|---|---|
| PRF not supported | Pääsuvõti ei suuda PRF-saladust anda | Kasuta seda kinnitusvõtmena ja ava PRF-pakkuja või telefoniga QR-i kaudu |
| X25519 not supported | Brauser liiga vana | Uuenda versioonile Chrome 133+, Edge 133+, Firefox 130+ või Safari 17+ |
| Already configured | Organisatsioonil on salv olemas | Halda seda aadressil `/account/config-storage` |
| Token expired | 7 päeva tegevust pole olnud või võrk muutus | Käivita `rdc auth login` või `rdc vault enable` |
| Config came back at an older version | Server tagastas vanema koopia kui seade juba nägi | Proovi uuesti ja teata, kui püsib |
| Cannot remove last member | See lukustaks salve jäädavalt | Lisa esmalt teine liige |
| Approval refused | Käsk muutus pärast kinnitust või kinnitus on kasutatud | Käivita käsk uuesti ja kinnita see |

## Seotud

- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Turvamudel](/et/docs/security-model)
- [Proxy ja käitaja](/et/docs/proxy-and-executor)
