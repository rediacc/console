---
title: "Configurarea traficului public"
description: "Stabiliți domeniul de bază, adresele publice și adresa de contact TLS pentru un sistem, apoi trimiteți configurația proxy-ului."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: ro
sourceHash: "3458c86c13ab5afb"
---

# Configurarea traficului public

Un sistem care servește depozite pe internet are nevoie de un domeniu de bază, de adresele lui publice și de o adresă de contact TLS. Aceste setări de infrastructură sunt păstrate în configurație, iar o singură trimitere implementează proxy-ul invers care direcționează traficul către serviciile din depozite.

## Configurarea unui sistem

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Opțiune | Domeniu de aplicare | Descriere |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Sistem | Adresa IPv4 publică |
| `--public-ipv6 <ip>` | Sistem | Adresa IPv6 publică |
| `--base-domain <domain>` | Sistem | Domeniul de bază pentru aplicații |
| `--cert-email <email>` | Configurație | Adresa pe care Let's Encrypt o primește pentru certificate. Nu trimite anunțuri de expirare |
| `--cf-dns-token <token>` | Configurație | Token API Cloudflare DNS pentru verificarea certificatului |
| `--tcp-ports <ports>` | Sistem | Porturi TCP suplimentare de redirecționat, separate prin virgulă (`25,143,993`) |
| `--udp-ports <ports>` | Sistem | Porturi UDP suplimentare de redirecționat (`53`) |

Opțiunile pe sistem se aplică unui singur sistem. Opțiunile pe configurație (`--cert-email`, `--cf-dns-token`) se stabilesc o singură dată și sunt comune tuturor sistemelor din configurație. Punctele de intrare ale proxy-ului există numai pentru familiile de adrese configurate.

Verificați rezultatul:

```bash
rdc machine infra show server-1
```

## Trimiterea configurației

```bash
rdc machine infra push server-1
```

Trimiterea implementează agentul Rediacc corespunzător, configurează proxy-ul invers și serviciile lui și creează înregistrările DNS Cloudflare pentru sistem (`server-1.example.com` și `*.server-1.example.com`) atunci când este setat un token DNS. Înregistrările lipsă sunt create, adresele schimbate sunt actualizate, iar înregistrările corecte rămân neatinse. Fără token, pasul DNS este omis, cu un avertisment.

Înregistrările wildcard pentru fiecare depozit sunt create de `rdc repo up`.

## Verificarea rezultatului

1. Rulați `rdc machine infra show server-1` pentru a confirma setările salvate.
2. Implementați un depozit al cărui serviciu are eticheta `rediacc.service_port`.
3. Deschideți URL-ul pe care `rdc repo up` îl afișează la sfârșitul implementării.

Rutele noi devin active la câteva secunde după implementare.

## Partajarea certificatelor între sisteme

Certificatele sunt păstrate în cache în configurație. `rdc machine infra tls push <machine>` copiază cache-ul pe un sistem, `tls pull` îl descarcă de pe sistem, iar `tls status` arată inventarul din cache. Consultați [Rețea](/ro/docs/networking) pentru fluxul certificatelor.

## Pagini conexe

- [Rețea](/ro/docs/networking), pentru etichete, rutare și înregistrări DNS
- [Configurarea sistemului](/ro/docs/setup), pentru configurarea de bază
- [Provizionare în cloud](/ro/docs/setup-cloud-provisioning), care poate configura infrastructura automat
