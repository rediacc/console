---
title: "Configurazione del traffico pubblico"
description: "Imposta il dominio base, gli indirizzi pubblici e il contatto TLS di una macchina, poi invia la configurazione del proxy."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: it
sourceHash: "3458c86c13ab5afb"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Configurazione del traffico pubblico

Una macchina che serve repository su internet ha bisogno di un dominio base, dei propri indirizzi pubblici e di un contatto TLS. Queste impostazioni di infrastruttura sono memorizzate nella configurazione, e un solo push distribuisce il reverse proxy che instrada il traffico verso i servizi dei repository.

## Configurare una macchina

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Opzione | Ambito | Descrizione |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Macchina | Indirizzo IPv4 pubblico |
| `--public-ipv6 <ip>` | Macchina | Indirizzo IPv6 pubblico |
| `--base-domain <domain>` | Macchina | Dominio base per le applicazioni |
| `--cert-email <email>` | Configurazione | Indirizzo che Let's Encrypt riceve per i certificati. Non invia avvisi di scadenza |
| `--cf-dns-token <token>` | Configurazione | Token API DNS di Cloudflare per la sfida dei certificati |
| `--tcp-ports <ports>` | Macchina | Porte TCP aggiuntive da inoltrare, separate da virgole (`25,143,993`) |
| `--udp-ports <ports>` | Macchina | Porte UDP aggiuntive da inoltrare (`53`) |

Le opzioni con ambito macchina si applicano a una sola macchina. Quelle con ambito configurazione (`--cert-email`, `--cf-dns-token`) si impostano una volta e sono condivise da ogni macchina della configurazione. Gli entrypoint del proxy esistono solo per le famiglie di indirizzi configurate.

Controlla il risultato:

```bash
rdc machine infra show server-1
```

## Inviare la configurazione

```bash
rdc machine infra push server-1
```

Il push distribuisce l'agente Rediacc corrispondente, configura il reverse proxy e i suoi servizi, e crea in Cloudflare i record DNS della macchina (`server-1.example.com` e `*.server-1.example.com`) quando è impostato un token DNS. Un record mancante viene creato, un indirizzo cambiato viene aggiornato e uno corretto viene lasciato stare. Senza un token, il DNS viene saltato con un avviso.

Ogni record wildcard per repository viene creato da `rdc repo up`.

## Controllare il risultato

1. Esegui `rdc machine infra show server-1` per confermare le impostazioni memorizzate.
2. Distribuisci un repository il cui servizio porta un'etichetta `rediacc.service_port`.
3. Apri l'URL che `rdc repo up` stampa alla fine del deploy.

Le nuove route diventano attive alcuni secondi dopo un deploy.

## Condividere i certificati tra macchine

Ogni certificato è in cache nella configurazione. `rdc machine infra tls push <machine>` copia la cache su una macchina, `tls pull` scarica da essa e `tls status` elenca l'inventario in cache. Per il flusso dei certificati vedi [Networking](/it/docs/networking).

## Correlati

- [Networking](/it/docs/networking) per etichette, routing e record DNS
- [Configurazione della macchina](/it/docs/setup) per la configurazione di base
- [Provisioning cloud](/it/docs/setup-cloud-provisioning), che può configurare l'infrastruttura automaticamente
