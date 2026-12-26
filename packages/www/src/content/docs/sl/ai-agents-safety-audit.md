---
title: Revizijski dnevnik dejanj agentov UI
description: Preberite in preverite lokalni revizijski dnevnik, ki razkrije poseganje in beleži vsako spremembo konfiguracije, zavrnitev in razkritje prek rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: sl
sourceHash: "e4ad9668090b51c9"
---

Vsaka sprememba konfiguracije, vsaka zavrnitev in vsaka odobritev `--reveal`, narejena prek `rdc`, zapiše eno vrstico v lokalni revizijski dnevnik. Vsaka vrstica vsebuje zgoščeno vrednost vrstice pred njo, zato urejanje ali brisanje katere koli vrstice prekine verigo za vse vrstice za njo. Dnevnik nikoli ne vsebuje skrivnih vrednosti, zato ga lahko varno pokažete varnostnemu pregledovalcu ali priložite poročilu o napaki. Veriga ima omejitev: dnevnik je datoteka na računalniku, na katerem teče `rdc`, zato bi oseba, ki ta računalnik obvladuje, še vedno lahko zamenjala celotno datoteko.

## Kaj zapiše vrstica

Vsaka vrstica je JSON s časom, akterjem (`human` ali `agent` z znaki, po katerih je bil prepoznan), ukazom, spremenjenimi potmi konfiguracije, izidom in zgoščeno vrednostjo prejšnje vrstice. Izid je `ok`, `refused` (z razlogom) ali `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Dnevnik je v uporabnikovi konfiguracijski mapi Rediacc, bere ga lahko samo ta uporabnik, ko doseže 10 MB, pa se začne nova datoteka. Pri organizacijah, ki uporabljajo šifrirano shrambo konfiguracij, strežnik hrani drugo verigo za vsako organizacijo in dan.

## Branje dnevnika

1. Izpišite zadnje vnose: `rdc config audit log --since 24h`.
2. Zožite po poti: `rdc config audit log --path '/credentials/*'`.
3. Prikažite samo dejanja agentov: `rdc config audit log --actor agent`.
4. Spremljajte nove vnose v živo: `rdc config audit tail` (ustavite z Ctrl+C).

## Preverjanje verige

Zaženite `rdc config audit verify`. Sporoči, da je veriga nepoškodovana v vseh N vnosih, ali pa prvo vrstico, kjer je bila datoteka urejena ali poškodovana.

## Česa dnevnik nikoli ne vsebuje

- Skrivnih vrednosti v berljivi obliki, gesel, žetonov in ključev SSH.
- Stare in nove vrednosti neuspelega preverjanja `--current`. Prikaže se samo prvih 8 znakov zgoščene vrednosti.

## Povezane strani

- [Varnost agentov UI](/sl/docs/ai-agents-safety)
- [Skrivnosti, zakrivanje in forki](/sl/docs/ai-agents-safety-secrets)
- [Varnostni model](/sl/docs/security-model)
