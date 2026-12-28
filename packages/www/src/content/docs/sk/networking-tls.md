---
title: "Certifikáty TLS"
description: "Automatické certifikáty Let's Encrypt, pokrytie zástupnými certifikátmi, export certifikátov do repozitára a synchronizácia cache na klientovi."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: sk
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# Certifikáty TLS

Certifikáty sa vydávajú automaticky cez Let's Encrypt. S tokenom Cloudflare sú to zástupné certifikáty, vydávané s overením DNS-01. Bez tokenu dostane každá adresa vlastný certifikát. Prihlasovacie údaje sa nastavia raz pre konfiguráciu a zdieľajú ich všetky stroje. Obnovenie prebieha na stroji približne 30 dní pred koncom platnosti a nie je potrebné nič robiť.

## Nastavenie vydávania

1. Vytvorte token API Cloudflare s oprávneniami `Zone:Zone:Read` a `Zone:DNS:Edit` pre domény, ktoré chcete zabezpečiť.
2. Uložte ho a odošlite konfiguráciu:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Bez tokenu funguje HTTPS pre každú adresu, ktorá smeruje na stroj, ak sa tam Let's Encrypt dostane na port 443. Zástupné certifikáty nemožno vydať, takže každá nová adresa si vyžiada vlastný certifikát a fork si vyžiada jeden pre každú webovú službu. Let's Encrypt povoľuje [50 na doménu za týždeň](/sk/docs/limits-networking#https-routes-and-certificates).

## Čo dostane každá trasa

S tokenom:

- **Automatické trasy** používajú zástupný certifikát pre každý repozitár, `*.marketing.server-1.example.com`, o ktorý sa požiada pri prvom `rdc repo up`.
- **Forky** používajú zástupný certifikát rodiča a nikdy nevyvolajú novú žiadosť.
- **Trasy s vlastnou doménou** (`rediacc.domain`) používajú zástupný certifikát základnej domény, `*.example.com`. Ich druhá adresa pod strojom používa `*.server-1.example.com`.
- **Trasy s `tls.certresolver=letsencrypt`** dostanú zástupné názvy doplnené z názvu hostiteľa trasy. Názov hostiteľa mimo základnej domény dostane certifikát len pre tento názov.

## Použitie certifikátu v kontajneri

Služba, ktorá si súbory certifikátov číta sama, napríklad poštový server, si export zapne štítkom `rediacc.cert_export=true` na svojom smerovanom kontajneri. Stroj potom zapíše certifikáty pre hostiteľov uvedených v pravidlách Traefik daného repozitára do bodu pripojenia repozitára:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Exportujú sa iba hostitelia daného repozitára, takže žiadny repozitár nemôže dostať certifikát iného. Súbory sa obnovujú každých niekoľko minút a vždy, keď sa trasy zmenia. Priečinok pripojte zo súboru compose iba na čítanie. Súbor compose v podpriečinku, napríklad `mail/`, sa k nemu dostane cez nadradený priečinok:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Ak `data/tls/<domain>/` zostáva prázdny, skontrolujte tri veci:

1. Smerovaný kontajner má `rediacc.cert_export=true`.
2. Doména sa nachádza v niektorom z jeho pravidiel Traefik `Host` alebo `HostSNI` a má vydaný certifikát.
3. Export je nainštalovaný. Inštaluje ho `rdc machine infra push <machine>` spolu s proxy; v prípade pochybností spustite tento príkaz znova.

## Cache certifikátov na klientovi

CLI uchováva v konfigurácii komprimovanú kópiu vydaných certifikátov podľa základnej domény. Vďaka tomu môžu viaceré stroje zdieľať certifikáty a slúži ako offline inventár.

| Akcia | Príkaz |
|---|---|
| Stiahnuť zo stroja | `rdc machine infra tls pull <machine>` |
| Odoslať na stroj | `rdc machine infra tls push <machine>` |
| Stiahnuť pri kontrole stavu | `rdc machine status <machine> --sync-certs` |
| Zobraziť cache | `rdc machine infra tls status` |
| Odstrániť zastarané položky | `rdc config prune --certs-only` |

`rdc repo up` sťahuje automaticky, keď je kópia v cache pre základnú doménu staršia ako 6 hodín. `rdc machine infra push` odošle cache na stroj a vyhráva certifikát s dlhšou platnosťou. Každé stiahnutie odstráni zastarané položky automatických trás a certifikáty, ktorým platnosť vypršala pred viac ako 7 dňami.

## Súvisiace

- [Sieť](/sk/docs/networking)
- [Smerovacie štítky](/sk/docs/networking-labels)
- [DNS a porty](/sk/docs/networking-dns-ports)
- [Nastavenie stroja](/sk/docs/setup#infrastructure-configuration)
