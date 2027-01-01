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
sourceHash: "3b5fc7f8d9da3501"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Turvamudel

See leht ütleb, mida konfiguratsioonisalv kaitseb, milline võti mida avab, kuidas ohtlikke käske kinnitatakse ja mis on taastatav. Seadistamise kohta vaata [Konfiguratsioonisalv](/et/docs/config-storage); seansside ja tokenite kohta [Konto turvalisus ja API ülevaade](/et/docs/account-security).

## Reegel

Üks organisatsiooni võti krüptib kõigi meeskondade konfiguratsioonid või igal meeskonnal on oma võti, kui [meeskondade eraldamine](/et/docs/config-storage#team-isolation) on sees. Server salvestab ainult šifriteksti. See ei hoia kunagi ühtegi neist võtmetest, liikme avamissaladust ega liikme privaatvõtit, seega ei saa see konfiguratsiooni dekrüptida. Majutatud käsuteenus avab oma töötamise ajal konfiguratsiooni osi oma töömälus. AI-vestluse puhul on see kogu konfiguratsioon, kuid AI-pakkujate võtmetest ainult kasutusel olev. [Mida see avab ja kui kauaks](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Kes mida näeb

![Võtmehierarhia](/img/security-key-hierarchy.svg)

![Kes näeb konfiguratsiooni sisu](/img/security-who-can-see.svg)

| Ründaja hoiab | Näeb konfiguratsiooni sisu | Miks |
|---|---|---|
| Ainult andmebaasi koopiat | Ei | Konfiguratsiooniandmeid ei salvestata andmebaasi |
| Andmebaasi ja objektisalvestust | Ei | Serveri enda kihtidest ilma liikme avamisvõtmeta ei piisa |
| Serveri täielikku kompromiteerimist | Salvestatud andmete põhjal mitte | Serveris pole organisatsiooni võtit, avamissaladust ega privaatvõtit. Muudetud veebirakendust serveeriv server saab võtit kasutada, kuni konfiguratsioon on avatud ([Mida ükski lahendus peatada ei suuda](/et/docs/security-model-console#what-no-design-can-stop)) |
| Eemaldatud liikme seadet | Seda, mis oli juba tõmmatud | Järgmine võtmevahetus ei anna neile midagi |
| Lekkinud agendi juurdepääsumandaati | Kõige rohkem ühte konfiguratsiooni, selle kasutajana | Vaata [Turvamudel: agendid ja poliitika](/et/docs/security-model-agents) |

Server näeb siiski metaandmeid (konfiguratsiooni ID-d, meeskonnad, versioonid, ajatemplid, suurused) ja saab päringuid keelata või viivitada ja konfiguratsioone kustutada. Iga salvestatud plokk on seotud oma salve, konfiguratsiooni, meeskonna ja versiooniga, seega ei saa server ühtki märkamatult vahetada ega muuta ning CLI lükkab tagasi versiooni, mis on vanem kui see, mida ta on näinud.

## Võtme ulatus

![Võtme ulatus](/img/security-key-scope.svg)

- Üks konfiguratsioonisalv ja üks organisatsiooni võti organisatsiooni kohta vaikimisi. Meeskonnad on siis serveripoolne ligipääsukontroll, mitte eraldi võtmed. [Meeskondade isoleerimise](/et/docs/config-storage#team-isolation) korral on igal meeskonnal oma salv ja võti.
- Igal liikmel on isiklik võti, mis annab ligipääsu organisatsiooni võtmele, ja liikme iga avamisviis, avamisvõti või taastekood, avab selle isikliku võtme.
- Igal konfiguratsioonil on oma sisuvõti, seega ei ava luba ühele konfiguratsioonile ühtki teist.
- Masinasaladus registreerib ühe peata masina ja tegutseb liikmena, kes selle lõi.

## Kinnitused ja pääsuvõtmed

Iga ohtlik käsk vajab ühte puudutust kinnitusvõtmel ja organisatsioon saab lubada ajastatud erandeid. Rollid ja režiimid on lehel [Turvamudel: kinnitused, võtmevahetus ja taaste](/et/docs/security-model-approvals). Iga liige hoiab taastekoodi. Soovitatav on eraldi kinnitusvõti teises seadmes.

## Poliitika

Organisatsiooni poliitika, kitsendatud meeskonna poliitikaga, on lagi sellele, mida agent teha tohib. See salvestatakse krüpteeritult, nii et server ei saa seda lugeda. Seda kirjutavad ainult omanikud ja administraatorid (ning meeskonna administraatorid oma meeskonna jaoks), kaheastmelise autentimise, kõrgendatud seansi ja kinnitusega. Üksikasjad on lehel [Turvamudel: agendid ja poliitika](/et/docs/security-model-agents#policy).

## Agendid ja kaug-MCP

Kaug-MCP URL nimetab loa ega sisalda võtit. Juurdepääsumandaat liigub päises ja URL-is olev juurdepääsumandaat lükatakse tagasi. Luba aegub vaikimisi 7 päeva pärast. Lekkinud juurdepääsumandaat tegutseb selle kasutajana sellel ühel konfiguratsioonil, kuni luba aegub või tühistatakse. Üksikasjad on lehel [Turvamudel: agendid ja poliitika](/et/docs/security-model-agents#agents-and-remote-mcp).

## Võtmevahetus

Organisatsiooni võtme muutmine krüpteerib iga konfiguratsiooni uue võtmega ja eemaldatud liikmed ei saa midagi ([üksikasjad](/et/docs/security-model-approvals#key-change)).

## Mis on taastatav

Kaotatud seade või kaotatud avamisvõti on taastatav taastekomplekti kaudu. Liikme, kes kaotab kõik, lisab uuesti omanik või administraator. Kui viimane võtmehoidja kaotab kõik, ei ole midagi taastatav. Vaata [taaste](/et/docs/security-model-approvals#what-is-recoverable).

## Seotud

- [Turvamudel: agendid ja poliitika](/et/docs/security-model-agents)
- [Turvamudel: kinnitused, võtmevahetus ja taaste](/et/docs/security-model-approvals)
- [Turvamudel: konsool, masinad ja brauser](/et/docs/security-model-console)
- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Konto turvalisus ja API ülevaade](/et/docs/account-security)
