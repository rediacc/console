---
title: "TLS-certificaten"
description: "Automatische Let's Encrypt-certificaten, dekking met wildcards, certificaten naar een repository exporteren en de cache van de client synchroniseren."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: nl
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS-certificaten

Certificaten worden automatisch uitgegeven via Let's Encrypt. Met een Cloudflare-token zijn het wildcardcertificaten, uitgegeven met de DNS-01-challenge. Zonder token krijgt elk adres een eigen certificaat. De inloggegevens stelt u per configuratie één keer in, en alle machines delen ze. Het vernieuwen gebeurt op de machine ongeveer 30 dagen voor het verlopen, zonder dat u iets hoeft te doen.

## De uitgifte configureren

1. Maak een Cloudflare-API-token met `Zone:Zone:Read` en `Zone:DNS:Edit` op de domeinen die u wilt beveiligen.
2. Sla het op en push de configuratie:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Zonder het token werkt HTTPS voor elk adres dat naar de machine wijst, zolang Let's Encrypt daar poort 443 kan bereiken. Wildcardcertificaten kunnen niet worden uitgegeven, dus elk nieuw adres vraagt een eigen certificaat aan, en een fork vraagt er een aan per webdienst. Let's Encrypt staat er [50 per domein per week](/nl/docs/limits-networking#https-routes-and-certificates) toe.

## Wat elke route krijgt

Met het token:

- **Automatische routes** gebruiken per repository een wildcard, `*.marketing.server-1.example.com`, aangevraagd bij de eerste `rdc repo up`.
- **Forks** gebruiken de wildcard van de bovenliggende repository opnieuw en veroorzaken nooit een nieuwe aanvraag.
- **Routes met een eigen domein** (`rediacc.domain`) gebruiken de wildcard van het basisdomein, `*.example.com`. Hun tweede adres onder de machine gebruikt `*.server-1.example.com`.
- **Bij routes met `tls.certresolver=letsencrypt`** worden wildcardnamen toegevoegd op basis van de hostnaam van de route. Een hostnaam buiten het basisdomein krijgt een certificaat voor alleen die naam.

## Een certificaat in een container gebruiken

Een dienst die zelf certificaatbestanden leest, zoals een mailserver, geeft dat aan met het label `rediacc.cert_export=true` op de container waarnaar wordt gerouteerd. De machine schrijft dan de certificaten voor de hosts in de Traefik-regels van die repository naar de koppeling van de repository:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Alleen de eigen hosts van een repository worden geëxporteerd, dus geen repository kan het certificaat van een andere ontvangen. De bestanden worden om de paar minuten en bij elke wijziging van routes ververst. Koppel de map alleen-lezen vanuit het compose-bestand. Een compose-bestand in een submap zoals `mail/` bereikt ze via de bovenliggende map:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Als `data/tls/<domain>/` leeg blijft, controleer dan drie dingen:

1. De container waarnaar wordt gerouteerd, heeft `rediacc.cert_export=true`.
2. Het domein staat in een van zijn Traefik-regels `Host` of `HostSNI` en heeft een uitgegeven certificaat.
3. De export is geïnstalleerd. `rdc machine infra push <machine>` installeert die samen met de proxy; voer de opdracht bij twijfel opnieuw uit.

## Certificaatcache aan de clientkant

De CLI bewaart een gecomprimeerde kopie van de uitgegeven certificaten in de configuratie, op basisdomein. Zo kunnen meerdere machines certificaten delen en heeft u een offline overzicht.

| Actie | Opdracht |
|---|---|
| Ophalen van een machine | `rdc machine infra tls pull <machine>` |
| Versturen naar een machine | `rdc machine infra tls push <machine>` |
| Ophalen bij het controleren van de status | `rdc machine status <machine> --sync-certs` |
| De cache tonen | `rdc machine infra tls status` |
| Verouderde vermeldingen verwijderen | `rdc config prune --certs-only` |

`rdc repo up` haalt de certificaten automatisch op als de kopie in de cache voor het basisdomein ouder is dan 6 uur. `rdc machine infra push` stuurt de cache naar de machine, en het certificaat dat het langst geldig is, wint. Elke keer ophalen ruimt verouderde vermeldingen van automatische routes op en certificaten die langer dan 7 dagen verlopen zijn.

## Gerelateerd

- [Netwerken](/nl/docs/networking)
- [Routeringslabels](/nl/docs/networking-labels)
- [DNS en poorten](/nl/docs/networking-dns-ports)
- [Machine instellen](/nl/docs/setup#infrastructure-configuration)
