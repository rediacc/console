---
title: Jurnal de audit pentru acțiunile agenților AI
description: Citiți și verificați jurnalul de audit local, în care orice alterare iese la iveală și care înregistrează fiecare modificare a configurației, refuz și afișare de secrete făcută prin rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: ro
sourceHash: "e4ad9668090b51c9"
---

Fiecare modificare a configurației, fiecare refuz și fiecare permisiune `--reveal` acordată prin `rdc` scrie un rând într-un jurnal de audit local. Fiecare rând conține hashul rândului dinaintea lui, așa că editarea sau ștergerea oricărui rând rupe lanțul pentru toate rândurile de după el. Jurnalul nu conține niciodată valori secrete, așa că îl puteți arăta fără risc unui evaluator de securitate sau atașa la un raport de eroare. Lanțul are o limită: jurnalul este un fișier pe computerul pe care rulează `rdc`, așa că o persoană care controlează acel computer ar putea totuși să înlocuiască întregul fișier.

## Ce înregistrează un rând

Fiecare rând este un JSON cu ora, autorul (`human` sau `agent`, cu semnalele care l-au identificat), comanda, căile din configurație atinse, rezultatul și hashul rândului anterior. Rezultatul este `ok`, `refused` (cu un motiv) sau `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Jurnalul se află în directorul de configurare Rediacc al utilizatorului, poate fi citit numai de acel utilizator și este rotit la 10 MB. Pentru organizațiile care folosesc spațiul de configurații criptat, serverul păstrează un al doilea lanț pentru fiecare organizație și zi.

## Citirea jurnalului

1. Listați intrările recente: `rdc config audit log --since 24h`.
2. Restrângeți după cale: `rdc config audit log --path '/credentials/*'`.
3. Afișați numai acțiunile agenților: `rdc config audit log --actor agent`.
4. Urmăriți în timp real intrările noi: `rdc config audit tail` (Ctrl+C oprește urmărirea).

## Verificarea lanțului

Rulați `rdc config audit verify`. Comanda raportează fie că lanțul este intact pe N intrări, fie primul rând de la care fișierul a fost editat sau corupt.

## Ce nu conține niciodată jurnalul

- Valori secrete în clar, fraze de acces, tokenuri și chei SSH.
- Valoarea veche și cea nouă de la o verificare `--current` eșuată. Apare numai prefixul de 8 caractere al hashului.

## Pagini conexe

- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
- [Secrete, mascare și forkuri](/ro/docs/ai-agents-safety-secrets)
- [Modelul de securitate](/ro/docs/security-model)
