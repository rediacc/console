---
title: Registro di audit delle azioni degli agenti IA
description: Leggi e verifica il registro di audit locale a prova di manomissione che registra ogni modifica di configurazione, rifiuto e rivelazione effettuati tramite rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: it
sourceHash: "e4ad9668090b51c9"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Ogni modifica della configurazione, ogni rifiuto e ogni concessione di `--reveal` effettuati tramite `rdc` scrivono una riga in un registro di audit locale. Ogni riga contiene l'hash della riga precedente, quindi modificare o eliminare una riga qualsiasi spezza la catena per tutte le righe successive. Il registro non contiene mai valori segreti, e per questo può essere condiviso con chi esegue una revisione di sicurezza o allegato a una segnalazione di bug. La catena ha un limite: il registro è un file sul computer dove gira `rdc`, quindi chi controlla quel computer potrebbe comunque sostituire l'intero file.

## Cosa registra una riga

Ogni riga è un JSON con l'ora, l'attore (`human`, oppure `agent` con i segnali che lo hanno identificato), il comando, i percorsi di configurazione toccati, l'esito e l'hash della riga precedente. L'esito è `ok`, `refused` (con un motivo) o `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Il registro si trova nella directory di configurazione Rediacc dell'utente, è leggibile solo da quell'utente e ruota a 10 MB. Per le organizzazioni che usano l'archivio di configurazione cifrato, il server conserva una seconda catena per organizzazione e per giorno.

## Leggere il registro

1. Elenca le voci recenti: `rdc config audit log --since 24h`.
2. Restringi per percorso: `rdc config audit log --path '/credentials/*'`.
3. Mostra solo le azioni degli agenti: `rdc config audit log --actor agent`.
4. Segui le nuove voci in tempo reale: `rdc config audit tail` (Ctrl+C lo interrompe).

## Verificare la catena

Esegui `rdc config audit verify`. Segnala che la catena è integra su N voci, oppure la prima riga in cui il file è stato modificato o danneggiato.

## Cosa non contiene mai il registro

- Valori segreti in chiaro, passphrase, token e chiavi SSH.
- Il vecchio e il nuovo valore di un controllo `--current` fallito. Compare solo il prefisso di 8 caratteri del digest.

## Correlati

- [Sicurezza degli agenti IA](/it/docs/ai-agents-safety)
- [Segreti, redazione e fork](/it/docs/ai-agents-safety-secrets)
- [Modello di sicurezza](/it/docs/security-model)
