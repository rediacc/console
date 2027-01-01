---
title: "Certificati TLS"
description: "Certificati Let's Encrypt automatici, copertura wildcard, esportazione dei certificati in un repository e sincronizzazione della cache lato client."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: it
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# Certificati TLS

I certificati vengono emessi automaticamente tramite Let's Encrypt. Con un token Cloudflare sono certificati wildcard, emessi con la sfida DNS-01. Senza token, ogni indirizzo ottiene un certificato proprio. Le credenziali si impostano una volta per configurazione e sono condivise da tutte le macchine. Il rinnovo avviene sulla macchina circa 30 giorni prima della scadenza, senza bisogno di alcuna azione.

## Configurare l'emissione

1. Crea un token API Cloudflare con `Zone:Zone:Read` e `Zone:DNS:Edit` sui domini da proteggere.
2. Memorizzalo e invia la configurazione:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Senza il token, HTTPS funziona per ogni indirizzo che punta alla macchina, purché Let's Encrypt possa raggiungere lì la porta 443. I certificati wildcard non possono essere emessi, quindi ogni nuovo indirizzo richiede un certificato proprio, e un fork ne richiede uno per ogni servizio web. Let's Encrypt ne consente [50 per dominio a settimana](/it/docs/limits-networking#https-routes-and-certificates).

## Cosa ottiene ogni route

Con il token:

- **Le route automatiche** usano un wildcard per repository, `*.marketing.server-1.example.com`, richiesto al primo `rdc repo up`.
- **Un fork** riusa il wildcard del genitore e non scatena mai una nuova richiesta.
- **Le route con dominio personalizzato** (`rediacc.domain`) usano il wildcard del dominio base, `*.example.com`. Il loro secondo indirizzo, sotto la macchina, usa `*.server-1.example.com`.
- **Le route con `tls.certresolver=letsencrypt`** ottengono nomi wildcard aggiunti a partire dal nome host della route. Un nome host fuori dal dominio base ottiene un certificato solo per quel nome.

## Usare un certificato all'interno di un container

Un servizio che legge da sé i file dei certificati, come un server di posta, lo richiede con l'etichetta `rediacc.cert_export=true` sul proprio container instradato. La macchina scrive allora i certificati degli host indicati nelle regole Traefik di quel repository nel mount del repository:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Vengono esportati solo gli host del repository stesso, quindi nessun repository può ricevere il certificato di un altro. Ogni file si aggiorna ogni pochi minuti e a ogni modifica delle route. Monta la directory in sola lettura dal file compose. Un file compose in una sottodirectory come `mail/` la raggiunge passando dalla directory superiore:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Se `data/tls/<domain>/` resta vuota, controlla tre cose:

1. Il container instradato porta `rediacc.cert_export=true`.
2. Il dominio compare in una delle sue regole Traefik `Host` o `HostSNI` e ha un certificato emesso.
3. L'esportazione è installata. `rdc machine infra push <machine>` la installa insieme al proxy; in caso di dubbio eseguilo di nuovo.

## Cache dei certificati lato client

La CLI conserva nella configurazione una copia compressa dei certificati emessi, indicizzata per dominio base. Permette a più macchine di condividere i certificati e funge da inventario offline.

| Azione | Comando |
|---|---|
| Scaricare da una macchina | `rdc machine infra tls pull <machine>` |
| Inviare a una macchina | `rdc machine infra tls push <machine>` |
| Scaricare durante il controllo dello stato | `rdc machine status <machine> --sync-certs` |
| Mostrare la cache | `rdc machine infra tls status` |
| Rimuovere le voci obsolete | `rdc config prune --certs-only` |

`rdc repo up` scarica automaticamente quando la copia in cache per il dominio base ha più di 6 ore. `rdc machine infra push` invia la cache alla macchina, e vince il certificato con la scadenza più lontana. Ogni download elimina le voci obsolete delle route automatiche e i certificati scaduti da più di 7 giorni.

## Correlati

- [Networking](/it/docs/networking)
- [Etichette di routing](/it/docs/networking-labels)
- [DNS e porte](/it/docs/networking-dns-ports)
- [Configurazione della macchina](/it/docs/setup#infrastructure-configuration)
