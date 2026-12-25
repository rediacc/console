---
title: Razvojna okolja, ki se zaženejo v nekaj sekundah
description: V nekaj sekundah forkajte produkcijski repozitorij v izolirano razvojno okolje za enkratno uporabo z enakimi podatki in storitvami.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: sl
sourceHash: "18f994c9e44e7db7"
---

# Razvojna okolja, ki se zaženejo v nekaj sekundah

Testna okolja se od produkcije oddaljujejo zaradi ročnih sprememb, neusklajenih različic in zastarelih podatkov. [Fork](/sl/docs/repositories) se temu izogne: je kopija repozitorija, ki si z izvirnikom deli nespremenjene podatke, zato se okolje zažene v nekaj sekundah iz pravih podatkov in pravih definicij storitev ter skoraj ne zasede dodatnega diska, dokler se ne razlikuje od izvirnika.

> Ta stran opisuje primer uporabe in ne študije primera pri stranki.

## Kaj fork da razvijalcu

- **Enakost s produkcijo.** Fork ima datoteke, podatkovne zbirke in definicije compose izvirnika iz trenutka forkanja.
- **Hitrost.** Forkanje traja približno enako za repozitorij z 1 GB in za repozitorij s 100 GB. `--up` v istem koraku priklopi in zažene storitve.
- **Izolacija.** Fork ima svoj demon Docker in svoje zasebne naslove. Delo v njem se ne more dotakniti izvirnika.
- **Nizek strošek.** Skupni bloki so shranjeni enkrat, zato prostor zasedejo samo spremembe.
- **Varne poverilnice.** [Skrivnosti repozitorija](/sl/docs/repositories-secrets) se ne kopirajo v forke, zato razvojna kopija do zunanjih storitev ne more nastopati kot produkcijski subjekt.

Poverilnice, zapisane v datoteke znotraj repozitorija, se kopirajo skupaj s podatki. Glejte [Česa Rediacc ne izolira](/sl/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Ustvarite in zavrzite okolje

1. Forkajte repozitorij in ga zaženite:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. V izpisu preberite poti posredniškega strežnika ali zaženite `rdc machine status server-1 --containers`. Poti forka so pod poddomeno izvirnika, na primer `api-fork-feature-x.my-app.server-1.example.com`.
3. Delajte v forku. `rdc repo diff my-app:feature-x` pokaže, katere datoteke so se spremenile.
4. Ko končate, ga odstranite:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Iste ukaze lahko zaženete iz skripta ali opravila CI, ker je `rdc` orodje za ukazno vrstico. Ukazu z `--up` dodajte `--no-wait`, kadar naslednji korak ne potrebuje pripravljenih storitev.

## Ohranite stanje, ki ga je vredno ohraniti

Fork, ki se izkaže za uporabnega, lahko zamrznete v poimenovan commit in ga pozneje znova prevzamete. Glejte [Vejanje kot v Git](/sl/docs/repo-branching).

## Povezane strani

- [Repozitoriji](/sl/docs/repositories)
- [Vejanje kot v Git](/sl/docs/repo-branching)
- [rdc repo diff](/sl/docs/repo-diff)
- [Obnovitev s potovanjem v času](/sl/docs/time-travel-recovery)
- [Nadgradnje brez tveganja](/sl/docs/risk-free-upgrades)
