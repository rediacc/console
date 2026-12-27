---
title: Server MCP remoto
description: "Collega claude.ai senza installare nulla sul computer: il server MCP remoto, l'accesso, cosa consente un grant, durata dei token, regioni e limiti."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: it
sourceHash: "027cab492d5d1641"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Per collegare claude.ai o un'app di IA simile, crea un grant nel portale, fornisci all'app il suo URL e accedi. Non c'è nulla da installare sul computer. Il server MCP remoto permette a un agente di raggiungere una configurazione senza che `rdc` sia installato sulla macchina dell'agente. Ogni agente si collega all'URL di un grant, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Il grant indica una configurazione, una scadenza e un ambito: un flag di sola lettura, una allowlist di strumenti e pattern di nomi di macchine e repository. Le chiamate agli strumenti vengono eseguite sull'executor dell'organizzazione. L'executor ospitato da Rediacc apre nella sua memoria di lavoro le macchine e i repository del grant con i loro segreti, nonché la chiave SSH e le impostazioni della configurazione. Può tenerli aperti tra una chiamata e l'altra fino al termine del grant ([dettagli](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Collegare un agente

1. Crea un grant per la configurazione nel portale dell'account e copia il relativo URL.
2. Aggiungi l'URL al client MCP.
3. Accedi quando il client lo chiede (OAuth), oppure invia il bearer token dell'agente del grant.

Entrambe le forme di credenziale identificano il grant. L'ID del grant nell'URL serve solo a nominarlo.

| Forma | Uso | Inviata come |
|---|---|---|
| Token di accesso OAuth | Client interattivi come claude.ai | `Authorization: Bearer <token>` |
| Bearer dell'agente `rmcp_<grantId>.<secret>` | Agenti headless | `Authorization: Bearer` o `x-api-key` |

Una credenziale nella query string viene rifiutata con 400. Un token OAuth mancante, scaduto o emesso per un altro grant riceve 401 con un header `WWW-Authenticate` che punta al documento della risorsa protetta del grant, così il client si aggiorna o accede di nuovo. Un grant sconosciuto, un segreto errato e un bearer di un altro grant ricevono tutti un unico 401 senza dettagli.

## OAuth

Il server è un authorization server OAuth 2.1 con PKCE (solo S256). I client si registrano tramite un Client ID Metadata Document o la registrazione dinamica del client. La discovery parte da `/.well-known/oauth-authorization-server` e, per ogni grant, da `/.well-known/oauth-protected-resource/g/<grantId>`.

Il client invia `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. L'autorizzazione si completa solo per il grant indicato dalla risorsa, e un token funziona solo all'URL di quel grant.

| Token | Durata |
|---|---|
| Token di accesso | Il minore tra 1 ora e il tempo rimasto al grant |
| Token di refresh | Il minore tra 30 giorni e il tempo rimasto al grant |

Un token non sopravvive mai al proprio grant. I token di refresh ruotano, e presentarne uno due volte revoca la sessione OAuth del grant.

## Ambito

Un grant serve la sola configurazione che indica. Una chiamata a uno strumento che indica un'altra configurazione viene rifiutata con `REDIACC_GRANT_SCOPE` prima che venga eseguito qualsiasi cosa. Un utente con più configurazioni autorizza un grant per ciascuna. Uno strumento fuori dalla allowlist, o uno strumento di scrittura sotto un grant di sola lettura, non compare nell'elenco degli strumenti e viene rifiutato se chiamato.

Un agente che può lavorare sugli originali ha comunque bisogno di un sì per ogni modifica. Mostra alla persona che ha creato l'autorizzazione un link e un codice, e lei approva il comando esatto con la propria chiave di accesso. Le modifiche alle copie non ne hanno bisogno.

Eliminare un originale richiede di più. Creando l'autorizzazione, una persona può spuntare che l'agente può chiederglielo. Ogni volta vede allora una pagina dedicata, conferma con la propria chiave di accesso e scrive il nome dell'app. Quando viene eliminata, l'app si ferma subito e la macchina ne conserva il disco per almeno sette giorni. Fino ad allora `rdc repo undelete` la recupera e `rdc repo up` la avvia; la pagina della sua macchina nel portale la elenca in "Eliminate". Dopo è possibile solo da un backup, se esiste. Un'autorizzazione senza quella spunta non elimina mai un originale, e un'organizzazione può vietarlo a tutti i membri. Su un server self-hosted quella spunta non c'è e nessun agente collegato elimina un originale.

## Regioni

L'ID di un grant inizia con la sua regione, per esempio `eu_`. Una richiesta per il grant al server di un'altra regione riceve 421 con l'URL corretto:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Grant scaduti e limiti

Un grant scaduto, revocato o privato della sua chiave da una rotazione della chiave di configurazione risponde ancora a `initialize` e all'elenco degli strumenti. Ogni chiamata a uno strumento restituisce allora `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` o `REDIACC_KEY_ROTATED` con un `reauthUrl` che l'utente apre per autorizzare di nuovo.

Ogni grant consente 60 chiamate al minuto e 5 chiamate in corso contemporaneamente. Una chiamata oltre uno dei due limiti restituisce `REDIACC_RATE_LIMITED` con `retryAfterSeconds`.

## Correlati

- [Configurazione del server MCP](/it/docs/ai-agents-mcp)
- [Riferimento degli strumenti](/it/docs/ai-agents-mcp-tools)
- [Sicurezza degli agenti IA](/it/docs/ai-agents-safety)
