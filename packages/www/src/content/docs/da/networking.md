---
title: "Netværk"
description: "Hvordan tjenester i isolerede repositories kan nås: netværksisolation i kernen, reverse proxy, automatiske ruter og et gennemgået eksempel på udrulning."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: da
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Netværk

Hvert repository kører i sin egen isolerede Docker-daemon med sit eget private adresseområde. En reverse proxy på maskinen finder kørende containere ud fra deres labels og leder internettrafik til dem, herunder TLS og videresendelse af TCP/UDP. Denne side beskriver modellen og en komplet udrulning. Detaljerne står på undersiderne.

Se [Netværk for tjenester](/da/docs/services-networking) for, hvordan tjenester får deres adresser, og om systemet med pladser i `.rediacc.json`.

## Netværksisolation

Isolationen er automatisk og kræver Linux-kerne 6.1 eller nyere.

- Tjenester lytter på `0.0.0.0` eller `127.0.0.1` som sædvanligt. Hver af dem ender alligevel på sin egen tildelte adresse.
- Et repository kan ikke nå tjenesterne i et andet repository. Forks behandles på samme måde: en forbindelse, som en fork opretter til det overordnede repositorys adresser, når forkens egne tjenester, så en fork aldrig rører det overordnede repository (se [Grænser og kvoter](/da/docs/limits)).

## Sådan virker routingen

En Traefik reverse proxy på hver maskine opfanger kørende containere fra alle repositories inden for få sekunder, læser deres labels og anvender resultatet: HTTP/HTTPS-routing, TLS-terminering og videresendelse af TCP/UDP.

En container med labelen `rediacc.service_port`, der startes med `renet compose`, kan routes uden manuel konfiguration af proxyen. Opdatering af Rediacc-agenten på en maskine afbryder ikke trafikken: proxyen bruger fortsat sin senest kendte konfiguration, og applikationernes containere røres ikke.

To niveauer af labels styrer routingen:

- **`rediacc.*`-labels** indsættes automatisk. En tjeneste, der også angiver `rediacc.service_port`, får en automatisk rute, `{service}.{repo}.{machine}.{baseDomain}`. En fork får `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Med et Cloudflare-token bruger den det overordnede repositorys wildcard-certifikat. Uden et token får hver adresse [sit eget certifikat](/da/docs/networking-tls).
- **`traefik.*`-labels** skrives i compose-filen til egne domæner, TLS og entrypoints.

Se [Routing-labels](/da/docs/networking-labels) om begge niveauer.

## Udrul en webapplikation

Her udrulles en app på `app.example.com` med TLS. Databasen har ingen Traefik-labels og forbliver intern.

1. Konfigurer maskinen én gang ([Opsætning af maskiner](/da/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Lad en A-record for `app.example.com` pege på maskinens offentlige IP-adresse ([DNS og porte](/da/docs/networking-dns-ports)).
3. Tilføj labels til tjenesten i `docker-compose.yml`:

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

4. Start repositoryet fra en Rediaccfile, hvis `up()` kører `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Inden for få sekunder opdages ruten, der anmodes om et certifikat, og `https://app.example.com` er i drift.

## Fejlfinding

Rediacc-agenten på maskinen oplyser proxyens tilstand, dens ruter og ruternes tilstand. Fra arbejdsstationen:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problem | Årsag | Løsning |
|---|---|---|
| Tjenesten mangler i ruterne | Containeren er stoppet, eller labels mangler | Kontrollér containeren på repositoryets daemon og dens labels |
| Certifikatet udstedes ikke | DNS peger ikke på maskinen, eller Cloudflare-tokenet er ugyldigt | Kontrollér DNS-opslaget og tokenets rettigheder |
| 502 Bad Gateway | Applikationen lytter ikke på `loadbalancer.server.port` | Sørg for, at porten svarer til applikationens |
| TCP-porten kan ikke nås | Porten er ikke registreret | Kør `rdc machine infra set <machine> --tcp-ports ...` og derefter `rdc machine infra push` |
| Relay (STUN/TURN) kan ikke nås | Adresser er gemt i cachen ved opstart | Genskab tjenesten efter ændringer af DNS eller IP |

## Relateret

- [Routing-labels](/da/docs/networking-labels)
- [TLS-certifikater](/da/docs/networking-tls)
- [DNS og porte](/da/docs/networking-dns-ports)
- [Tjenester](/da/docs/services)
- [Opsætning af maskiner](/da/docs/setup)
