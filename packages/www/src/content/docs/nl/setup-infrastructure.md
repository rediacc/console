---
title: "Openbaar verkeer instellen"
description: "Stel het basisdomein, de openbare adressen en het TLS-contact van een machine in en push daarna de proxyconfiguratie."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: nl
sourceHash: "3458c86c13ab5afb"
---

# Openbaar verkeer instellen

Een machine die repository's op internet aanbiedt, heeft een basisdomein, haar openbare adressen en een TLS-contact nodig. Deze infrastructuurinstellingen staan in de configuratie, en met één push wordt de reverse proxy gedeployd die het verkeer naar de diensten in repository's leidt.

## Een machine configureren

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Optie | Bereik | Beschrijving |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Machine | Openbaar IPv4-adres |
| `--public-ipv6 <ip>` | Machine | Openbaar IPv6-adres |
| `--base-domain <domain>` | Machine | Basisdomein voor applicaties |
| `--cert-email <email>` | Configuratie | Adres dat Let's Encrypt krijgt voor de certificaten. Meldingen over het verlopen stuurt het niet |
| `--cf-dns-token <token>` | Configuratie | Cloudflare DNS API-token voor de certificaatcontrole (challenge) |
| `--tcp-ports <ports>` | Machine | Extra TCP-poorten om door te sturen, gescheiden door komma's (`25,143,993`) |
| `--udp-ports <ports>` | Machine | Extra UDP-poorten om door te sturen (`53`) |

Opties met het bereik machine gelden voor één machine. Opties met het bereik configuratie (`--cert-email`, `--cf-dns-token`) stelt u één keer in en ze gelden voor elke machine in de configuratie. Ingangen van de proxy bestaan alleen voor de adresfamilies die zijn geconfigureerd.

Controleer het resultaat:

```bash
rdc machine infra show server-1
```

## De configuratie pushen

```bash
rdc machine infra push server-1
```

De push deployt de bijbehorende Rediacc-agent, configureert de reverse proxy en de diensten daarvan en maakt Cloudflare DNS-records aan voor de machine (`server-1.example.com` en `*.server-1.example.com`) wanneer een DNS-token is ingesteld. Ontbrekende records worden aangemaakt, gewijzigde adressen worden bijgewerkt en correcte records blijven ongemoeid. Zonder token wordt DNS overgeslagen met een waarschuwing.

Wildcardrecords per repository worden aangemaakt door `rdc repo up`.

## Het resultaat controleren

1. Voer `rdc machine infra show server-1` uit om de opgeslagen instellingen te bevestigen.
2. Deploy een repository waarvan de dienst een label `rediacc.service_port` heeft.
3. Open de URL die `rdc repo up` aan het einde van de deployment toont.

Nieuwe routes worden een paar seconden na een deployment actief.

## Certificaten delen tussen machines

Certificaten worden in de configuratie gecachet. `rdc machine infra tls push <machine>` kopieert de cache naar een machine, `tls pull` downloadt ervan en `tls status` toont de inventaris in de cache. Zie [Netwerken](/nl/docs/networking) voor het verloop van certificaten.

## Gerelateerd

- [Netwerken](/nl/docs/networking) voor labels, routering en DNS-records
- [Machine instellen](/nl/docs/setup) voor de basisinstallatie
- [Servers in de cloud aanmaken](/nl/docs/setup-cloud-provisioning), waarbij de infrastructuur automatisch kan worden geconfigureerd
