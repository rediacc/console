---
title: Accesso dell'executor e pass delle macchine
description: Come le persone e il servizio di comando raggiungono le macchine, e come limitare gli indirizzi da cui le chiavi SSH possono connettersi
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: it
sourceHash: "2db6e84fc71217bb"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Accesso dell'executor e pass delle macchine

Persone e servizio di comando raggiungono le macchine con pass di breve durata, e un'organizzazione può limitare gli indirizzi di rete da cui ogni chiave SSH può connettersi. Per il modello di esecuzione, vedi [Proxy ed executor](/it/docs/proxy-and-executor).

## Pass delle macchine

Un pass di macchina è un certificato SSH valido circa 8 ore, firmato da un'autorità che gli admin dell'organizzazione detengono. Le macchine si fidano dell'autorità, non delle singole chiavi. Un membro rimosso perde l'accesso alle macchine alla scadenza del pass, oppure subito tramite l'interruzione di emergenza.

## Registrare l'identità di un host

Il servizio di comando si connette solo alle macchine con una chiave host registrata. Una chiave host cambiata viene rifiutata finché un admin non conferma la nuova.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` mostra la scansione senza registrarla. La console web offre lo stesso passaggio e mostra l'impronta per la conferma.

## Limitare gli indirizzi di origine

La sezione `access` della configurazione contiene gli intervalli IPv4 e IPv6 consentiti per le chiavi SSH, impostati a livello di configurazione, di singola chiave o di singola macchina. Una macchina accetta allora una chiave solo dagli indirizzi da cui si connette il suo executor.

1. Registra una chiave con gli intervalli dell'executor ospitato:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Entrambi gli intervalli sono intervalli di egress osservati dell'executor ospitato, non un elenco pubblicato, quindi possono cambiare.

2. Assegna la chiave a una macchina:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` e `--clear-ranges` regolano gli intervalli per quella macchina.

3. Mostra l'anteprima, poi scrivi le righe di accesso sulla macchina:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Leggi le righe in vigore con `rdc machine access show <machine>`.

`machine setup` riapplica le righe di accesso, quindi una macchina ricostruita riacquista le proprie restrizioni.

## Push rifiutati

| Errore | Significato | Azione |
|---|---|---|
| `ACCESS_LOCKOUT` | Il push bloccherebbe la sessione SSH corrente, perché il suo indirizzo è fuori dagli intervalli della chiave in uso. Non viene scritto nulla. | Aggiungi l'indirizzo corrente agli intervalli, oppure esegui il push da un indirizzo consentito |
| `ACCESS_FILE_CHANGED` | Nel frattempo il file è cambiato sulla macchina. Non è stato applicato nulla. | Riprova il push |

## Correlati

- [Proxy ed executor](/it/docs/proxy-and-executor)
- [Modello di sicurezza](/it/docs/security-model)
- [Console web](/it/docs/web-console)
