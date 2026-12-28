---
title: "Installazione on-premise"
description: "Installa il server account di Rediacc su una macchina sotto il controllo dell'operatore con un solo comando, e mantienilo aggiornato."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: it
sourceHash: "1dd0a3795414c4d9"
sourceCommit: "079f0b93db1aa6c2dc92e6057931bdde7660b1c4"
---

# Installazione on-premise

Rediacc può eseguire il server account, il portale web e la distribuzione della CLI su un'infrastruttura controllata dal cliente. `rdc server install` gestisce l'intero lavoro su una macchina raggiungibile via SSH: controlli della macchina, configurazione dell'agente Rediacc, DNS, TLS, generazione delle chiavi, licenze, avvio e account del proprietario. È richiesto un account registrato (`rdc auth login`). Il server gestisce poi le proprie licenze entro i limiti del piano.

Ogni valore ha un flag. Su un terminale, un valore mancante viene chiesto. Con `--yes`, non viene chiesto nulla e un valore mancante viene rifiutato. Ogni passaggio viene registrato, quindi una nuova esecuzione salta ciò che è già fatto.

## Installare

La macchina deve già esistere: un server in un data center o un dispositivo sulla LAN. Le VM cloud si creano prima con `rdc machine provision`.

1. Installa su una macchina già configurata, oppure registrane una nuova tramite l'indirizzo:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` e `--name` impostano la porta SSH e il nome della macchina registrata.

2. Crea i record DNS che l'installazione stampa. Elenca i record A e AAAA per il dominio del server e per il dominio del suo store di backup (`--store-domain`) e attende che entrambi si risolvano. Nessun record viene scritto in una zona. `--no-dns-wait` li stampa e prosegue, il che si adatta a un nome sulla LAN.

3. Scegli un metodo TLS con `--tls`:

   | Metodo | Richiede |
   |---|---|
   | `letsencrypt` | Porta 443 raggiungibile da internet. Let's Encrypt riceve l'indirizzo di `--cert-email`, ma non invia avvisi di scadenza. |
   | `cloudflare` | `--cf-token`, per la sfida DNS-01 |
   | `byo` | `--tls-cert` e `--tls-key` per un certificato PEM che copra entrambi i domini. `--tls-ca` indica la CA usata dal controllo di integrità. |

4. Salva il bundle di ripristino. Su un terminale l'installazione termina stampandolo una sola volta: le chiavi di firma e le credenziali dell'object store. Non viene mai registrato nei log e non fa mai parte di `--output json`. Scrivilo di nuovo in qualsiasi momento:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` scrive il file con permessi riservati al proprietario. Senza, il bundle va su stdout. `--bws-project <id>` copia inoltre le chiavi in un progetto Bitwarden Secrets Manager. Senza, le chiavi lasciano la macchina solo nel bundle di ripristino.

L'immagine del server è per impostazione predefinita `ghcr.io/rediacc/server:latest`. `--image` seleziona un altro riferimento, `--image-file` distribuisce un tar di `docker save`, e `--local-image` salva dal Docker locale l'`--image` e la distribuisce. Gli ultimi due evitano l'accesso al registry dalla macchina.

## Controllare lo stato

```bash
rdc server status accounts.example.com
```

Lo stato mostra salute, livello, certificato e immagine. `--machine` e `--repo` indicano la destinazione quando il dispositivo non ha un record di installazione per il dominio.

## Passkey e archivio di configurazione

L'[archivio di configurazione](/it/docs/config-storage) richiede le passkey, e il browser lega ogni passkey al dominio del portale. Il server ricava entrambi i valori dal proprio indirizzo pubblico, quindi un'installazione con `--domain` non ha bisogno di altre impostazioni. Due variabili nel file `secrets.env` del server permettono di sostituirli:

| Variabile | Valore |
|---|---|
| `WEBAUTHN_ORIGIN` | L'indirizzo a cui si apre il portale, per esempio `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Il dominio a cui sono legate le passkey: l'host di quell'indirizzo o un dominio superiore |

Se un valore impostato non può funzionare, il server non si avvia e il log indica quale correggere. Con un indirizzo IP o in HTTP semplice i browser non offrono passkey. Il server funziona allora senza archivio di configurazione e ne scrive il motivo nel log.

Se in seguito il dominio cambia, le passkey esistenti diventano inutilizzabili. I membri riaprono l'archivio di configurazione con il kit di ripristino e aggiungono una nuova passkey.

## Aggiornare

| Componente | Comando |
|---|---|
| CLI | `rdc update` |
| L'agente Rediacc sulla macchina | `rdc machine setup <machine>` |
| Immagine e template del server | `rdc server upgrade <domain>` |

`rdc server upgrade` clona il repository come punto di rollback, colloca la nuova immagine, riapplica il template quando quello integrato è più recente e riavvia. Accetta `--image`, `--image-file` e `--local-image` come l'installazione.

## Endpoint MCP remoto

Il server ospita anche l'[endpoint MCP remoto](/it/docs/ai-agents-mcp-remote) sotto `/mcp`, quindi un agente si collega a `/mcp/g/<grantId>` sul dominio del server stesso anziché a un indirizzo `mcp.<region>.rediacc.cloud`. Qui gira lo stesso handler del cloud, sul database del server e con gli stessi limiti di 60 chiamate al minuto e 5 chiamate in corso per grant.

Le chiamate agli strumenti vengono eseguite su un daemon controllato dall'organizzazione, avviato con `rdc serve --mode daemon` e con `REDIACC_TOKEN` impostato su un token con ambiti `proxy:exec` e `audit:write`, creato da un proprietario o amministratore (vedi [Proxy ed executor](/it/docs/proxy-and-executor)). Il server lo raggiunge tramite l'impostazione `EXECUTOR_URL` oppure tramite un URL dell'executor salvato nell'organizzazione quando un'installazione ne serve più di una. L'URL deve essere HTTPS, oppure HTTP solo verso un indirizzo di loopback, e un certificato CA salvato fissa il certificato del daemon. Un'organizzazione senza un daemon utilizzabile riceve `EXECUTOR_NOT_MAPPED` o `EXECUTOR_ENDPOINT_REFUSED`, mai il daemon di un'altra organizzazione. La licenza di cui un comando ha bisogno viene emessa a nome della persona che lo ha richiamato.

Differenze rispetto al cloud:

- Nel percorso non c'è Cloudflare. I segreti che il cloud conserva come segreti dei Worker qui sono variabili d'ambiente o configurazione sull'host del server, quindi l'accesso a quell'host sostituisce il confine dei segreti dei Worker.
- Le due chiavi di firma delle richieste sono casuali a ogni processo. Un accesso o una conferma in corso durante un riavvio vengono richiesti di nuovo.
- I client OAuth che si registrano tramite un documento di metadati richiedono che il server lo scarichi, quindi un host senza accesso a internet non può registrarli. Il bearer token dell'agente continua a funzionare.

## Correlati

- [Licenze on-premise](/it/docs/on-premise-licensing): certificati di delega e rinnovo
- [On-premise offline e CLI](/it/docs/on-premise-offline): installazioni air-gapped e la CLI dal server
- [Catena di licenze e delega](/it/docs/license-chain)
- [Canali di rilascio](/it/docs/release-channels)
