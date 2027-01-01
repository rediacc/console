---
title: "Nastavenie verejnej prevádzky"
description: "Nastavte pre stroj základnú doménu, verejné adresy a kontakt pre TLS a potom odošlite konfiguráciu proxy."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: sk
sourceHash: "3458c86c13ab5afb"
---

# Nastavenie verejnej prevádzky

Stroj, ktorý sprístupňuje repozitáre na internete, potrebuje základnú doménu, svoje verejné adresy a kontakt pre TLS. Tieto nastavenia infraštruktúry sú uložené v konfigurácii a jedno odoslanie nasadí reverznú proxy, ktorá smeruje prevádzku k službám v repozitároch.

## Konfigurácia stroja

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Voľba | Rozsah | Popis |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Stroj | Verejná adresa IPv4 |
| `--public-ipv6 <ip>` | Stroj | Verejná adresa IPv6 |
| `--base-domain <domain>` | Stroj | Základná doména pre aplikácie |
| `--cert-email <email>` | Konfigurácia | Adresa, ktorú Let's Encrypt dostane kvôli certifikátom. Upozornenia na koniec platnosti neposiela |
| `--cf-dns-token <token>` | Konfigurácia | Token API služby Cloudflare DNS na overenie pri certifikáte |
| `--tcp-ports <ports>` | Stroj | Ďalšie porty TCP na presmerovanie, oddelené čiarkou (`25,143,993`) |
| `--udp-ports <ports>` | Stroj | Ďalšie porty UDP na presmerovanie (`53`) |

Voľby s rozsahom stroja platia pre jeden stroj. Voľby s rozsahom konfigurácie (`--cert-email`, `--cf-dns-token`) sa nastavujú jedenkrát a zdieľajú ich všetky stroje v konfigurácii. Vstupné body proxy existujú iba pre tie rodiny adries, ktoré sú nakonfigurované.

Skontrolujte výsledok:

```bash
rdc machine infra show server-1
```

## Odoslanie konfigurácie

```bash
rdc machine infra push server-1
```

Odoslanie nasadí zodpovedajúceho agenta Rediacc, nakonfiguruje reverznú proxy a jej služby a ak je nastavený token DNS, vytvorí pre stroj záznamy DNS v Cloudflare (`server-1.example.com` a `*.server-1.example.com`). Chýbajúce záznamy sa vytvoria, zmenené adresy sa aktualizujú a správne záznamy zostanú bez zmeny. Bez tokenu sa DNS preskočí s upozornením.

Zástupné (wildcard) záznamy pre jednotlivé repozitáre vytvára `rdc repo up`.

## Kontrola výsledku

1. Spustite `rdc machine infra show server-1` a overte uložené nastavenia.
2. Nasaďte repozitár, ktorého služba má štítok `rediacc.service_port`.
3. Otvorte URL, ktorú `rdc repo up` vypíše na konci nasadenia.

Nové trasy sa aktivujú niekoľko sekúnd po nasadení.

## Zdieľanie certifikátov medzi strojmi

Certifikáty sa ukladajú do vyrovnávacej pamäte v konfigurácii. `rdc machine infra tls push <machine>` ich skopíruje na stroj, `tls pull` ich zo stroja stiahne a `tls status` vypíše uložený zoznam. Postup s certifikátmi opisuje stránka [Sieť](/sk/docs/networking).

## Súvisiace

- [Sieť](/sk/docs/networking) pre štítky, smerovanie a záznamy DNS
- [Nastavenie stroja](/sk/docs/setup) pre základné nastavenie
- [Zriaďovanie serverov v cloude](/sk/docs/setup-cloud-provisioning), ktoré dokáže infraštruktúru nakonfigurovať automaticky
