---
title: Sicurezza dell'account e API
description: Autenticazione, token API, gestione delle sessioni e modello di permessi. È fondamentale capire come funziona la sicurezza dell'account per proteggere i tuoi dati.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: it
sourceHash: "50cebe3f30df6018"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

### Autenticazione

Rediacc supporta più metodi di autenticazione:

![Auth Flow](/img/account-auth-flow.svg)

- **Password**: Accesso tradizionale con email e password
- **Magic Link**: Accesso senza password tramite link email (scadenza di 15 minuti)
- **Autenticazione a due fattori (2FA)**: Basata su TOTP con codici di backup

Quando la 2FA è abilitata, l'accesso richiede sia la password (o il magic link) sia un codice TOTP a 6 cifre.

### Token API

I token API autenticano le operazioni machine-to-machine (attivazione licenza CLI, controlli di stato).

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

**Scope:**
- `license:read` -- Interrogare lo stato dell'abbonamento e delle licenze
- `license:activate` -- Attivare le macchine e rilasciare licenze repository
- `subscription:read` -- Leggere i dettagli dell'abbonamento

**Funzionalità di sicurezza:**
- Binding IP: un token vale solo per l'indirizzo IP della sua prima richiesta; un nuovo indirizzo richiede una verifica TOTP o un nuovo accesso (vedi sotto)
- Scope per team: i token possono essere limitati a un team specifico
- Revoca automatica: i token vengono revocati quando il creatore viene rimosso dall'organizzazione

Creazione di un token:
```bash
# Tramite il portale: API Tokens > Create
# Il valore del token viene mostrato una sola volta -- salvalo in modo sicuro
```

#### Quando cambia l'indirizzo IP

Un token legato a un indirizzo IP viene rifiutato da qualsiasi altro indirizzo, per esempio quando il provider assegna un indirizzo nuovo. La CLI gestisce lo spostamento:

- **Terminale interattivo, 2FA attiva**: la CLI chiede il codice a 6 cifre dell'app di autenticazione, sposta il token sul nuovo indirizzo ed esegue di nuovo il comando. I codici di backup non valgono per uno spostamento.
- **Script e CI (senza terminale)**: il comando fallisce e indica entrambe le soluzioni: eseguire una volta un qualsiasi comando `rdc` in un terminale interattivo (per esempio `rdc auth status`) e inserire il codice, oppure eseguire `rdc auth login`.
- **2FA disattivata**: il token non si può spostare. `rdc auth login` ne rilascia uno nuovo e, con la 2FA attiva, al prossimo spostamento basta un codice.
- **Codici errati**: 5 codici errati in 15 minuti bloccano lo spostamento, prima per 5 minuti e poi per il doppio ogni volta, fino a 1 ora. Dopo 4 blocchi lo spostamento viene disattivato per quel token fino al successivo `rdc auth login`.
- **I token degli executor** con binding IP `unbound` o `cloudflare` non sono interessati.

Ogni spostamento compare nel registro attività del portale, con l'indirizzo vecchio e quello nuovo.

### Flusso Device Code

La CLI può autenticarsi su macchine headless tramite il flusso device code:

![Device Code Flow](/img/account-device-code-flow.svg)

```bash
rdc auth login
# Visualizza: Enter code XXXX-XXXX-XX at https://www.rediacc.com/account/authorize
# Dopo l'approvazione, la CLI riceve le credenziali automaticamente
```

Il collegamento di una configurazione a [Config Storage](/en/docs/config-storage) usa una richiesta separata, che passa anch'essa dal server dell'account. È legata all'account con cui la CLI ha effettuato l'accesso, il link conserva i suoi segreti dopo il `#` così che restino fuori dai log del server, e l'utente digita sulla pagina di approvazione un codice di abbinamento mostrato nel terminale. La richiesta scade dopo 10 minuti.

### Archiviazione della configurazione

Per la configurazione cifrata e sincronizzata con il server, consulta [Config Storage](/en/docs/config-storage) per la guida completa. L'archiviazione della configurazione utilizza:
- Una chiave dell'organizzazione che il server non detiene mai, quindi non decifra mai una configurazione
- Chiavi di sblocco (passkey con PRF e un codice di recupero) che aprono la configurazione, e chiavi di approvazione (qualsiasi passkey) che approvano i comandi pericolosi
- Token rotanti con rotazione per ogni richiesta

La pagina [Modello di sicurezza](/it/docs/security-model) spiega chi può vedere cosa, come sono delimitate le chiavi, come vengono approvati i comandi e cosa è recuperabile.

### Sicurezza della sessione

| Tipo di token | Durata | Archiviazione | Aggiornamento |
|---------------|--------|---------------|---------------|
| Access Token (JWT) | 15 minuti | Cookie HttpOnly | Automatico tramite refresh token |
| Refresh Token | 7 giorni | Cookie HttpOnly | Ruotato a ogni utilizzo |
| Sessione elevata | 10 minuti | Lato server | Attivata dalla ri-autenticazione |

