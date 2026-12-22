---
title: "Masinapesad ja klastrid"
description: "Kuidas ujuvlitsentsid masinapesasid hõivavad ja vabastavad, mitut erinevat masinat üks litsents kuus katab, kuidas väljastus uuendusest erineb ja kuidas klastreid mõõdetakse."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: et
sourceHash: "dcc886e5a8c9e94f"
sourceCommit: "d70e522df19cda3102569ac14254f1ff060e34b5"
---

# Masinapesad ja klastrid

Iga ujuvlitsents katab korraga ühe masina. Kontoserver jälgib, millistel masinatel on pesa, ja keeldub lisamast mahtu üle tellimuse. Plaani litsentside arv on [hinnalehel](/et/pricing).

## Kuidas pesa hoitakse

Masin hoiab pesa, kui see loob, kopeerib, teisaldab või taastab serverit või uuendab töötava serveri litsentsi, ning 5 tundi pärast seda. Iga selline toiming alustab 5 tunni arvestust uuesti ja seejärel vabaneb pesa ise. Litsentsi värskendus, mis midagi ei muuda, sest iga litsents masinas kehtib veel, ei hoia pesa. Nende hetkede vahel ei hoia töötav server ühtegi pesa ja see töötab igal juhul edasi. Üks pesa võib seega kuu jooksul teenindada mitut masinat, ükshaaval, allpool kirjeldatud kuupiirangu piires.

Lagi tuleb tellimusest, seega jõustub läbiräägitud arv kohe, kui see on seatud. Tasuta paketil on 1 pesa, Professional paketil, mis on tingimustele vastajale tasuta, on 3 ja tasulisel paketil on üks pesa iga ujuvlitsentsi kohta.

### Erinevad masinad kuus

Alates 17. jaanuarist 2027, kui jõustub kasutustingimuste versioon 2026-12-18, katab iga litsents kalendrikuus (UTC) kuni 5 erinevat masinat, ükshaaval. Tasuta pakutava paketi puhul on see arv 3 masinapesa kohta: Tasuta paketil 3 masinat kuus, tasuta Professional paketil 9 ja 3 seni, kuni tasuta Professional töötab ajutiste piirangutega. Arvud kehtivad ühiselt kogu tellimusele ning tellimusvorm võib määrata muu arvu.

- Keeldutakse ainult sellise masina litsentsimisest, mida selles kuus veel loetud pole. Uuendustest, varukoopiatest ja tööst masinas, mis on selles kuus juba loetud, ei keelduta kunagi.
- Server, mis kolib 40-päevase armuaja jooksul uuele riistvarale (vaata [VM-i liigutamine](/et/docs/subscription-licensing-operations#moving-a-vm)), loetakse samaks masinaks.

## Väljastus blokeerib, uuendus mitte

- **Uue litsentsi väljastamine peatub laes.** Kui iga pesa on hõivatud, ebaõnnestub serveri loomine, kopeerimine, teisaldamine või taastamine masinas, millel pesa pole, koodiga `MAX_MACHINES_REACHED` ja midagi ei looda. See toimib jälle, kui mõni pesa vabaneb või litsentse lisatakse.
- **Tasulisel paketil ei peatu olemasoleva litsentsi uuendamine kunagi.** Masin, mis uueneb, kui iga pesa on hõivatud, töötab edasi, olgu masin uuenenud ise või `rdc` selle eest, ja selle pesa märgitakse piiri ületanuks. Märge on portaalis jaotises Settings > Usage > Machine slots ja käsus `rdc plan status` ning see kustub, kui masin on taas piiri sees. Varukoopiad jätkuvad.
- **Tasuta pakutaval paketil lükatakse piiri ületav uuendus tagasi** koodiga `RENEWAL_OVER_MACHINE_LIMIT`, välja arvatud 30 päeva jooksul pärast tasulise paketi lõppu. Paigaldatud litsents jääb alles ja masin töötab sellega edasi, kuni see lõplikult aegub.

Tasulisel paketil pole masin, mis uuendab litsentsi, mis tal juba on, uus maht ja sellest keeldumine peataks varukoopiad infrastruktuuril, mis oli juba tasutud.

## Kuised hoidla litsentsi väljastused

Portaali kasutuse leht ja `rdc plan status -m <machine>` näitavad jooksva kalendrikuu arvu (UTC). Arv sisaldab esmaseid väljastusi ja värskendusi, mis tagastavad uue allkirjastatud litsentsi. Ebaõnnestunud katseid ja muutumatuid partiikirjeid ei loeta.

## Klastrid

Klasterdamine kuulub Enterprise'i lepingu juurde, mille saab sertifitseeritud partnerilt sinu riigis või otse Rediaccilt. See pole iseteenindusvalik.

1. **Sõlm on masin.** Klastril pole litsentsimisidentiteeti. Iga sõlm loetakse nagu eraldiseisev masin.
2. **Ühendamist pole.** Sõlm hõivab oma pesa esimesel korral, kui sellele hoidla paigutatakse, sama 5-tunnise hoidmisega.
3. **Ehitamine on tasuta, paigutamine mõõdetakse.** Klastri loomine, sõlmede liitmine ja juhttasandi püstitamine ei kasuta pesasid. Mõõtmine algab, kui hoidla sõlmele maandub.
4. **Klastri hargnemine mõõdab uuesti.** Iga hargnenud klastri hoidla saab esmakasutusel oma litsentsi. Hoidla migreerimine masinate vahel säilitab selle litsentsi.
5. **Uuendus jääb pehmeks.** Klaster, mis kasvas üle oma arvu, töötab edasi ja teatab oma piiri ületanud sõlmed. Sõlme lisamine peatub siiski laes.

Klastrite aktiveerimiste arvud lepitakse kokku tellimuses. Selle vestluse alustamiseks vaata [Kontakt](/et/contact).

## Seotud

- [Tellimus ja litsentsid](/et/docs/subscription-licensing)
- [Litsentsi uuendamine masinates](/et/docs/subscription-licensing-renewal)
