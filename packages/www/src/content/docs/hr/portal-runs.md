---
title: "Pokretanja na portalu"
description: "Povijest zadnjih 30 dana: svaka naredba pokrenuta na strojevima, s filtrima, rezultatom, koracima i poveznicom na pojedinosti."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: hr
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Pokretanja na portalu

Pokretanja su povijest naredbi na adresi **/account/console/runs**. Svaka naredba koju pokrene izvršitelj organizacije ostavlja redak, pa za tu stranicu ne treba navoditi stroj. Neuspjelo pokretanje i pokretanje koje je odmah završilo navode se kao i sva ostala.

## Filtri

Četiri filtra sužavaju popis. Uvijek je aktivan točno jedan, a njegova promjena ponovno započinje popis od najnovijeg pokretanja:

- **Moja** prikazuje pokretanja koja je pokrenuo prijavljeni korisnik. Taj je filtar odabran pri dolasku na stranicu.
- **Tim** prikazuje pokretanja korisnikova tima.
- **U tijeku** prikazuje pokretanja koja su još u tijeku.
- **Neuspjela** prikazuje pokretanja koja su završila neuspjehom.

Tekstno polje iznad tablice filtrira učitane retke po naredbi, stroju ili repozitoriju.

## Popis pokretanja

Najnoviji su redci prvi, po 25, 50 ili 100 na stranici, a kroz stranice se krećete gumbima **Prethodno** i **Dalje**. Stranica ne prikazuje ukupan broj, jer bi brojanje svih pokretanja organizacije stajalo više nego što bi koristilo. Trenutačna stranica ponovno se učitava svakih nekoliko sekundi, pa redak pokretanja u tijeku prati izvršitelja bez ponovnog učitavanja stranice.

Svaki redak prikazuje:

- **Naredba**, putanja naredbe, primjerice pokretanje `repo up`.
- **Stroj**, stroj na kojem se izvodila, prazno ako pokretanje nije navelo nijedan.
- **Stanje**, kao oznaka: Izvodi se, Odvojeno, Uspjelo, Upozorenja, Nije uspjelo, Otkazano ili Izgubljeno. Izgubljeno znači da je izvršitelj prestao javljati stanje pokretanja, pa je njegov ishod nepoznat.
- **Započeto**, kao relativno vrijeme.
- **Koraci**, složena traka za pokretanje koje je javilo korake s trajanjem. Kada je otvorite, koraci su poredani od najsporijeg.
- **Pojedinosti pokretanja**, poveznica na [vlastitu stranicu pokretanja](/hr/docs/portal-run-detail).

Kada nijedno pokretanje ne odgovara filtru i tekstu, tablica to i kaže umjesto da prikaže retke. Pokretanja se čuvaju 30 dana, a zatim brišu, pa starija povijest nije navedena.
