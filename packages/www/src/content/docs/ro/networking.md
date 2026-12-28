---
title: "Rețea"
description: "Cum devin accesibile serviciile din depozitele izolate: izolarea de rețea din kernel, reverse proxy-ul, rutele automate și un exemplu de implementare."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: ro
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Rețea

Fiecare depozit rulează în propriul daemon Docker izolat, cu propriul interval de adrese private. Un reverse proxy de pe sistem descoperă containerele în funcțiune pe baza etichetelor lor și direcționează traficul de pe internet către ele, inclusiv TLS și redirecționare TCP/UDP. Această pagină descrie modelul și o implementare completă. Detaliile sunt pe paginile dedicate.

Pentru modul în care serviciile își primesc adresele și pentru sistemul de sloturi `.rediacc.json`, consultați [Rețeaua serviciilor](/ro/docs/services-networking).

## Izolarea de rețea

Izolarea este automată și necesită kernel Linux 6.1 sau mai nou.

- Serviciile ascultă pe `0.0.0.0` sau `127.0.0.1` ca de obicei. Fiecare ajunge totuși la propria adresă atribuită.
- Un depozit nu poate ajunge la serviciile altui depozit. Forkurile sunt tratate la fel: o conexiune pe care un fork o face spre adresele depozitului părinte ajunge la serviciile forkului, așa că un fork nu atinge niciodată părintele (consultați [Limite și cote](/ro/docs/limits)).

## Cum funcționează rutarea

Un reverse proxy Traefik de pe fiecare sistem preia în câteva secunde containerele în funcțiune din toate depozitele, le citește etichetele și aplică rezultatul: rutare HTTP/HTTPS, terminare TLS și redirecționare TCP/UDP.

Un container cu eticheta `rediacc.service_port`, pornit cu `renet compose`, devine rutabil fără configurare manuală a proxy-ului. Actualizarea agentului Rediacc pe un sistem nu întrerupe traficul: proxy-ul continuă să folosească ultima configurație cunoscută, iar containerele aplicațiilor rămân neatinse.

Rutarea este controlată de două niveluri de etichete:

- **Etichetele `rediacc.*`** sunt injectate automat. Un serviciu care setează și `rediacc.service_port` primește o rută automată, `{service}.{repo}.{machine}.{baseDomain}`. Un fork primește `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Cu un token Cloudflare, folosește certificatul wildcard al depozitului părinte. Fără token, fiecare adresă primește [un certificat propriu](/ro/docs/networking-tls).
- **Etichetele `traefik.*`** se scriu în fișierul compose pentru domenii personalizate, TLS și entrypoint-uri.

Consultați [Etichete de rutare](/ro/docs/networking-labels) pentru ambele niveluri.

## Implementarea unei aplicații web

Exemplul implementează o aplicație la `app.example.com` cu TLS. Baza de date nu are etichete Traefik și rămâne internă.

1. Configurați sistemul o singură dată ([Configurarea sistemului](/ro/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Creați o înregistrare A pentru `app.example.com` care indică IP-ul public al sistemului ([DNS și porturi](/ro/docs/networking-dns-ports)).
3. Adăugați etichete serviciului din `docker-compose.yml`:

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

4. Porniți depozitul dintr-un Rediaccfile al cărui `up()` rulează `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

În câteva secunde ruta este descoperită, se cere un certificat, iar `https://app.example.com` este online.

## Depanare

Agentul Rediacc de pe sistem raportează starea proxy-ului, rutele sale și starea acestora. De pe stația de lucru:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problemă | Cauză | Remediere |
|---|---|---|
| Serviciul lipsește din rute | Containerul este oprit sau lipsesc etichetele | Verificați containerul pe daemonul depozitului și etichetele lui |
| Certificatul nu se emite | DNS nu indică sistemul sau tokenul Cloudflare nu este valid | Verificați rezolvarea DNS și permisiunile tokenului |
| 502 Bad Gateway | Aplicația nu ascultă pe `loadbalancer.server.port` | Setați portul pe care ascultă aplicația |
| Portul TCP nu este accesibil | Portul nu este înregistrat | Rulați `rdc machine infra set <machine> --tcp-ports ...`, apoi `rdc machine infra push` |
| Releul (STUN/TURN) nu este accesibil | Adresele sunt memorate la pornire | Recreați serviciul după modificări de DNS sau de IP |

## Pagini conexe

- [Etichete de rutare](/ro/docs/networking-labels)
- [Certificate TLS](/ro/docs/networking-tls)
- [DNS și porturi](/ro/docs/networking-dns-ports)
- [Servicii](/ro/docs/services)
- [Configurarea sistemului](/ro/docs/setup)
