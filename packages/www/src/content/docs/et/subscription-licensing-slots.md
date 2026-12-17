---
title: "Masinapesad ja klastrid"
description: "Kuidas ujuvlitsentsid masinapesasid hõivavad ja vabastavad, kuidas väljastus uuendusest erineb ja kuidas klastreid mõõdetakse."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: et
sourceHash: "3d270cd7686f5ccc"
sourceCommit: "e3fe4aeea5dfda6e29051ba8458d1b52ad4ac872"
---

# Masinapesad ja klastrid

Iga ujuvlitsents katab ühe masina. Kontoserver jälgib, millistel masinatel on pesa, ja keeldub lisamast mahtu üle tellimuse. Plaani litsentside arv on [hinnalehel](/et/pricing).

## Kuidas pesa hoitakse

Masin hoiab pesa, kui see loob, kopeerib, teisaldab või taastab serverit või uuendab töötava serveri litsentsi, ning 5 tundi pärast seda. Iga selline toiming alustab 5 tunni arvestust uuesti ja seejärel vabaneb pesa ise. Nende hetkede vahel ei hoia töötav server ühtegi pesa ja see töötab igal juhul edasi. Üks pesa võib seega kuu jooksul katta mitut masinat, kui need kõik pole korraga aktiivsed.

Lagi tuleb tellimusest, seega jõustub läbiräägitud arv kohe, kui see on seatud. Tasuta paketil on 1 pesa, Professional paketil, mis on tingimustele vastajale tasuta, on 3 ja tasulisel paketil on üks pesa iga ujuvlitsentsi kohta.

## Väljastus blokeerib, uuendus mitte

- **Uue litsentsi väljastamine peatub laes.** Kui iga pesa on hõivatud, ebaõnnestub päring koodiga `MAX_MACHINES_REACHED` ja midagi ei looda.
- **Olemasoleva litsentsi uuendamine ei peatu kunagi.** Masin, mis uueneb, kui iga pesa on hõivatud, töötab edasi ja selle pesa märgitakse piiri ületanuks. Märge on portaalis jaotises Settings > Usage > Machine slots ja käsus `rdc plan status` ning see kustub, kui masin on taas piiri sees.

Masin, mis uuendab litsentsi, mis tal juba on, pole uus maht ja sellest keeldumine peataks varukoopiad infrastruktuuril, mis oli juba tasutud.

## Kuised hoidla litsentsi väljastused

Portaali kasutuse leht ja `rdc plan status -m <machine>` näitavad jooksva kalendrikuu arvu (UTC). Arv sisaldab esmaseid väljastusi ja värskendusi, mis tagastavad uue allkirjastatud litsentsi. Ebaõnnestunud katseid ja muutumatuid partiikirjeid ei loeta.

## Klastrid

Klasterdamist müüakse partnerite kaudu osana Enterprise'i lepingust. See pole iseteenindusvalik.

1. **Sõlm on masin.** Klastril pole litsentsimisidentiteeti. Iga sõlm loetakse nagu eraldiseisev masin.
2. **Ühendamist pole.** Sõlm hõivab oma pesa esimesel korral, kui sellele hoidla paigutatakse, sama 5-tunnise hoidmisega.
3. **Ehitamine on tasuta, paigutamine mõõdetakse.** Klastri loomine, sõlmede liitmine ja juhttasandi püstitamine ei kasuta pesasid. Mõõtmine algab, kui hoidla sõlmele maandub.
4. **Klastri hargnemine mõõdab uuesti.** Iga hargnenud klastri hoidla saab esmakasutusel oma litsentsi. Hoidla migreerimine masinate vahel säilitab selle litsentsi.
5. **Uuendus jääb pehmeks.** Klaster, mis kasvas üle oma arvu, töötab edasi ja teatab oma piiri ületanud sõlmed. Sõlme lisamine peatub siiski laes.

Klastrite aktiveerimiste arvud lepitakse kokku tellimuses. Selle vestluse alustamiseks vaata [Kontakt](/et/contact).

## Seotud

- [Tellimus ja litsentsid](/et/docs/subscription-licensing)
- [Litsentsi uuendamine masinates](/et/docs/subscription-licensing-renewal)
