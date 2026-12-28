---
title: "Síť"
description: "Jak se služby v izolovaných repozitářích stanou dostupnými: síťová izolace v jádře, reverzní proxy, automatické trasy a ukázkové nasazení."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: cs
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Síť

Každý repozitář běží pod vlastním izolovaným démonem Dockeru s vlastním rozsahem soukromých adres. Reverzní proxy na stroji vyhledává běžící kontejnery podle jejich štítků a směruje k nim provoz z internetu, včetně TLS a přesměrování TCP/UDP. Tato stránka popisuje model a kompletní nasazení. Podrobnosti jsou na podřízených stránkách.

Jak služby dostávají adresy a jak funguje systém slotů v `.rediacc.json`, popisuje stránka [Sítě služeb](/cs/docs/services-networking).

## Síťová izolace

Izolace je automatická a vyžaduje jádro Linux 6.1 nebo novější.

- Služby jako obvykle naslouchají na `0.0.0.0` nebo `127.0.0.1`. Každá přesto skončí na vlastní přidělené adrese.
- Repozitář se nedostane ke službám jiného repozitáře. S forky se zachází stejně: spojení, které fork naváže na adresy původního repozitáře, se dostane k vlastním službám forku, takže fork do původního repozitáře nikdy nezasáhne (viz [Limity a kvóty](/cs/docs/limits)).

## Jak funguje směrování

Reverzní proxy Traefik na každém stroji během několika sekund zachytí běžící kontejnery ze všech repozitářů, přečte jejich štítky a uplatní výsledek: směrování HTTP/HTTPS, ukončení TLS a přesměrování TCP/UDP.

Kontejner se štítkem `rediacc.service_port` spuštěný pomocí `renet compose` je směrovatelný bez ruční konfigurace proxy. Aktualizace agenta Rediacc na stroji nepřeruší provoz: proxy dál obsluhuje poslední známou konfiguraci a aplikační kontejnery zůstávají nedotčené.

Směrování řídí dvě úrovně štítků:

- **Štítky `rediacc.*`** se vkládají automaticky. Služba, která má navíc nastavený `rediacc.service_port`, dostane automatickou trasu `{service}.{repo}.{machine}.{baseDomain}`. Fork dostane `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. S tokenem Cloudflare používá zástupný certifikát původního repozitáře. Bez tokenu dostane každá adresa [vlastní certifikát](/cs/docs/networking-tls).
- **Štítky `traefik.*`** se zapisují do souboru compose pro vlastní domény, TLS a entrypointy.

Obě úrovně popisuje stránka [Směrovací štítky](/cs/docs/networking-labels).

## Nasazení webové aplikace

Takto nasadíte aplikaci na `app.example.com` s TLS. Databáze nemá žádné štítky Traefik a zůstává interní.

1. Nastavte stroj, stačí jednou ([Nastavení stroje](/cs/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Nasměrujte A záznam `app.example.com` na veřejnou IP adresu stroje ([DNS a porty](/cs/docs/networking-dns-ports)).
3. Přidejte ke službě v `docker-compose.yml` štítky:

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

4. Spusťte repozitář z Rediaccfile, jehož `up()` spouští `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Během několika sekund proxy trasu zaregistruje, vyžádá certifikát a `https://app.example.com` je v provozu.

## Řešení potíží

Agent Rediacc na stroji hlásí stav proxy, její trasy a jejich stav. Z pracovní stanice:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problém | Příčina | Řešení |
|---|---|---|
| Služba chybí mezi trasami | Kontejner je zastavený nebo chybí štítky | Zkontrolujte kontejner u démona repozitáře a jeho štítky |
| Certifikát nebyl vydán | DNS nesměřuje na stroj nebo je token Cloudflare neplatný | Ověřte překlad DNS a oprávnění tokenu |
| 502 Bad Gateway | Aplikace nenaslouchá na `loadbalancer.server.port` | Nastavte port podle aplikace |
| Port TCP nedostupný | Port není zaregistrovaný | Spusťte `rdc machine infra set <machine> --tcp-ports ...`, potom `rdc machine infra push` |
| Relay (STUN/TURN) nedostupný | Adresy se ukládají do mezipaměti při spuštění | Po změně DNS nebo IP adresy službu vytvořte znovu |

## Související

- [Směrovací štítky](/cs/docs/networking-labels)
- [Certifikáty TLS](/cs/docs/networking-tls)
- [DNS a porty](/cs/docs/networking-dns-ports)
- [Služby](/cs/docs/services)
- [Nastavení stroje](/cs/docs/setup)
