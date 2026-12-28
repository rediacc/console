---
title: "Networking"
description: "Come i servizi nei repository isolati diventano raggiungibili: isolamento di rete nel kernel, reverse proxy, route automatiche e una distribuzione completa di esempio."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: it
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Networking

Ogni repository gira nel proprio daemon Docker isolato con un proprio intervallo di indirizzi privati. Un reverse proxy sulla macchina scopre i container in esecuzione dalle loro etichette e instrada verso di loro il traffico da internet, inclusi TLS e inoltro TCP/UDP. Questa pagina tratta il modello e una distribuzione completa. Per i dettagli vedi le pagine figlie.

Per sapere come i servizi ottengono i propri indirizzi e il sistema di slot `.rediacc.json`, vedi [Servizi](/it/docs/services-networking).

## Isolamento di rete

L'isolamento è automatico e richiede un kernel Linux 6.1 o successivo.

- Un servizio si lega a `0.0.0.0` o `127.0.0.1` come al solito. Ciascuno finisce comunque sul proprio indirizzo assegnato.
- Un repository non può raggiungere i servizi di un altro repository. I fork sono gestiti allo stesso modo: una connessione che un fork apre verso gli indirizzi del genitore raggiunge i servizi propri del fork, quindi un fork non tocca mai il genitore (vedi [Limiti](/it/docs/limits)).

## Come funziona il routing

Un reverse proxy Traefik su ogni macchina rileva in pochi secondi i container in esecuzione di tutti i repository, ne legge le etichette e applica il risultato: routing HTTP/HTTPS, terminazione TLS e inoltro TCP/UDP.

Un container con l'etichetta `rediacc.service_port` avviato con `renet compose` diventa instradabile senza alcuna configurazione manuale del proxy. L'aggiornamento dell'agente Rediacc su una macchina non interrompe il traffico: il proxy continua a servire l'ultima configurazione nota e i container applicativi non vengono toccati.

Due livelli di etichette controllano il routing:

- **Le etichette `rediacc.*`** vengono iniettate automaticamente. Un servizio che imposta anche `rediacc.service_port` ottiene una route automatica, `{service}.{repo}.{machine}.{baseDomain}`. Un fork ottiene `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Con un token Cloudflare usa il certificato wildcard del genitore. Senza token, ogni indirizzo ottiene [un certificato proprio](/it/docs/networking-tls).
- **Le etichette `traefik.*`** si scrivono nel file compose per domini personalizzati, TLS ed entrypoint.

Vedi [Etichette di routing](/it/docs/networking-labels) per entrambi i livelli.

## Distribuire un'applicazione web

Questo distribuisce un'app su `app.example.com` con TLS. Il database non ha etichette Traefik e resta interno.

1. Configura la macchina una sola volta ([Configurazione della macchina](/it/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Punta un record A di `app.example.com` all'IP pubblico della macchina ([DNS e porte](/it/docs/networking-dns-ports)).
3. Aggiungi le etichette al servizio in `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Avvia il repository da un Rediaccfile il cui `up()` esegue `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

In pochi secondi la route viene scoperta e viene richiesto un certificato, e `https://app.example.com` è attivo.

## Risoluzione dei problemi

L'agente Rediacc sulla macchina riporta lo stato del proxy, le sue route e la loro salute. Dalla workstation:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problema | Causa | Soluzione |
|---|---|---|
| Servizio assente dalle route | Container fermo o etichette mancanti | Controlla il container sul daemon del repository e le sue etichette |
| Certificato non emesso | Il DNS non punta alla macchina, oppure il token Cloudflare non è valido | Verifica la risoluzione DNS e i permessi del token |
| 502 Bad Gateway | L'applicazione non è in ascolto su `loadbalancer.server.port` | Allinea la porta all'applicazione |
| Porta TCP non raggiungibile | Porta non registrata | Esegui `rdc machine infra set <machine> --tcp-ports ...`, poi `rdc machine infra push` |
| Relay (STUN/TURN) non raggiungibile | Indirizzi memorizzati in cache all'avvio | Ricrea il servizio dopo cambi di DNS o IP |

## Correlati

- [Etichette di routing](/it/docs/networking-labels)
- [Certificati TLS](/it/docs/networking-tls)
- [DNS e porte](/it/docs/networking-dns-ports)
- [Servizi](/it/docs/services)
- [Configurazione della macchina](/it/docs/setup)
