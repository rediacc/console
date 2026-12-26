---
title: Sigurnosni model
description: Tko što može vidjeti u pohrani konfiguracija, kako su ključevi ograničeni, kako se odobravaju opasne naredbe i što se može oporaviti.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: hr
sourceHash: "202e6d7d5c694fd0"
---

# Sigurnosni model

Ova stranica navodi što pohrana konfiguracija štiti, koji ključ što otvara, kako se odobravaju opasne naredbe i što se može oporaviti. Za postavljanje pogledajte [Pohrana konfiguracija](/hr/docs/config-storage); za sesije i tokene [Sigurnost korisničkog računa i API](/hr/docs/account-security).

## Pravilo

Jedan ključ organizacije šifrira konfiguracije svih timova, ili po jedan ključ za svaki tim kada je uključena [izolacija timova](/hr/docs/config-storage#team-isolation). Poslužitelj pohranjuje samo šifrirani sadržaj. Nikada ne drži nijedan od tih ključeva, tajnu za otključavanje člana ni privatni ključ člana, pa ne može dešifrirati konfiguraciju. Hostirana usluga naredbi tijekom rada u svojoj radnoj memoriji otvara dijelove konfiguracije. Za AI razgovor to je cijela konfiguracija, ali od ključeva pružatelja AI usluga samo onaj koji se koristi. [Što otvara i na koliko dugo](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Tko što može vidjeti

![Hijerarhija ključeva](/img/security-key-hierarchy.svg)

![Tko može vidjeti sadržaj konfiguracije](/img/security-who-can-see.svg)

| Napadač ima | Vidi sadržaj konfiguracije | Zašto |
|---|---|---|
| Samo kopiju baze podataka | Ne | Podaci konfiguracije ne pohranjuju se u bazi podataka |
| Bazu podataka i pohranu objekata | Ne | Vlastiti slojevi poslužitelja nisu dovoljni bez ključa za otključavanje nekog člana |
| Potpuno kompromitiran poslužitelj | Ne iz pohranjenih podataka | Na poslužitelju nema ključa organizacije, tajne za otključavanje ni privatnog ključa. Poslužitelj koji poslužuje izmijenjenu web-aplikaciju može koristiti ključ dok je konfiguracija otključana ([Što nikakav dizajn ne može spriječiti](/hr/docs/security-model-console#what-no-design-can-stop)) |
| Uređaj uklonjenog člana | Ono što je već preuzeto | Sljedeća promjena ključa ne daje mu ništa |
| Procurjela vjerodajnica agenta | Najviše jednu konfiguraciju, kao taj korisnik | Pogledajte [Sigurnosni model: agenti i pravila](/hr/docs/security-model-agents) |

Poslužitelj i dalje vidi metapodatke (ID-ove konfiguracija, timove, verzije, vremenske oznake, veličine) i može odbiti ili odgoditi zahtjeve te izbrisati konfiguracije. Svaki pohranjeni blob vezan je uz svoje spremište, konfiguraciju, tim i verziju, pa ga poslužitelj ne može neopaženo zamijeniti ili urediti, a CLI odbija verziju stariju od one koju je već vidio.

## Doseg ključeva

![Doseg ključeva](/img/security-key-scope.svg)

- Svaka organizacija prema zadanim postavkama ima jedno spremište konfiguracija i jedan ključ organizacije. Timovi su tada kontrola pristupa na strani poslužitelja, a ne zasebni ključevi. Uz [izolaciju timova](/hr/docs/config-storage#team-isolation) svaki tim ima vlastito spremište i ključ.
- Svaki član ima osobni ključ koji daje pristup ključu organizacije, a taj osobni ključ otvara svaki od članovih načina otključavanja: ključ za otključavanje ili kod za oporavak.
- Svaka konfiguracija ima vlastiti ključ sadržaja, pa ovlaštenje za jednu konfiguraciju ne otvara nijednu drugu.
- Tajna stroja upisuje jedan stroj bez sučelja i djeluje kao član koji ju je izradio.

## Odobrenja i pristupni ključevi

Svaka opasna naredba traži jedan dodir ključa za odobravanje, a organizacija može dopustiti vremenski ograničene iznimke. Uloge i načini opisani su na stranici [Sigurnosni model: odobrenja, promjena ključa i oporavak](/hr/docs/security-model-approvals). Svaki član čuva kod za oporavak i drugi ključ za otključavanje.

## Pravila

Pravila organizacije, dodatno sužena pravilima tima, gornja su granica onoga što agent smije raditi. Pohranjuju se šifrirana, pa ih poslužitelj ne može čitati. Mogu ih zapisivati samo vlasnici i administratori (i administratori tima za svoj tim), uz 2FA, sesiju s povišenim ovlastima i odobrenje. Pojedinosti su na stranici [Sigurnosni model: agenti i pravila](/hr/docs/security-model-agents#policy).

## Agenti i udaljeni MCP

URL udaljenog MCP-a imenuje ovlaštenje i ne nosi ključ. Vjerodajnica putuje u zaglavlju, a vjerodajnica u URL-u odbija se. Ovlaštenje prema zadanim postavkama istječe nakon 7 dana. Procurjela vjerodajnica djeluje kao taj korisnik na toj jednoj konfiguraciji dok ovlaštenje ne istekne ili se ne opozove. Pojedinosti su na stranici [Sigurnosni model: agenti i pravila](/hr/docs/security-model-agents#agents-and-remote-mcp).

## Promjena ključa

Promjenom ključa organizacije svaka se konfiguracija šifrira novim ključem, a uklonjeni članovi ne dobivaju ništa ([pojedinosti](/hr/docs/security-model-approvals#key-change)).

## Što se može oporaviti

Izgubljen uređaj ili izgubljeni ključevi za otključavanje mogu se nadoknaditi drugim ključem za otključavanje ili kompletom za oporavak. Člana koji izgubi sve ponovno dodaje vlasnik ili administrator. Ako posljednji nositelj ključa izgubi sve, ništa se ne može oporaviti. Pogledajte [oporavak](/hr/docs/security-model-approvals#what-is-recoverable).

## Povezano

- [Sigurnosni model: agenti i pravila](/hr/docs/security-model-agents)
- [Sigurnosni model: odobrenja, promjena ključa i oporavak](/hr/docs/security-model-approvals)
- [Sigurnosni model: konzola, strojevi i preglednik](/hr/docs/security-model-console)
- [Pohrana konfiguracija](/hr/docs/config-storage)
- [Sigurnost korisničkog računa i API](/hr/docs/account-security)
