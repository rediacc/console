---
title: "Razvojna okruženja spremna za nekoliko sekundi"
description: "Forkajte produkcijski repozitorij u izolirano, privremeno razvojno okruženje za nekoliko sekundi, s istim podacima i uslugama."
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: hr
sourceHash: "18f994c9e44e7db7"
---

# Razvojna okruženja spremna za nekoliko sekundi

Testna okruženja s vremenom se udaljavaju od produkcije zbog ručnih izmjena, neusklađenih verzija i zastarjelih podataka. [Fork](/hr/docs/repositories) to sprječava: to je kopija repozitorija koja s izvorom dijeli nepromijenjene podatke, pa se okruženje pokreće za nekoliko sekundi iz stvarnih podataka i stvarnih definicija usluga, a gotovo da ne zauzima dodatni prostor dok se ne počne razlikovati.

> Ova stranica opisuje primjer upotrebe, a ne studiju slučaja nekog kupca.

## Što fork daje programeru

- **Jednakost s produkcijom.** Fork ima datoteke, baze podataka i compose definicije izvornika iz trenutka forkanja.
- **Brzina.** Forkanje traje približno jednako za repozitorij od 1 GB i od 100 GB. `--up` u istom koraku montira i pokreće usluge.
- **Izolacija.** Fork ima vlastiti Docker daemon i vlastite privatne adrese. Rad u njemu ne može utjecati na izvornik.
- **Niska cijena.** Zajednički blokovi spremaju se jednom, pa prostor zauzimaju samo promjene.
- **Sigurne vjerodajnice.** [Tajne repozitorija](/hr/docs/repositories-secrets) ne kopiraju se u forkove, pa razvojna kopija ne može prema vanjskim uslugama nastupati kao produkcijski identitet.

Vjerodajnice zapisane u datoteke unutar repozitorija kopiraju se s podacima. Pogledajte [Što Rediacc ne izolira](/hr/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Stvaranje i odbacivanje okruženja

1. Forkajte repozitorij i pokrenite fork:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Pročitajte proxy rute u ispisu ili pokrenite `rdc machine status server-1 --containers`. Rute forka nalaze se pod poddomenom izvornika, na primjer `api-fork-feature-x.my-app.server-1.example.com`.
3. Radite u forku. `rdc repo diff my-app:feature-x` pokazuje koje su se datoteke promijenile.
4. Kad završite, uklonite ga:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Iste naredbe rade iz skripte ili CI posla, jer je `rdc` alat naredbenog retka. Dodajte `--no-wait` uz `--up` kad sljedeći korak ne treba spremne usluge.

## Čuvanje vrijednog stanja

Fork koji se pokaže korisnim možete zamrznuti u imenovani commit i kasnije ga ponovno otvoriti naredbom checkout. Pogledajte [Grananje kao u Gitu](/hr/docs/repo-branching).

## Povezano

- [Repozitoriji](/hr/docs/repositories)
- [Grananje kao u Gitu](/hr/docs/repo-branching)
- [rdc repo diff](/hr/docs/repo-diff)
- [Oporavak putovanjem kroz vrijeme](/hr/docs/time-travel-recovery)
- [Nadogradnje bez rizika](/hr/docs/risk-free-upgrades)
