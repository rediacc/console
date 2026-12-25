---
title: Sicurezza dell'account e API
description: Metodi di accesso, token API, sessioni, modello dei permessi e autenticazione della CLI.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: it
sourceHash: "a28aac8898e51ee2"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# Sicurezza dell'account e API

Rediacc autentica le persone nel portale, gli script e gli agenti tramite token API, e la CLI tramite un flusso con codice dispositivo. Tre livelli di permessi stabiliscono cosa può fare ciascuno di loro.

## Metodi di accesso

![Flusso di autenticazione](/img/account-auth-flow.svg)

- **Password.** Email e password.
- **Magic link.** Un link senza password inviato per email, valido 15 minuti.
- **Autenticazione a due fattori.** Un'app di autenticazione (TOTP) con codici di backup. Con la 2FA attiva, l'accesso richiede la password o il magic link più un codice a 6 cifre.
- **Account collegati.** Un account Google, GitHub, Microsoft o GitLab collegato in **Impostazioni** accede senza password. Una sessione avviata così deve dimostrare un fattore locale, come un codice dell'app di autenticazione, prima di modificare le credenziali. Vedi [Single sign-on e account collegati](/it/docs/single-sign-on).

Gestisci profilo, password e 2FA in [Attività, sessioni e impostazioni](/it/docs/account-security-activity).

Dopo che la configurazione della 2FA ha mostrato i codici di backup, il pulsante `Ho salvato i miei codici` registra che sono conservati. Il pulsante **Conferma codici di backup** nelle impostazioni dell'account fa lo stesso in un secondo momento. Rigenerare i codici cancella la conferma, e la riga I codici di backup sono salvati della checklist di sicurezza la segue. Proprietari e admin di un'organizzazione vedono lo stato a due fattori dei membri in [Sicurezza dell'organizzazione](/it/docs/organization-security).

## Token API

I token API autenticano le operazioni tra macchine, come l'attivazione della licenza e i controlli di stato.

![Ciclo di vita del token API](/img/account-api-token-lifecycle.svg)

1. Apri **Token** nel portale e seleziona **+ Crea token**.
2. Scegli gli ambiti (scope) e, se vuoi, un team.
3. Copia il token. Il valore viene mostrato una sola volta.

Un token è legato all'indirizzo IP della sua prima richiesta, può essere limitato a un solo team e viene revocato quando il suo creatore lascia l'organizzazione.

### Quando cambia l'indirizzo IP

Un token viene rifiutato da qualsiasi indirizzo diverso dal suo, per esempio dopo che un provider internet ne assegna uno nuovo.

- **Terminale interattivo con 2FA attiva.** La CLI chiede il codice a 6 cifre, sposta il token sul nuovo indirizzo e ripete il comando. I codici di backup non sono accettati per lo spostamento.
- **Script e CI.** Il comando fallisce e indica due soluzioni: eseguire una volta un qualsiasi comando `rdc` in un terminale interattivo, come `rdc auth status`, e inserire il codice, oppure eseguire `rdc auth login`.
- **2FA disattivata.** Il token non può essere spostato. `rdc auth login` ne emette uno nuovo.
- **Codici errati.** 5 codici errati entro 15 minuti bloccano lo spostamento, prima per 5 minuti e poi per il doppio del tempo a ogni blocco, fino a 1 ora. Dopo 4 blocchi il token non può essere spostato fino al successivo `rdc auth login`.

Ogni spostamento compare nel registro attività del portale con il vecchio e il nuovo indirizzo.

## Accedere con la CLI

```bash
rdc auth login
```

Il comando stampa un codice e un indirizzo come `/account/authorize`. Approvando il codice in un browser si completa l'accesso, e questo funziona anche su macchine senza interfaccia grafica. Per l'automazione, passa un token con `rdc auth login --token -` oppure imposta `REDIACC_TOKEN`.

L'[archivio di configurazione](/it/docs/config-storage) usa un'approvazione separata, legata all'account con cui si è effettuato l'accesso, che scade dopo 10 minuti. Il [Modello di sicurezza](/it/docs/security-model) spiega chi può vedere cosa.

## Sessioni

| Sessione | Durata | Rinnovo |
|---|---|---|
| Access | 15 minuti | Automatico tramite la sessione di refresh |
| Refresh | 7 giorni | Ruotata a ogni utilizzo |
| Elevated | 10 minuti | Richiede una nuova autenticazione |

Le sessioni elevate proteggono le azioni sensibili: cambio di password ed email, configurazione della 2FA, trasferimenti di proprietà e azioni amministrative distruttive.

## Livelli di permessi

![Flusso dei permessi](/img/account-permission-flow.svg)

1. **Ruolo di sistema.** Accesso all'amministrazione del sistema.
2. **Ruolo nell'organizzazione.** Owner, admin o member.
3. **Ruolo nel team.** Team admin o member. I proprietari e gli admin dell'organizzazione saltano i controlli del team.

Una richiesta a una risorsa del team deve superare ogni livello applicabile.

## Agenti IA

`rdc` classifica ogni invocazione come umana o da agente in base ai segnali dell'ambiente e alla genealogia dei processi. Gli agenti ricevono un insieme ridotto di permessi, e ogni decisione viene scritta nel registro di audit locale della CLI, un file sulla macchina in cui gira `rdc`. Verifica il registro con `rdc config audit verify`. La matrice completa è in [Sicurezza degli agenti IA e Guardrail](/it/docs/ai-agents-safety).

## Correlati

- [Gestione dell'account](/it/docs/account-management)
- [Attività, sessioni e impostazioni](/it/docs/account-security-activity)
- [Single sign-on e account collegati](/it/docs/single-sign-on)
- [Modello di sicurezza](/it/docs/security-model)
- [Canali di rilascio](/it/docs/release-channels)
