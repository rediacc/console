---
title: "Što je potrebno za svaku operaciju"
description: "Koje operacije na repozitoriju zahtijevaju valjanu licencu, što i dalje radi nakon završetka pretplate i kako se oporaviti nakon neuspjelog licenciranja."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: hr
sourceHash: "2aae94fb62c6febe"
---

# Što je potrebno za svaku operaciju

Licenca repozitorija veže jedan repozitorij uz jedan stroj i jednu pretplatu. Operacije se provjeravaju na jednoj od četiri razine, a razina određuje što zaustavlja istekla licenca ili pretplata koja je prestala vrijediti.

| Razina | Operacije | Provjerava se istek |
|---|---|---|
| Stvaranje | `repo create`, `repo fork`, `repo commit` | Da, a licenca se najprije izdaje |
| Potpuna | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, zakazane sigurnosne kopije | Da |
| Rad | `repo up`, `repo up --all`, `repo exec`, automatsko pokretanje nakon ponovnog pokretanja | Ne |
| Bez provjere | `repo down`, `repo delete`, naredbe za popis i samo za čitanje | Licenca nije potrebna |

Potpisi, vezanje uz stroj i vezanje uz repozitorij provjeravaju se na svakoj razini. Samo su za rad ublaženi vremenski rokovi, pa istekla licenca nikada ne može spriječiti pokretanje ili gašenje repozitorija.

Stroj iznad ograničenja paketa ne preuzima nove radnje; ono što je pokrenuto radi dalje. Pogledajte [Strojevi i klasteri](/hr/docs/subscription-licensing-slots).

## Nakon završetka pretplate

Pokrenuti repozitoriji i dalje rade. Za sve ostalo vrijede dva pravila:

- **Operacije koje trebaju poslužitelj korisničkih računa** prestaju odmah, jer poslužitelj odbija potpisivati: `create`, `fork` i svako osvježavanje ili obnavljanje licence.
- **Operacije koje trebaju samo valjanu instaliranu licencu** nastavljaju se do njezina konačnog isteka: `resize`, `expand` i prijenos sigurnosnih kopija. Licenca repozitorija konačno istječe 60 dana nakon datuma završetka pretplate. Licenca forka traje najviše 7 dana, pa se strojevi s mnogo forkova oslanjaju na [samostalno produljenje](/hr/docs/subscription-licensing-renewal).

Pretplata koja je prestala vrijediti zato odmah zaustavlja rast flote, a rast postojećih repozitorija nakon 60 dana.

## Strojevi izvan mreže

Provjera valjanosti odvija se na stroju, pa pokretanje naredbi ne zahtijeva vezu s poslužiteljem korisničkih računa. Provjera potpisa ne može se isključiti. Istekla licenca mora se zamijeniti prije `resize` ili `expand`, s radne stanice ili tako da je stroj sam produlji.

## Premještanje VM-a

ID stroja izvodi se iz hardverskih identifikatora i mijenja se kada pružatelj usluga premjesti VM. Licenca se prihvaća 40 dana od dana izdavanja, i kada se ID stroja više ne podudara. Osvježavanje unutar tog razdoblja veže je uz novi ID. Na paketu koji se bez naknade daje organizaciji koja nikada nije platila to razdoblje iznosi 72 sata. Unutar tog razdoblja repozitoriji i dalje rade bez ručnih koraka, a nakon osvježavanja premješteni se stroj za [broj strojeva](/hr/docs/subscription-licensing-slots) računa kao isti stroj. Provjerite s `rdc machine status <machine> --system --licenses`.

## Oporavak nakon neuspjeha

| Rezultat | Ponašanje |
|---|---|
| `missing` | `rdc` po potrebi autorizira, osvježava licence i jednom ponavlja pokušaj. Uobičajeno pri prvoj upotrebi unutar svježe forkanog spremišta podataka |
| `expired` | `rdc` osvježava licence i jednom ponavlja pokušaj |
| `machine_mismatch` | Ne uspijeva; izdajte licencu ponovno s trenutačnog stroja |
| `repository_mismatch` | Ne uspijeva; izričito osvježite licence s `rdc plan refresh` |
| `identity_mismatch` | Ne uspijeva; repozitorij ne odgovara instaliranoj licenci, na primjer datoteka kopirana iz drugog spremišta podataka |
| `invalid_signature`, `sequence_regression` | Ne uspijeva kao problem cjelovitosti |
| `cert_expired` | Ne uspijeva nijedna operacija razina Stvaranje i Potpuna, dok `repo up` i automatsko pokretanje i dalje rade. Produljite delegacijski certifikat |
| `cert_invalid` | Ne uspijeva; ponovno izdajte certifikat nakon što otklonite prekoračenje ograničenja |

Neuspjeli slučajevi ne troše pozive za osvježavanje ili izdavanje na korisničkom računu.

## Povezano

- [Pretplata i licenciranje](/hr/docs/subscription-licensing)
- [Lanac licenci i delegiranje](/hr/docs/license-chain)
- [Repozitoriji](/hr/docs/repositories)
