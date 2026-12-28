---
title: "Nätverk"
description: "Hur tjänster i isolerade repositoryn blir nåbara: nätverksisolering i kärnan, den omvända proxyn, automatiska rutter och en genomgången driftsättning."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: sv
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Nätverk

Varje repository körs i en egen isolerad Docker-daemon med ett eget privat adressintervall. En omvänd proxy på maskinen upptäcker containrar som körs utifrån deras etiketter och dirigerar trafik från internet till dem, inklusive TLS och vidarebefordran av TCP/UDP. Den här sidan går igenom modellen och en fullständig driftsättning. Detaljerna finns på undersidorna.

Hur tjänsterna får sina adresser och hur platssystemet i `.rediacc.json` fungerar står i [Tjänsternas nätverk](/sv/docs/services-networking).

## Nätverksisolering

Isoleringen är automatisk och kräver Linuxkärna 6.1 eller senare.

- Tjänster binder till `0.0.0.0` eller `127.0.0.1` som vanligt. Var och en hamnar ändå på sin egen tilldelade adress.
- Ett repository kan inte nå ett annat repositorys tjänster. Forkar hanteras på samma sätt: en anslutning som en fork gör till originalets adresser når forkens egna tjänster, så en fork rör aldrig originalet (se [Gränser och kvoter](/sv/docs/limits)).

## Hur routningen fungerar

En omvänd proxy med Traefik på varje maskin upptäcker inom några sekunder containrar som körs i alla repositoryn, läser deras etiketter och tillämpar resultatet: routning av HTTP/HTTPS, TLS-terminering och vidarebefordran av TCP/UDP.

En container med etiketten `rediacc.service_port` som startas med `renet compose` får en rutt utan att du konfigurerar proxyn för hand. Att uppdatera Rediacc-agenten på en maskin avbryter inte trafiken: proxyn fortsätter att fungera med sin senast kända konfiguration, och applikationscontainrarna rörs inte.

Två nivåer av etiketter styr routningen:

- **`rediacc.*`-etiketter** läggs till automatiskt. En tjänst som också har `rediacc.service_port` får en automatisk rutt, `{service}.{repo}.{machine}.{baseDomain}`. En fork får `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Med en Cloudflare-token använder den originalets wildcard-certifikat. Utan token får varje adress [ett eget certifikat](/sv/docs/networking-tls).
- **`traefik.*`-etiketter** skrivs i compose-filen för egna domäner, TLS och entrypoints.

Se [Etiketter för routning](/sv/docs/networking-labels) för båda nivåerna.

## Driftsätt en webbapplikation

Så här driftsätts en app på `app.example.com` med TLS. Databasen har inga Traefik-etiketter och förblir intern.

1. Konfigurera maskinen en gång ([Konfigurera en maskin](/sv/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Peka en A-post för `app.example.com` mot maskinens publika IP-adress ([DNS och portar](/sv/docs/networking-dns-ports)).
3. Lägg till etiketter på tjänsten i `docker-compose.yml`:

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

4. Starta repositoryt från en Rediaccfile vars `up()` kör `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Inom några sekunder har rutten upptäckts och ett certifikat begärts, och `https://app.example.com` är i drift.

## Felsökning

Rediacc-agenten på maskinen rapporterar proxyns tillstånd, dess rutter och deras hälsa. Från arbetsstationen:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problem | Orsak | Lösning |
|---|---|---|
| Tjänsten saknas bland rutterna | Containern är stoppad eller etiketter saknas | Kontrollera containern i repositoryts daemon och dess etiketter |
| Certifikatet utfärdas inte | DNS pekar inte på maskinen, eller Cloudflare-tokenen är ogiltig | Kontrollera DNS-uppslagningen och tokenens behörigheter |
| 502 Bad Gateway | Applikationen lyssnar inte på `loadbalancer.server.port` | Ange applikationens port |
| TCP-porten går inte att nå | Porten är inte registrerad | Kör `rdc machine infra set <machine> --tcp-ports ...` och sedan `rdc machine infra push` |
| Reläet (STUN/TURN) går inte att nå | Adresserna cachades vid start | Återskapa tjänsten efter ändringar av DNS eller IP-adress |

## Relaterat

- [Etiketter för routning](/sv/docs/networking-labels)
- [TLS-certifikat](/sv/docs/networking-tls)
- [DNS och portar](/sv/docs/networking-dns-ports)
- [Tjänster](/sv/docs/services)
- [Konfigurera en maskin](/sv/docs/setup)
