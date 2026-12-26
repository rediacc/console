---
title: "Forenzika: otkrivanje"
description: "Kako forenzika označava neuobičajen promet, prebacuje repozitorij na potpuno bilježenje i upozorava vlasnike i administratore."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: hr
sourceHash: "1863590d94209bbb"
---

# Forenzika: otkrivanje

Samo bilježenje pokazuje što se dogodilo tek kad netko pogleda. Otkrivanje pregledava zapise čim stignu, pa se repozitorij koji počne iznositi podatke označi dok se to događa. Svaki se repozitorij uspoređuje s vlastitom poviješću, nikad s jednim fiksnim pragom za sve. Na korisničkim računima koje hostira Rediacc otkrivanje je planirano i još nije dostupno.

## Okidač na skok prometa

Na svakoj razini bilježenja okidač prati odlazne bajtove po minuti. Kad jedna minuta prijeđe deseterostruki pomični prosjek samog repozitorija, i to iznad 50 MiB, repozitorij na 24 sata prelazi na bilježenje `full`. Okidaču su najprije potrebna 24 sata promatranja. Minuta koja ga aktivira ne ulazi u prosjek, pa jedno iznošenje podataka ne može podići osnovicu koja bi trebala uhvatiti sljedeće.

Okidač radi na stroju, pa reagira odmah, čak i bez veze s mrežom.

## Detektori na strani poslužitelja

Poslužitelj korisničkih računa pokreće vlastite detektore nad pristiglim zapisima, pa otkrivanje preživi i kompromitiran stroj. Nijedan jezični model ne čita pojedinačne zapise.

| Detektor | Što traži |
|---|---|
| Osnovice po satu u tjednu | Bajtove, veze, odredišta, DNS nazive i procese izvan uobičajenog ritma repozitorija za taj sat |
| Novost toka | Tok različit od dosad viđenih tokova |
| Odstupanja u skupini | Skupinu tokova ocijenjenu kao odstupanje, sa značajkama koje su dovele do ocjene |
| Prvi put viđeno | Proces koji otvara osjetljivu datoteku koju dosad nije otvarao |

Svaki nalaz navodi razloge koji su do njega doveli, a njegovo je objašnjenje sastavljeno od tih razloga.

## Upozorenja

Nalaz postaje obavijest na portalu i e-poruka vlasnicima, administratorima i sigurnosnom kontaktu. Nalaz na stroju koji nije na mreži prebacuje repozitorij na tom stroju na `full`, a isporučuje se kad se veza vrati, s izvornim vremenom otkrivanja.

## Ažuriranja detektora

Parametri detektora isporučuju se kao potpisani paketi, a nepotpisan ili stariji paket odbija se. Instalacije bez pristupa internetu dobivaju isti potpisani paket naredbom `rdc server bundle`, osim ako se zada `--no-models`.

## Sljedeći koraci

1. Otvorite istragu repozitorija da biste na vremenskoj crti vidjeli označene tokove.
2. Prijavite incident da biste zamrznuli dokaze ([Odgovor na incident](/hr/docs/incident-response)).

## Povezano

- [Forenzika](/hr/docs/forensics)
- [Odgovor na incident](/hr/docs/incident-response)
