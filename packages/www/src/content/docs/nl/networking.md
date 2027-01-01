---
title: "Netwerken"
description: "Hoe diensten in geïsoleerde repository's bereikbaar worden: netwerkisolatie in de kernel, de reverse proxy, automatische routes en een uitgewerkte deployment."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: nl
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Netwerken

Elke repository draait in een eigen geïsoleerde Docker-daemon met een eigen privéadresbereik. Een reverse proxy op de machine ontdekt draaiende containers aan hun labels en routeert internetverkeer ernaartoe, inclusief TLS en doorsturen van TCP/UDP. Deze pagina behandelt het model en een volledige deployment. De details staan op de onderliggende pagina's.

Hoe diensten hun adressen krijgen en hoe het slotsysteem met `.rediacc.json` werkt, leest u in [Netwerk van diensten](/nl/docs/services-networking).

## Netwerkisolatie

De isolatie is automatisch en vereist Linux-kernel 6.1 of nieuwer.

- Diensten luisteren zoals gebruikelijk op `0.0.0.0` of `127.0.0.1`. Elke dienst komt toch op een eigen toegewezen adres terecht.
- Een repository kan de diensten van een andere repository niet bereiken. Forks worden op dezelfde manier behandeld: een verbinding die een fork maakt met de adressen van de bovenliggende repository, komt uit bij de eigen diensten van de fork, dus een fork raakt de bovenliggende repository nooit (zie [Limieten en quota](/nl/docs/limits)).

## Hoe routering werkt

Een reverse proxy (Traefik) op elke machine pikt binnen enkele seconden draaiende containers uit alle repository's op, leest hun labels en past het resultaat toe: HTTP/HTTPS-routering, TLS-terminatie en doorsturen van TCP/UDP.

Een container met het label `rediacc.service_port` die met `renet compose` is gestart, wordt routeerbaar zonder de proxy handmatig te configureren. Het bijwerken van de Rediacc-agent op een machine onderbreekt het verkeer niet: de proxy blijft werken met de laatst bekende configuratie en applicatiecontainers worden niet aangeraakt.

Twee soorten labels sturen de routering:

- **`rediacc.*`-labels** worden automatisch toegevoegd. Een dienst die ook `rediacc.service_port` instelt, krijgt een automatische route, `{service}.{repo}.{machine}.{baseDomain}`. Een fork krijgt `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Met een Cloudflare-token gebruikt die het wildcardcertificaat van de bovenliggende repository. Zonder token krijgt elk adres [een eigen certificaat](/nl/docs/networking-tls).
- **`traefik.*`-labels** schrijft u in het compose-bestand voor eigen domeinen, TLS en entrypoints.

Zie [Routeringslabels](/nl/docs/networking-labels) voor beide soorten.

## Een webapplicatie deployen

Hiermee deployt u een app op `app.example.com` met TLS. De database heeft geen Traefik-labels en blijft intern.

1. Configureer de machine één keer ([Machine instellen](/nl/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Laat een A-record voor `app.example.com` naar het openbare IP-adres van de machine wijzen ([DNS en poorten](/nl/docs/networking-dns-ports)).
3. Voeg labels toe aan de dienst in `docker-compose.yml`:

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

4. Start de repository vanuit een Rediaccfile waarvan `up()` de opdracht `renet compose -- up -d` uitvoert:

   ```bash
   rdc repo up my-app
   ```

Binnen enkele seconden wordt de route ontdekt en een certificaat aangevraagd, en is `https://app.example.com` online.

## Problemen oplossen

De Rediacc-agent op de machine meldt de toestand van de proxy, de routes ervan en hun gezondheid. Vanaf het werkstation:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Probleem | Oorzaak | Oplossing |
|---|---|---|
| Dienst ontbreekt in de routes | Container gestopt of labels ontbreken | Controleer de container op de daemon van de repository en de labels |
| Certificaat niet uitgegeven | DNS wijst niet naar de machine, of het Cloudflare-token is ongeldig | Controleer de DNS-resolutie en de rechten van het token |
| 502 Bad Gateway | Applicatie luistert niet op `loadbalancer.server.port` | Stem de poort af op de applicatie |
| TCP-poort onbereikbaar | Poort niet geregistreerd | Voer `rdc machine infra set <machine> --tcp-ports ...` uit en daarna `rdc machine infra push` |
| Relay (STUN/TURN) onbereikbaar | Adressen bij het starten in de cache gezet | Maak de dienst opnieuw aan na wijzigingen van DNS of IP |

## Gerelateerd

- [Routeringslabels](/nl/docs/networking-labels)
- [TLS-certificaten](/nl/docs/networking-tls)
- [DNS en poorten](/nl/docs/networking-dns-ports)
- [Diensten](/nl/docs/services)
- [Machine instellen](/nl/docs/setup)
