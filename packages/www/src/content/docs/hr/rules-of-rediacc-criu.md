---
title: "Pravila za migraciju uživo"
description: "Memorija spremnika u ovoj se verziji ne sprema: što radi --checkpoint i što to znači za aplikaciju."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: hr
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Pravila za migraciju uživo

> Memorija pokrenutih spremnika u ovoj se verziji ne sprema niti vraća. Svaka se aplikacija pokreće sa svojeg diska.

| Naredba | Učinak |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | U ovoj se verziji odbija. Aplikacija se pokreće sa svojeg diska. |
| `rdc repo push <repo> --to <machine> --checkpoint` | U ovoj se verziji odbija. Aplikacija se pokreće sa svojeg diska. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | U ovoj se verziji odbija. Aplikacija se pokreće sa svojeg diska. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | U ovoj se verziji odbija. Aplikacija se pokreće sa svojeg diska. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | U ovoj se verziji odbija. Aplikacija se pokreće sa svojeg diska. |
| `rdc repo up <repo> --skip-checkpoint` | U ovoj verziji nema učinka: aplikacija se uvijek pokreće sa svojeg diska. |
| `renet hub start --checkpoint` i oznaka `rediacc.hub.checkpoint` | U ovoj verziji nema učinka: neaktivni se spremnik uklanja, a njegov radni prostor ostaje. |
| Oznaka `rediacc.checkpoint=true` | U ovoj verziji nema učinka: ne sprema ništa i ne daje spremniku nikakva dodatna prava. To se javlja pri pokretanju aplikacije. |

## Što to znači za aplikaciju

- **Memorija nestaje zaustavljanjem.** Ono što spremnik drži samo u memoriji gubi se nakon zaustavljanja, premještanja ili pokretanja na drugom stroju, a fork to ne dobiva. Sve što mora ostati sačuvano držite u volumenu.
- **Veze se također prekidaju.** Svaka trajna veza (poolovi veza s bazom, websocketi, redovi čekanja) mora se sama ponovno spojiti. Koristite biblioteke koje to rade.
- **Kopija pokrenute aplikacije** sadrži ono što je u tom trenutku na disku, kao nakon nestanka struje. Za kopiju koja sadrži sve najprije zaustavite aplikaciju.
- **Prava.** Usluga kojoj za vlastite potrebe treba capability poput `NET_ADMIN` navodi je u svojoj compose datoteci pomoću `cap_add`. [Oznake za capabilities](/hr/docs/services-privileges#capability-labels) navode koje se prihvaćaju.
- **Politikama ponovnog pokretanja** upravlja se automatski. Ne dirajte ih.
- **Adrese.** Na druge se usluge spajajte po nazivu usluge, a ne po Docker DNS nazivima.

## Memorija koju je spremila ranija verzija

Aplikacija još može imati memoriju koju je spremila ranija verzija. Sljedeće pokretanje tu memoriju ne koristi: sklanja je na stranu unutar volumena, a aplikacija se pokreće sa svojeg diska. Pri pokretanju se navodi naredba koja je briše.

## Povezano

- [Pravila za Rediacc](/hr/docs/rules-of-rediacc)
- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Repozitoriji](/hr/docs/repositories)
- [Vodič: migracija uživo](/hr/docs/tutorial-live-migration)
