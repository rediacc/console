---
title: "Sieť"
description: "Ako sa služby v izolovaných repozitároch stávajú dostupnými: sieťová izolácia v jadre, reverzný proxy server, automatické trasy a príklad nasadenia."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: sk
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Sieť

Každý repozitár beží vo vlastnom izolovanom démone Docker s vlastným súkromným rozsahom adries. Reverzný proxy server na stroji zisťuje bežiace kontajnery z ich štítkov a smeruje k nim internetovú prevádzku vrátane TLS a presmerovania TCP/UDP. Táto stránka opisuje model a úplné nasadenie. Podrobnosti sú na podstránkach.

Ako služby získavajú adresy a ako funguje systém slotov `.rediacc.json`, pozrite v časti [Sieť služieb](/sk/docs/services-networking).

## Sieťová izolácia

Izolácia je automatická a vyžaduje jadro Linux 6.1 alebo novšie.

- Služby sa viažu na `0.0.0.0` alebo `127.0.0.1` ako zvyčajne. Každá aj tak skončí na vlastnej pridelenej adrese.
- Repozitár sa nedostane k službám iného repozitára. S forkmi sa zaobchádza rovnako: spojenie, ktoré fork otvorí na adresy svojho rodiča, sa dostane k vlastným službám forku, takže fork sa rodiča nikdy nedotkne (pozrite si [Limity a kvóty](/sk/docs/limits)).

## Ako funguje smerovanie

Reverzný proxy server Traefik na každom stroji zachytí do niekoľkých sekúnd bežiace kontajnery zo všetkých repozitárov, prečíta ich štítky a uplatní výsledok: smerovanie HTTP/HTTPS, ukončenie TLS a presmerovanie TCP/UDP.

Na kontajner so štítkom `rediacc.service_port`, spustený cez `renet compose`, sa dá smerovať bez ručnej konfigurácie proxy. Aktualizácia agenta Rediacc na stroji prevádzku nepreruší: proxy ďalej obsluhuje poslednú známu konfiguráciu a aplikačných kontajnerov sa nedotkne.

Smerovanie riadia dve úrovne štítkov:

- **Štítky `rediacc.*`** sa vkladajú automaticky. Služba, ktorá má nastavený aj `rediacc.service_port`, dostane automatickú trasu `{service}.{repo}.{machine}.{baseDomain}`. Fork dostane `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. S tokenom Cloudflare používa zástupný certifikát rodiča. Bez tokenu dostane každá adresa [vlastný certifikát](/sk/docs/networking-tls).
- **Štítky `traefik.*`** sa píšu do súboru compose pre vlastné domény, TLS a vstupné body.

Obe úrovne opisujú [Smerovacie štítky](/sk/docs/networking-labels).

## Nasadenie webovej aplikácie

Takto sa nasadí aplikácia na `app.example.com` s TLS. Databáza nemá žiadne štítky Traefik a zostáva interná.

1. Nakonfigurujte stroj raz ([Nastavenie stroja](/sk/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Nasmerujte záznam A pre `app.example.com` na verejnú IP stroja ([DNS a porty](/sk/docs/networking-dns-ports)).
3. Pridajte štítky k službe v `docker-compose.yml`:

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

4. Spustite repozitár zo súboru Rediaccfile, ktorého funkcia `up()` spúšťa `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Do niekoľkých sekúnd sa trasa zistí, požiada sa o certifikát a `https://app.example.com` je v prevádzke.

## Riešenie problémov

Agent Rediacc na stroji hlási stav proxy, jej trasy a to, či sú v poriadku. Z pracovnej stanice:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problém | Príčina | Riešenie |
|---|---|---|
| Služba chýba v trasách | Kontajner je zastavený alebo chýbajú štítky | Skontrolujte kontajner v démone repozitára a jeho štítky |
| Certifikát sa nevydal | DNS neukazuje na stroj alebo je token Cloudflare neplatný | Overte preklad DNS a oprávnenia tokenu |
| 502 Bad Gateway | Aplikácia nepočúva na `loadbalancer.server.port` | Zosúlaďte port s aplikáciou |
| Port TCP je nedostupný | Port nie je zaregistrovaný | Spustite `rdc machine infra set <machine> --tcp-ports ...` a potom `rdc machine infra push` |
| Relay (STUN/TURN) je nedostupný | Adresy sa pri štarte uložili do cache | Po zmene DNS alebo IP vytvorte službu znova |

## Súvisiace

- [Smerovacie štítky](/sk/docs/networking-labels)
- [Certifikáty TLS](/sk/docs/networking-tls)
- [DNS a porty](/sk/docs/networking-dns-ports)
- [Služby](/sk/docs/services)
- [Nastavenie stroja](/sk/docs/setup)
