---
title: "Nastavení veřejného provozu"
description: "Nastavte stroji základní doménu, veřejné adresy a kontakt pro TLS a pak odešlete konfiguraci proxy."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: cs
sourceHash: "3458c86c13ab5afb"
---

# Nastavení veřejného provozu

Stroj, který zpřístupňuje repozitáře na internetu, potřebuje základní doménu, veřejné adresy a kontakt pro TLS. Tato nastavení infrastruktury se ukládají do konfigurace a jedno odeslání nasadí reverzní proxy, která směruje provoz na služby v repozitářích.

## Nastavení stroje

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Volba | Rozsah | Popis |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Stroj | Veřejná adresa IPv4 |
| `--public-ipv6 <ip>` | Stroj | Veřejná adresa IPv6 |
| `--base-domain <domain>` | Stroj | Základní doména pro aplikace |
| `--cert-email <email>` | Konfigurace | Adresa, kterou Let's Encrypt dostane kvůli certifikátům. Upozornění na konec platnosti neposílá |
| `--cf-dns-token <token>` | Konfigurace | API token Cloudflare DNS pro ověření při vydání certifikátu |
| `--tcp-ports <ports>` | Stroj | Další porty TCP k přesměrování, oddělené čárkou (`25,143,993`) |
| `--udp-ports <ports>` | Stroj | Další porty UDP k přesměrování (`53`) |

Volby s rozsahem stroje platí pro jeden stroj. Volby s rozsahem konfigurace (`--cert-email`, `--cf-dns-token`) se nastavují jednou a sdílí je všechny stroje v konfiguraci. Vstupní body proxy existují jen pro ty rodiny adres, které jsou nastavené.

Zkontrolujte výsledek:

```bash
rdc machine infra show server-1
```

## Odeslání konfigurace

```bash
rdc machine infra push server-1
```

Odeslání nasadí odpovídajícího agenta Rediacc, nastaví reverzní proxy a její služby a, pokud je nastaven DNS token, vytvoří pro stroj záznamy Cloudflare DNS (`server-1.example.com` a `*.server-1.example.com`). Chybějící záznamy se vytvoří, změněné adresy se aktualizují a správné záznamy zůstanou beze změny. Bez tokenu se DNS přeskočí s upozorněním.

Zástupné (wildcard) záznamy jednotlivých repozitářů vytváří `rdc repo up`.

## Kontrola výsledku

1. Spuštěním `rdc machine infra show server-1` ověřte uložená nastavení.
2. Nasaďte repozitář, jehož služba má štítek `rediacc.service_port`.
3. Otevřete URL, kterou `rdc repo up` vypíše na konci nasazení.

Nové trasy se aktivují několik sekund po nasazení.

## Sdílení certifikátů mezi stroji

Certifikáty se ukládají do mezipaměti v konfiguraci. `rdc machine infra tls push <machine>` zkopíruje mezipaměť na stroj, `tls pull` z něj stahuje a `tls status` vypíše obsah mezipaměti. Průběh získávání certifikátů popisuje [Síť](/cs/docs/networking).

## Související

- [Síť](/cs/docs/networking): štítky, směrování a záznamy DNS
- [Nastavení stroje](/cs/docs/setup): základní nastavení
- [Zřizování serverů v cloudu](/cs/docs/setup-cloud-provisioning), které umí nastavit infrastrukturu automaticky
