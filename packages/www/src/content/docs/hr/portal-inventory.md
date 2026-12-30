---
title: "Inventar na portalu"
description: "Na prvi pogled vidite je li svaki poslužitelj zdrav: kartica stanja za svaki stroj i koliko se koristi pohrane sigurnosnih kopija, strojeva i AI kredita."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: hr
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Inventar na portalu

Inventar je početna stranica portala na **/account/dashboard**. Na prvi pogled odgovara na dva pitanja: koliko je paketa iskorišteno i je li svaki stroj ispravan.

## Traka potrošnje

Traka iznad kartica sadrži tri polja, ovim redom:

- **Pohrana sigurnosnih kopija** pokazuje koliko je hostiranog prostora za kopije iskorišteno od kvote paketa. Kad strojevi u posljednja 24 sata prijave neuspjele sigurnosne kopije, polje dodaje njihov broj i koliko je strojeva odgovorilo.
- **Strojevi** pokazuje koliko se strojeva broji od broja koji paket pokriva i koliko je strojeva novo. Novi se stroj počinje brojati nakon 7 dana.
- **AI krediti** pokazuje preostale kredite ili `Koristite vlastitog pružatelja` kad organizacija koristi vlastitog pružatelja modela.

Svako se polje popunjava čim stigne njegov odgovor, pa spor odgovor nikad ne blokira ostala.

## Kartice strojeva

Ispod trake svaki stroj iz otključane konfiguracije dobiva jednu karticu. Kartica stroja na mreži pokazuje:

- Mjerače **Spremište podataka**, **Memorija** i **Spremnici**.
- Operacijski sustav, broj vCPU-a i vrijeme rada.
- Repozitorije grupirane prema stanju: pokrenuti, montirani ili zaustavljeni.
- **Sigurnosne kopije**: broj kopiranih i provjerenih repozitorija, starost posljednjeg pokretanja i upozorenje kad pokrenuti repozitorij nema sigurnosnu kopiju.
- Oznake za certifikate i njihov sljedeći istek, posljednju provjeru pohrane (scrub) i valjane licence.

Stroj koji ne odgovara prikazuje karticu Izvan mreže s uputom da provjerite je li uključen i dostupan. Gumb za osvježavanje na kartici ponovno čita samo taj stroj. **Vidi stroj** otvara stranicu tog stroja.

Za kartice konfiguracija mora biti otključana. Dok je zaključana, stranica umjesto njih prikazuje obavijest o zaključavanju. Kad paket ne uključuje web-konzolu, stranica prikazuje poveznicu na paket, a kad otključana konfiguracija ne sadrži nijedan stroj, to i javlja.

## Stranica stroja ili repozitorija

Obje stranice počinju trenutačnim stanjem. Brojke dolaze sa samog stroja, nekoliko sekundi nakon otvaranja stranice.

Ispod su stvari koje se najčešće rade, poput kopije, sigurnosne kopije s testom ili pogleda u zapisnik. Ovaj stroj ili repozitorij već je upisan. Zatim stranica stroja navodi njegove repozitorije, a stranica repozitorija prikazuje njegova posljednja pokretanja. Potpuni popis naredbi otvara se jednim retkom niže.

**Nazivi bez aplikacije** navodi repozitorije koji su u postavkama navedeni za stroj, a stroj ih nema. **Uklonite naziv** još jednom provjerava stroj i pita prije nego što išta promijeni.

## Zatraži više

Svako polje potrošnje za administratore organizacije ima gumb **Zatraži više**. On otvara dijaloški okvir u koji upisujete željenu količinu i, po želji, napomenu. Slanjem se podnosi zahtjev, a polje zatim umjesto gumba prikazuje količinu na čekanju. Za svaku vrstu može istodobno biti otvoren samo jedan zahtjev.
