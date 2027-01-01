---
title: "Single sign-on e account collegati"
description: "Accedere con Google, GitHub, Microsoft o GitLab, tramite il provider OpenID Connect di un'organizzazione, oppure tramite SAML o LDAP su un server self-hosted. Tratta anche gli account collegati e come le sessioni restano legate a un'organizzazione."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: it
sourceHash: "df304669e9657c77"
sourceCommit: "fbef09a5c8b0dcd1f09f2dc2e49428a756dbec29"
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

Un'email senza account ne crea uno dove la registrazione è aperta, con l'email segnata come verificata. Da un [paese chiuso](/it/docs/installation#closed-countries) non viene creato alcun account. In un paese dove l'account è solo per uso professionale, l'accesso social non crea alcun account: la prima registrazione richiede un indirizzo email e la conferma dell'uso professionale. In un'istanza in modalità azienda la registrazione è chiusa e l'accesso social resta disattivato finché il proprietario non lo abilita.

**Impostazioni** elenca gli account collegati. Scollegare un account termina tutte le sessioni avviate tramite quel provider. L'unico accesso rimasto non può essere scollegato, quindi prima si aggiunge una password o un altro provider.

## Il blocco delle credenziali

Una sessione avviata con un account social non è una sessione con credenziali. Una richiesta di cambiare la password, registrare una passkey, configurare o disattivare l'autenticazione a due fattori, cambiare l'email, toccare i dati di recupero o scollegare un account viene rifiutata con 403 `LOCAL_FACTOR_REQUIRED` finché la sessione non dimostra un fattore locale. Un codice dell'autenticatore appena generato o una verifica della passkey sulla stessa sessione toglie il blocco per 10 minuti. Un magic link o una password non contano, e la prova di un'altra sessione non ammette nulla.

Le sessioni social terminano anche 12 ore dopo l'accesso, qualunque sia l'attività.

## Sessioni legate a un'organizzazione

Ogni sessione appartiene a un'organizzazione, scelta all'accesso. Con più organizzazioni e nessuna indicata, la sessione si lega all'ultima usata.

- Una richiesta che indica un'altra organizzazione riceve 403 `ORG_SESSION_MISMATCH`, e il portale blocca qualsiasi archivio di configurazione sbloccato.
- La scelta di un'altra organizzazione nel menu dello spazio di lavoro del portale apre una nuova sessione legata alla destinazione e termina la vecchia. Una sessione iniziata con un account social cambia allo stesso modo. Una sessione dal single sign-on di un'organizzazione non può cambiare, e un'organizzazione che richiede un proprio accesso risponde 403 `SSO_REQUIRED` con il suo URL di accesso.
- Una sessione revocata dal server riceve 401 `SESSION_REBIND`. Le sessioni create prima di questo legame accedono di nuovo una volta.

La CLI trasforma queste risposte in messaggi chiari. Dopo uno di essi, `rdc auth login` esegue di nuovo l'accesso, oppure si usa l'URL di accesso del messaggio, e il comando va ripetuto.

## Accesso unico (SSO) di un'organizzazione

Sul cloud Rediacc, un'organizzazione può far accedere le proprie persone tramite il proprio provider OpenID Connect. L'accesso unico (SSO) è incluso nei piani da Professional in su.

1. Un proprietario o un amministratore apre **Accesso unico (SSO)** nel portale e inserisce l'emittente, l'ID client e il segreto client del provider.
2. Il nome dell'URL di accesso, nella stessa pagina, definisce l'indirizzo a cui si accede, `/account/login/<name>`.

La pagina verifica anche i domini dell'organizzazione tramite un record TXT. SCIM, nei piani da Business in su, permette al provider di identità di aggiungere e rimuovere membri. I suoi token si creano tramite l'API, perché il portale non ha ancora una pagina per questo.

## SAML e LDAP su un server self-hosted

Un [server self-hosted](/it/docs/on-premise) può far accedere le persone tramite il provider SAML o la directory LDAP dell'azienda. Il cloud Rediacc non offre nessuno dei due, e un server self-hosted non offre l'accesso social. L'accesso unico (SSO) è incluso nei piani da Professional in su.

Il server legge le impostazioni di entrambi dalle proprie variabili d'ambiente. Se è impostata solo una parte delle variabili richieste, il server non si avvia e il log indica che cosa manca. Il file compose di `rdc server install` non passa queste variabili, quindi ognuna di quelle in uso va aggiunta all'elenco `environment` del suo servizio `web`.

**SAML** richiede `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` e `PUBLIC_SITE_URL`. La pagina di accesso mostra allora un pulsante che porta al provider. Il provider si configura con questi valori:

| Impostazione presso il provider | Valore |
|---|---|
| ID entità (audience) | `https://<server>/account/api/v1/auth/saml` |
| Indirizzo per la risposta (URL ACS) | `https://<server>/account/api/v1/auth/saml/acs` |
| Firma | È firmata l'asserzione, non solo la risposta |
| Name ID | Persistente. Un indirizzo email o un ID transitorio viene rifiutato. |
| Attributo | L'indirizzo email, come `email` o `mail` |

**LDAP** richiede `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` e `LDAP_BASE_DN`. La connessione è sempre cifrata: `ldaps://`, oppure `ldap://` con `LDAP_START_TLS=true`. `LDAP_CA_CERT` indica un'autorità di certificazione privata e `LDAP_USER_FILTER` sostituisce il filtro di ricerca. Deve contenere `{username}`, altrimenti il server non si avvia. L'accesso è una richiesta, `POST /account/api/v1/auth/ldap/login` con `username` e `password`. La pagina di accesso non ha un modulo per questo.

Le regole sono le stesse per entrambi:

- Accedono solo i membri dell'organizzazione del server, quindi una persona nuova va prima invitata.
- Il primo accesso abbina a un membro l'indirizzo email fornito dal provider o dalla directory. Le persone non devono poter cambiare quell'indirizzo lì da sole.
- Gli accessi successivi si basano sull'ID permanente, quindi un nuovo nome o indirizzo email non cambia nulla.
- La sessione termina 12 ore dopo l'accesso e si applica [il blocco delle credenziali](/it/docs/single-sign-on#the-credential-lock).

## Le identità appartengono a un solo server

Un server self-hosted si assegna un id al primo accesso SAML o LDAP, e ogni identità collegata lì lo porta con sé. Un'identità del cloud Rediacc non fa mai accedere nessuno a un server self-hosted, e viceversa, anche quando entrambi usano lo stesso provider di identità. Chi usa entrambi ha due account separati.
