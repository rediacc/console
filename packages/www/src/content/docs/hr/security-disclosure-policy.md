---
title: "Pravila o prijavljivanju ranjivosti"
description: "Kako prijaviti sigurnosnu ranjivost u sustavu Rediacc: opseg, sigurna luka, način prijave i koja vremena odgovora možete očekivati."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: hr
sourceHash: "4ffe6edec047bdfd"
---

Rediacc rado prima prijave sigurnosnih ranjivosti u svojim proizvodima i uslugama. Ova pravila navode što je obuhvaćeno, kako prijaviti i što prijavitelj može očekivati. Strojno čitljiva datoteka s kontaktom nalazi se na `/.well-known/security.txt` (RFC 9116).

## Opseg

Obuhvaćeno:

- `rdc` CLI i Rediacc agent na poslužitelju.
- Poslužitelj korisničkih računa, njegov web portal i njegov API.
- Web-mjesta tvrtke Rediacc pod `rediacc.com` i `rediacc.cloud`.
- Izdani artefakti: binarne datoteke, slike spremnika i instalacijski programi.

Nije obuhvaćeno:

- Nalazi za koje je potreban fizički pristup stroju ili krajnja točka koju prijavitelj već nadzire.
- Uskraćivanje usluge volumenom prometa, neželjena pošta i socijalni inženjering nad osobljem.
- Izvješća automatskih skenera bez dokazanog utjecaja.
- Ranjivosti u softveru trećih strana koji Rediacc distribuira nepromijenjen. Njih treba prijaviti izvornom projektu, a kopija je ovdje dobrodošla.

## Kako prijaviti

Prijavu pošaljite na [security@rediacc.com](mailto:security@rediacc.com), po mogućnosti na engleskom, i navedite:

1. Pogođeni proizvod i verziju ili URL.
2. Korake za reproduciranje ili dokaz koncepta.
3. Očekivani utjecaj.
4. Je li problem već javan ili se iskorištava.
5. Kontaktnu adresu i želite li biti navedeni kao zaslužni.

Stvarni podaci kupaca ne smiju biti u prijavi: dovoljan je minimalni dokaz pristupa.

## Sigurna luka

Rediacc neće pokretati ni podupirati pravne postupke protiv prijavitelja koji postupa u dobroj vjeri, što znači da prijavitelj:

- Testira samo vlastite korisničke račune, strojeve i podatke ili resurse u vlasništvu tvrtke Rediacc.
- Staje kad dokaže problem, bez čitanja, mijenjanja, kopiranja ili brisanja tuđih podataka.
- Ne narušava uslugu drugim korisnicima.
- Prijavljuje bez odgode i čuva pojedinosti povjerljivima do datuma objave.

Rad unutar tih granica smatra se ovlaštenim, a Rediacc će to potvrditi trećoj strani koja pita.

## Vremena odgovora

| Korak | Cilj |
|---|---|
| Potvrda primitka | 2 radna dana |
| Prva procjena, s ozbiljnošću | 5 radnih dana |
| Obavijesti o statusu dok je prijava otvorena | Najmanje svakih 14 dana |
| Ispravak ili ublažavanje, kritični problem | 14 dana od procjene |
| Ispravak ili ublažavanje, ostali potvrđeni problemi | 90 dana od procjene |

Prijava koja treba više vremena dobiva objašnjenje i novi datum.

## Usklađena objava

Pojedinosti se objavljuju zajedno s ispravkom, u pravilu unutar 90 dana od prve procjene. Prijavitelj koji želi raniju ili kasniju objavu predlaže datum, a o njemu se dogovaraju obje strane. Ranjivost koja se već iskorištava u stvarnim napadima obrađuje se kao incident ([Odgovor na sigurnosne incidente](/hr/docs/security-incident-response)).

## Navođenje zasluga

Potvrđena prijava navodi se u bilješkama o izdanju ili sigurnosnoj obavijesti pod imenom ili nadimkom koji prijavitelj odabere. Rediacc nema plaćeni program nagrada za pronalazak ranjivosti.

## Povezano

- [Odgovor na sigurnosne incidente](/hr/docs/security-incident-response)
- [Sigurnost korisničkog računa i API](/hr/docs/account-security)
