---
title: Revizijski dnevnik radnji AI agenata
description: Čitajte i provjeravajte lokalni revizijski dnevnik otporan na neprimjetne izmjene, koji bilježi svaku promjenu konfiguracije, odbijanje i otkrivanje putem rdc-a.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: hr
sourceHash: "e4ad9668090b51c9"
---

Svaka promjena konfiguracije, svako odbijanje i svako odobrenje zastavice `--reveal` putem `rdc` zapisuje jedan redak u lokalni revizijski dnevnik. Svaki redak sadrži hash prethodnog retka, pa uređivanje ili brisanje bilo kojeg retka prekida lanac za sve retke iza njega. Dnevnik nikada ne sadrži tajne vrijednosti, pa ga je sigurno podijeliti sa sigurnosnim revizorom ili priložiti prijavi pogreške. Lanac ima ograničenje: dnevnik je datoteka na računalu na kojem se pokreće `rdc`, pa bi osoba koja upravlja tim računalom i dalje mogla zamijeniti cijelu datoteku.

## Što redak bilježi

Svaki je redak JSON s vremenom, počiniteljem (`human` ili `agent` sa signalima po kojima je prepoznat), naredbom, dotaknutim putanjama konfiguracije, ishodom i hashom prethodnog retka. Ishod je `ok`, `refused` (uz razlog) ili `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Dnevnik se nalazi u korisnikovu direktoriju Rediacc konfiguracije, čitljiv je samo tom korisniku i rotira se kada dosegne 10 MB. Za organizacije koje koriste šifrirano spremište konfiguracija poslužitelj vodi drugi lanac po organizaciji i danu.

## Čitanje dnevnika

1. Prikažite nedavne zapise: `rdc config audit log --since 24h`.
2. Suzite po putanji: `rdc config audit log --path '/credentials/*'`.
3. Prikažite samo radnje agenata: `rdc config audit log --actor agent`.
4. Pratite nove zapise uživo: `rdc config audit tail` (zaustavljate s Ctrl+C).

## Provjera lanca

Pokrenite `rdc config audit verify`. Naredba javlja ili da je lanac netaknut kroz N zapisa, ili prvi redak na kojem je datoteka izmijenjena ili oštećena.

## Što dnevnik nikada ne sadrži

- Tajne vrijednosti, zaporke, tokene i SSH ključeve u čitljivom obliku.
- Staru i novu vrijednost neuspjele provjere `--current`. Pojavljuje se samo prefiks sažetka od 8 znakova.

## Povezano

- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
- [Tajne, skrivanje i forkovi](/hr/docs/ai-agents-safety-secrets)
- [Sigurnosni model](/hr/docs/security-model)
