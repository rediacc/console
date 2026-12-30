---
title: Popis v portalu
description: "Na prvi pogled preverite, ali je vsak strežnik zdrav: kartica stanja za vsak stroj ter poraba shrambe varnostnih kopij, strojev in kreditov za UI."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: sl
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Popis v portalu

Popis je začetna stran portala na **/account/dashboard**. Na prvi pogled odgovori na dve vprašanji: koliko paketa je v uporabi in ali je vsak stroj v dobrem stanju.

## Pas porabe

Pas nad karticami ima tri ploščice v tem vrstnem redu:

- **Shramba varnostnih kopij** prikazuje porabljeni gostovani prostor za varnostne kopije glede na kvoto paketa. Če stroji v zadnjih 24 urah sporočijo neuspele varnostne kopije, ploščica doda njihovo število in koliko strojev je odgovorilo.
- **Stroji** prikazuje stroje, ki se štejejo, glede na število, ki ga pokriva paket, in koliko je novih. Nov stroj se začne šteti po 7 dneh.
- **Krediti za UI** prikazuje preostale kredite ali `Uporabljate svojega ponudnika`, če organizacija uporablja lastnega ponudnika modelov.

Vsaka ploščica se izpolni, ko prispe njen odgovor, zato počasen odgovor nikoli ne zadrži drugih.

## Kartice strojev

Pod pasom dobi vsak stroj v odklenjeni konfiguraciji eno kartico. Kartica dosegljivega stroja prikazuje:

- Merilnike **Shramba podatkov**, **Pomnilnik** in **Vsebniki**.
- Operacijski sistem, število vCPU in čas delovanja.
- Repozitorije, razvrščene po stanju: delujoči, priklopljeni ali ustavljeni.
- **Varnostne kopije**, to je število varnostno kopiranih in preverjenih repozitorijev, starost zadnjega zagona in opozorilo, kadar delujoči repozitorij nima varnostne kopije.
- Oznake za potrdila in njihov naslednji potek, zadnje preverjanje shrambe (scrub) in veljavne licence.

Stroj, ki ne odgovarja, ima kartico »Brez povezave« z namigom, da preverite, ali je vklopljen in dosegljiv. Gumb za osvežitev na kartici znova prebere samo ta stroj. **Prikaži stroj** odpre stran tega stroja.

Kartice zahtevajo odklenjeno konfiguracijo. Dokler je zaklenjena, stran namesto njih prikaže obvestilo o zaklepu. Če paket ne vključuje spletne konzole, stran prikaže povezavo do paketa, če pa odklenjena konfiguracija nima nobenega stroja, to sporoči.

## Stran stroja ali repozitorija

Obe strani se začneta s tem, v kakšnem stanju so stvari. Številke prihajajo s samega stroja, nekaj sekund po odprtju strani.

Spodaj so opravila, ki jih ljudje izvajajo najpogosteje, na primer kopija, varnostna kopija s preizkusom ali pogled v dnevnik. Ta stroj ali repozitorij je že vpisan. Nato stran stroja našteje njegove repozitorije, stran repozitorija pa pokaže njegove zadnje zagone. Celoten seznam ukazov se odpre iz vrstice še nižje.

**Imena brez aplikacije** našteje repozitorije, ki jih nastavitve navajajo za stroj, stroj pa jih nima. **Odstrani ime** še enkrat preveri stroj in pred kakršno koli spremembo vpraša za potrditev.

## Zahtevajte več

Vsaka ploščica porabe ima za skrbnike organizacije gumb **Zahtevaj več**. Ta odpre pogovorno okno, kjer vnesete želeno količino in neobvezno opombo. Ob pošiljanju se zahteva odda, ploščica pa namesto gumba prikaže količino v čakanju. Za vsako vrsto je naenkrat odprta samo ena zahteva.
