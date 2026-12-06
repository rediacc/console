---
title: Turvamudel
description: Kes mida konfiguratsioonisalves näeb, kuidas võtmed on ulatatud, kuidas ohtlikke käske kinnitatakse ja mis on taastatav.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: et
sourceHash: "935e08f8b95bfc5d"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Turvamudel

See leht ütleb, mida konfiguratsioonisalv kaitseb, milline võti mida avab, kuidas ohtlikke käske kinnitatakse ja mis on taastatav. Seadistamise kohta vaata [Konfiguratsioonisalv](/et/docs/config-storage); seansside ja tokenite kohta [Konto turvalisus ja API ülevaade](/et/docs/account-security).

## Reegel

Üks organisatsiooni võti (CEK) krüptib kõigi meeskondade konfiguratsioonid. Server salvestab ainult šifritesti. See ei hoia kunagi CEK-i, liikme avamissaladust ega liikme privaatvõtit, seega ei saa see konfiguratsiooni dekrüptida.

## Kes mida näeb

![Võtmehierarhia](/img/security-key-hierarchy.svg)

![Kes näeb konfiguratsiooni sisu](/img/security-who-can-see.svg)

| Ründaja hoiab | Näeb konfiguratsiooni sisu | Miks |
|---|---|---|
| Ainult andmebaasi koopiat | Ei | Konfiguratsiooniandmeid ei salvestata andmebaasi |
| Andmebaasi ja objektisalvestust | Ei | Serveri enda kihtidest ilma liikme avamisvõtmeta ei piisa |
| Serveri täielikku kompromiteerimist | Ei | Serveris pole CEK-i, avamissaladust ega privaatvõtit |
| Eemaldatud liikme seadet | Seda, mis oli juba tõmmatud | Järgmine võtmevahetus ei anna neile midagi |
| Lekkinud agendi URL-i | Ühte konfiguratsiooni, selle kasutajana | Vaata [Turvamudel: agendid ja poliitika](/et/docs/security-model-agents) |

Server näeb siiski metaandmeid (konfiguratsiooni ID-d, meeskonnad, versioonid, ajatemplid, suurused) ja saab päringuid keelata, viivitada või kustutada. Iga salvestatud plokk on seotud oma salve, konfiguratsiooni, meeskonna ja versiooniga, seega ei saa server ühtki märkamatult vahetada ega muuta ning CLI lükkab tagasi versiooni, mis on vanem kui see, mida ta on näinud.

## Võtme ulatus

![Võtme ulatus](/img/security-key-scope.svg)

- Üks konfiguratsioonisalv ja üks CEK organisatsiooni kohta. Meeskonnad on serveripoolne ligipääsukontroll, mitte eraldi võtmed.
- Igal liikmel on isiklik võtmepaar. CEK pitseeritakse selle jaoks ja iga liikme avamisvõti (PRF-iga passkey'd ja taastekood) avab selle.
- Igal konfiguratsioonil on oma sisuvõti, seega ei ava luba ühele konfiguratsioonile ühtki teist.
- Masinasaladus registreerib ühe peata masina ja tegutseb liikmena, kes selle lõi.

## Kinnitused ja passkey'd

Iga ohtlik käsk vajab ühte puudutust kinnitusvõtmel ja organisatsioon saab lubada ajastatud erandeid. Rollid ja režiimid on lehel [Turvamudel: kinnitused, võtmevahetus ja taaste](/et/docs/security-model-approvals). Iga liige hoiab taastekoodi ja teist avamisvõtit.

## Poliitika

Organisatsiooni poliitika, kitsendatud meeskonna poliitikaga, on lagi sellele, mida agent teha tohib. See on eraldi pitseeritud kirje, mida server lugeda ei saa. Seda kirjutavad ainult omanikud ja administraatorid (ning meeskonna administraatorid oma meeskonna jaoks), kaheastmelise autentimise, kõrgendatud seansi ja kinnitusega. Üksikasjad on lehel [Turvamudel: agendid ja poliitika](/et/docs/security-model-agents#policy).

## Agendid ja kaug-MCP

Kaug-MCP URL kannab ühe konfiguratsiooni võtit ja aegub vaikimisi 7 päeva pärast. Lekkinud URL tegutseb selle kasutajana sellel ühel konfiguratsioonil, kuni see aegub või tühistatakse. Üksikasjad on lehel [Turvamudel: agendid ja poliitika](/et/docs/security-model-agents#agents-and-remote-mcp).

## Võtmevahetus

Organisatsiooni võtme muutmine krüpteerib iga konfiguratsiooni uue võtmega ja eemaldatud liikmed ei saa midagi ([üksikasjad](/et/docs/security-model-approvals#key-change)).

## Mis on taastatav

Kaotatud seade või kaotatud avamisvõtmed on taastatavad teise avamisvõtme või taastekomplekti kaudu. Liikme, kes kaotab kõik, lisab uuesti omanik või administraator. Kui viimane võtmehoidja kaotab kõik, ei ole midagi taastatav. Vaata [taaste](/et/docs/security-model-approvals#what-is-recoverable).

## Seotud

- [Turvamudel: agendid ja poliitika](/et/docs/security-model-agents)
- [Turvamudel: kinnitused, võtmevahetus ja taaste](/et/docs/security-model-approvals)
- [Turvamudel: konsool, masinad ja brauser](/et/docs/security-model-console)
- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Konto turvalisus ja API ülevaade](/et/docs/account-security)
