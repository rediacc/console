---
title: "Masinapesad ja klastrid"
description: "Kuidas ujuvlitsentsid masinapesasid hõivavad ja vabastavad, kuidas väljastus uuendusest erineb ja kuidas klastreid mõõdetakse."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: et
sourceHash: "269718fb6a1bbdc9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Masinapesad ja klastrid

Iga ujuvlitsents katab ühe masina. Kontoserver jälgib, millistel masinatel on pesa, ja keeldub lisamast mahtu üle tellimuse. Plaani litsentside arv on [hinnalehel](/et/pricing).

## Kuidas pesa hoitakse

Masin hõivab pesa, kui talle väljastatakse hoidla litsents. Pesa hoitakse 5 tundi pärast selle masina viimast väljastust ja vabaneb seejärel ise. Üks pesa võib seega kuu jooksul katta mitut masinat, kui need kõik korraga ei lähe käiku.

Lagi tuleb tellimusest, seega jõustub läbiräägitud arv kohe, kui see on seatud.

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

- [Tellimus ja litsentsimine](/et/docs/subscription-licensing)
- [Litsentsi uuendamine masinates](/et/docs/subscription-licensing-renewal)
