---
title: Configurazione del server MCP
description: Collega gli agenti IA all'infrastruttura Rediacc tramite il server Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: it
sourceHash: "ecf6d46229043e2b"
sourceCommit: "83e44bfe75179c0638e5226c62127e9399c783a0"
---

Il Model Context Protocol (MCP) permette a un agente IA di chiamare le operazioni di `rdc` come strumenti invece di digitare comandi di shell. Rediacc offre due server MCP che attingono a un unico registro di strumenti: un server locale che gira sulla macchina dell'utente e un server remoto che serve un grant per ogni agente.

| Server | Trasporto | Si avvia con | Strumenti |
|---|---|---|---|
| Locale | stdio | `rdc mcp serve`, avviato dall'agente | Tutti gli strumenti |
| Remoto | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Tutti tranne gli [strumenti solo locali](/it/docs/ai-agents-mcp-tools#local-only-tools) |

Il server locale richiede `rdc` installato e configurato con almeno una macchina. Il server remoto richiede un grant su una configurazione.

## Server locale

`rdc mcp serve` avvia un server MCP su stdio. L'agente lo avvia come sottoprocesso, e ogni chiamata a uno strumento esegue il comando `rdc` corrispondente con la configurazione e le chiavi SSH esistenti. Tra una chiamata e l'altra non viene conservato nulla.

### Claude Code

1. Aggiungi il server al file `.mcp.json` del progetto:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Per usare una configurazione con nome, aggiungi `"--config", "production"` a `args`.
3. Riavvia Claude Code in modo che carichi il server.

### Cursor

1. Apri Settings, poi MCP Servers, poi Add Server.
2. Imposta il nome su `rdc`, il comando su `rdc mcp serve` e il trasporto su stdio.

### Opzioni

| Opzione | Predefinito | Descrizione |
|--------|---------|-------------|
| `--config <name>` | Configurazione predefinita | Configurazione con nome per ogni comando |
| `--timeout <ms>` | `120000` | Timeout del comando in millisecondi |

Un comando che supera il proprio limite di tempo restituisce un handle di job. L'agente lo segue con `job_wait` e `job_logs` finché il job non termina.

## Server remoto

Per ogni regione gira un server MCP. Ogni agente si collega all'URL di un solo grant, che indica una configurazione, una scadenza e un ambito: un flag di sola lettura, una allowlist di strumenti e pattern di nomi di macchine e repository. I client interattivi come claude.ai accedono con OAuth, mentre gli agenti headless inviano un bearer token dell'agente. Credenziali, durata dei token, regioni e limiti di frequenza sono descritti in [Server MCP remoto](/it/docs/ai-agents-mcp-remote).

## Strumenti

Il [riferimento degli strumenti](/it/docs/ai-agents-mcp-tools) elenca ogni strumento con la sua descrizione e l'indicazione se è distruttivo, più esempi di conversazioni.

Quando un agente si connette, il server invia una breve introduzione: che cosa sono un originale e un fork, che cosa può fare questa connessione e che cosa fare dopo un rifiuto. Lo strumento `help` cerca in tutti i comandi `rdc` e nella documentazione inglese. Risponde con la riga di comando esatta, lo strumento che la esegue, se esiste, e la pagina della documentazione. È presente in ogni connessione e non modifica nulla.

Alcune app di IA caricano tutti gli strumenti di un server in una volta. Per queste, scegliere **Inserisci i 20 strumenti essenziali** quando si crea il grant. Le app che cercano gli strumenti quando servono funzionano meglio con l'elenco completo.

Una chiamata rifiutata dice che cosa manca e, dove una persona può agire, indica il comando o la pagina.

## Sicurezza

I repository grand (originali) restano chiusi a un agente a meno che una persona non lo abiliti prima dell'avvio dell'agente, e solo dove la policy dell'organizzazione lo consente. I fork non richiedono alcuna abilitazione.

1. Esporta l'abilitazione nel terminale prima di avviare l'agente che ospita il server:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Avvia l'agente da quello stesso terminale.

Una variabile impostata dall'agente a sessione in corso non vale. I segreti dei singoli repository possono essere letti come digest ma mai scritti tramite MCP: l'agente riporta alla persona il comando indicato nel campo `next.options[].run` dell'errore. Vedi [Sicurezza degli agenti IA](/it/docs/ai-agents-safety) e [Repository](/it/docs/repositories-secrets).

Un testo letto da un agente, come un file o un log, può contenere un ordine scritto da qualcun altro. In un fork l'agente può seguirlo senza che venga chiesto a una persona, e un fork contiene una copia dei dati dell'originale. Per un agente che legge file di provenienza non affidabile, usare il server remoto con un grant di sola lettura. Il server rifiuta ogni modifica e l'agente non può eseguire comandi propri in un repository. Può avviare il controllo di integrità del repository stesso.

## Correlati

- [Sicurezza degli agenti IA](/it/docs/ai-agents-safety)
- [Configurazione di Claude Code](/it/docs/ai-agents-claude-code)
- [Riferimento dell'output JSON](/it/docs/ai-agents-json-output)
