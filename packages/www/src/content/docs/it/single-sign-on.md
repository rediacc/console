---
title: "Single sign-on e account collegati"
description: "Accedere con Google, GitHub, Microsoft o GitLab, collegare questi account a un unico account Rediacc e come le sessioni restano legate a un'organizzazione."
category: Guides
tags:
  - account
  - security
  - sso
subcategory: account
order: 13.2
language: it
sourceHash: "42f1c346a7caa7a2"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# Single sign-on e account collegati

L'accesso social permette di entrare nel portale con un account Google, GitHub, Microsoft o GitLab già esistente. È disponibile su ogni piano. Un provider compare nella pagina di accesso solo se il server lo ha configurato.

## Accesso social

1. Scegliere **Continua con** un provider nella pagina di accesso.
2. Il provider chiede il consenso e torna a Rediacc.
3. Una breve pagina di conferma su **/account/sso/continue** completa l'accesso.

Ogni provider deve garantire l'indirizzo email, e un account che non può farlo viene rifiutato:

- **Google.** L'email deve essere verificata.
- **GitHub.** L'account richiede un'email principale verificata e un'anzianità di almeno 7 giorni.
- **Microsoft.** Sono accettati account personali e di lavoro. Un account è identificato da tenant e id oggetto, quindi la stessa persona in due tenant conta come due account.
- **GitLab.** L'email deve essere confermata su gitlab.com.

Un account è identificato dall'id stabile del provider e mai dalla sua email, quindi cambiare l'email presso il provider non cambia l'account Rediacc che si apre.

## Collegamento a un account esistente

Quando l'email del provider corrisponde a un account Rediacc esistente, nulla viene collegato automaticamente. Il collegamento si completa solo dopo uno di questi passaggi:

- Il browser ha già una sessione di quell'account.
- Si inserisce un codice di 6 cifre inviato all'indirizzo email dell'account.

Un'email senza account ne crea uno dove la registrazione è aperta, con l'email segnata come verificata. In un'istanza in modalità azienda la registrazione è chiusa e l'accesso social resta disattivato finché il proprietario non lo abilita.

**Impostazioni** elenca gli account collegati. Scollegare un account termina tutte le sessioni avviate tramite quel provider. L'unico accesso rimasto non può essere scollegato, quindi prima si aggiunge una password o un altro provider.

## Il blocco delle credenziali

Una sessione avviata con un account social non è una sessione con credenziali. Cambiare la password, registrare una passkey, configurare o disattivare l'autenticazione a due fattori, cambiare l'email, toccare i dati di recupero e scollegare un account rispondono 403 `LOCAL_FACTOR_REQUIRED` finché la sessione non dimostra un fattore locale. Un codice dell'autenticatore appena generato o una verifica della passkey sulla stessa sessione toglie il blocco per 10 minuti. Un magic link o una password non contano, e la prova di un'altra sessione non ammette nulla.

Le sessioni social terminano anche 12 ore dopo l'accesso, qualunque sia l'attività.

## Sessioni legate a un'organizzazione

Ogni sessione appartiene a un'organizzazione, scelta all'accesso. Con più organizzazioni e nessuna indicata, la sessione si lega all'ultima usata.

- Una richiesta che indica un'altra organizzazione riceve 403 `ORG_SESSION_MISMATCH`, e il portale blocca qualsiasi archivio di configurazione sbloccato.
- **Cambia organizzazione** nel portale apre una nuova sessione legata alla destinazione e termina la vecchia. Una sessione social non può cambiare, e un'organizzazione che richiede un proprio accesso risponde 403 `SSO_REQUIRED` con il suo URL di accesso.
- Una sessione revocata dal server riceve 401 `SESSION_REBIND`. Le sessioni create prima di questo legame accedono di nuovo una volta.

La CLI trasforma queste risposte in messaggi chiari. Dopo uno di essi, `rdc auth login` esegue di nuovo l'accesso, oppure si usa l'URL di accesso del messaggio, e il comando va ripetuto.
