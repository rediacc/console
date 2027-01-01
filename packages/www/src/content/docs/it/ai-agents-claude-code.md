---
title: Guida alla configurazione di Claude Code
description: Guida passo passo per configurare Claude Code nella gestione autonoma dell'infrastruttura Rediacc.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: it
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Claude Code lavora con Rediacc tramite la CLI `rdc`. Un file di progetto gli fornisce una volta per tutte comandi e regole, e la CLI riconosce Claude Code come agente e applica le [protezioni per gli agenti](/it/docs/ai-agents-safety): le modifiche sensibili richiedono `--current`, `rdc config edit` viene rifiutato e i repository grand restano chiusi a meno che una persona non li abiliti.

## Configurazione

1. Installa la CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Copia il [template AGENTS.md](/it/docs/agents-md-template) nella radice del progetto con il nome `CLAUDE.md`.
3. Avvia Claude Code nella directory del progetto. Legge `CLAUDE.md` all'avvio e lo tiene come contesto.

Un `CLAUDE.md` minimo richiede le operazioni comuni e tre regole:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Pre-autorizzare i comandi di sola lettura

Claude Code chiede il permesso prima di eseguire `rdc`. Per saltare la richiesta nei controlli di sola lettura, consenti questi pattern nelle impostazioni di Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Lascia fuori dall'elenco `rdc repo up` e `rdc repo delete`, così Claude Code chiede ogni volta.

## Esempi di attività

Controllare una macchina: chiedi lo stato di `prod-1`. Claude Code esegue `rdc machine status prod-1 -o json` e legge macchina, repository, container e servizi.

Distribuire un repository:

1. Chiedi di distribuire `mail` su `prod-1`.
2. Claude Code mostra l'anteprima con `rdc repo up mail@prod-1 --dry-run -o json`.
3. Dopo l'approvazione esegue `rdc repo up mail@prod-1 --yes`.

Diagnosticare un container non integro:

1. Claude Code elenca gli stati dei container con `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Legge i log recenti con `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Sincronizzare i file: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` mostra l'anteprima, e lo stesso comando senza `--dry-run` trasferisce i file.

## Suggerimenti

- Claude Code gira senza terminale, quindi l'output è già in JSON e `-o json` è facoltativo.
- `rdc --help-all` permette a Claude Code di scoprire tutti i comandi.
- `--fields` mantiene basso l'uso del contesto quando servono solo alcune chiavi.
- Quando una precondizione fallisce, Claude Code riporta all'utente il comando indicato nel campo `next.options[].run` dell'errore.

## Correlati

- [Sicurezza degli agenti IA](/it/docs/ai-agents-safety)
- [Configurazione del server MCP](/it/docs/ai-agents-mcp)
- [Riferimento dell'output JSON](/it/docs/ai-agents-json-output)