Le sessioni elevate sono richieste per le operazioni sensibili: modifiche della password, modifiche dell'email, configurazione della 2FA, trasferimenti di proprietà e azioni amministrative distruttive.

### Modello di permessi

Rediacc utilizza tre livelli di permessi indipendenti:

![Permission Flow](/img/account-permission-flow.svg)

**Livello 1: Ruolo di sistema** -- Determina l'accesso agli endpoint di amministrazione di sistema.

**Livello 2: Ruolo organizzazione** -- Controlla ciò che un utente può fare all'interno della propria organizzazione (owner, admin, member).

**Livello 3: Ruolo team** -- Limita l'accesso alle risorse specifiche del team (team_admin, member). I proprietari e gli amministratori dell'organizzazione bypassano i controlli del ruolo team.

Ogni richiesta API passa attraverso tutti i livelli applicabili in sequenza. Una richiesta a un endpoint con scope team deve soddisfare l'autenticazione della sessione, l'appartenenza all'org e l'accesso al team.

### Canali di aggiornamento

La CLI supporta due canali di rilascio:
- **edge** (predefinito): Distribuzione continua in produzione, aggiornato a ogni merge nel main
- **stable**: Promosso da edge dopo un periodo di maturazione di 7 giorni; sceglilo per un ciclo di aggiornamento conservativo

```bash
rdc update --channel stable    # Passa a stable
rdc update --channel edge      # Torna a edge
rdc update --status            # Mostra il canale corrente
```

### Postura di sicurezza della CLI per gli agenti AI

Gli agenti di programmazione che invocano `rdc` sono una superficie di minaccia reale, quindi li trattiamo come un principal separato. Ogni invocazione di `rdc` viene classificata all'avvio come **human** o **agent** in base ai segnali dell'ambiente (CLAUDECODE, GEMINI_CLI, COPILOT_CLI, CURSOR_TRACE_ID, REDIACC_AGENT) più un'analisi della catena di antenati Linux `/proc`. Il rilevamento è best-effort. Un wrapper determinato può falsificare le variabili d'ambiente, ecco perché la catena di antenati è importante. Gli agenti ricevono un insieme ridotto di permessi: le mutazioni sensibili alla configurazione richiedono il knowledge-gate (`--current <old>`), `rdc config edit` (interattivo, `--apply`, `--reveal`) viene rifiutato senza alcun override, e `--reveal` su qualsiasi comando di visualizzazione è bloccato. Un agente agisce solo dove l'adesione esplicita di un umano e il limite della policy lo consentono entrambi ([Sicurezza degli agenti AI](/it/docs/ai-agents-safety)). Ogni decisione (consenti, rifiuta, o concedi `--reveal`) scrive una riga JSONL con hash in catena in `~/.config/rediacc/audit.log.jsonl`. Esegui `rdc config audit verify` per controllare l'integrità della catena.

Consulta [Sicurezza e guardrail per agenti AI](/en/docs/ai-agents-safety) per la matrice completa di ciò che gli agenti possono e non possono fare, esempi pratici del knowledge-gate e la meccanica degli scope-override.

### Attività e sessioni

La pagina Attività, su **/account/activity**, risponde alla domanda su chi ha fatto cosa sull'account e da dove. Elenca le sessioni attive con indirizzo IP e dispositivo, ciascuna con un controllo **Revoca**, e **Revoca le altre sessioni** per tutte tranne quella corrente. Sotto le sessioni c'è la cronologia degli eventi, con il filtro per tipo, l'origine e l'attore di ogni evento e **Visualizza dettagli** per il record completo.

La cronologia è personale oppure dell'organizzazione. La vista personale mostra solo gli eventi del membro. La vista organizzazione mostra gli eventi di tutti i membri a proprietari e amministratori, e un selettore di ambito la restringe al team corrente o a tutti i team.

### Impostazioni dell'account

La scheda Account della finestra delle impostazioni, su **/account/settings**, contiene i dati di accesso del membro. Un riepilogo di sicurezza mostra il numero di sessioni attive e l'ultimo evento di sicurezza, con un link ad Attività. La pagina comprende poi:

- **Profilo.** Il nome dell'azienda e l'e-mail dell'account, con le modifiche all'e-mail verificate tramite messaggio.
- **Nome visualizzato.** Una modifica viene inviata con un motivo e ha effetto dopo l'approvazione di un amministratore. Una richiesta in sospeso o rifiutata viene mostrata con la sua nota.
- **Password.** Cambia la password attuale, oppure impostane una su un account che accede solo con magic link.
- **Autenticazione a due fattori.** Attiva un'app di autenticazione, oppure disattivala confermando un codice di verifica.
- **Report di feedback.** Indica se i report di errore inviati dalla CLI sono condivisi con gli amministratori dell'organizzazione e se la console propone di inviare una segnalazione di bug quando un problema di Rediacc causa un errore.
