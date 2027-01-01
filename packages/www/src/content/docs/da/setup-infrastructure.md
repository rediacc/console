---
title: "Opsætning af offentlig trafik"
description: "Angiv basisdomæne, offentlige adresser og TLS-kontakt for en maskine, og overfør derefter proxykonfigurationen."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: da
sourceHash: "3458c86c13ab5afb"
---

# Opsætning af offentlig trafik

En maskine, der gør repositories tilgængelige på internettet, skal have et basisdomæne, sine offentlige adresser og en TLS-kontakt. Disse infrastrukturindstillinger gemmes i konfigurationen, og én overførsel udruller den reverse proxy, der sender trafikken til repositoryernes tjenester.

## Konfigurer en maskine

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Indstilling | Omfang | Beskrivelse |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Maskine | Offentlig IPv4-adresse |
| `--public-ipv6 <ip>` | Maskine | Offentlig IPv6-adresse |
| `--base-domain <domain>` | Maskine | Basisdomæne for applikationer |
| `--cert-email <email>` | Konfiguration | Adresse, som Let's Encrypt får til certifikaterne. Der sendes ingen meddelelser om udløb |
| `--cf-dns-token <token>` | Konfiguration | API-token til Cloudflare DNS, der bruges til domænekontrollen (challenge) ved udstedelse af certifikatet |
| `--tcp-ports <ports>` | Maskine | Ekstra TCP-porte, der videresendes, adskilt med komma (`25,143,993`) |
| `--udp-ports <ports>` | Maskine | Ekstra UDP-porte, der videresendes (`53`) |

Indstillinger med omfanget maskine gælder for én maskine. Indstillinger med omfanget konfiguration (`--cert-email`, `--cf-dns-token`) angives én gang og deles af alle maskiner i konfigurationen. Proxyen har kun indgange for de adressefamilier, der er konfigureret.

Gennemgå resultatet:

```bash
rdc machine infra show server-1
```

## Overfør konfigurationen

```bash
rdc machine infra push server-1
```

Overførslen udruller den tilsvarende Rediacc-agent, konfigurerer den reverse proxy og dens tjenester og opretter DNS-poster i Cloudflare for maskinen (`server-1.example.com` og `*.server-1.example.com`), når der er angivet et DNS-token. Manglende poster oprettes, ændrede adresser opdateres, og korrekte poster røres ikke. Uden et token springes DNS over med en advarsel.

Wildcard-poster pr. repository oprettes af `rdc repo up`.

## Kontrollér resultatet

1. Kør `rdc machine infra show server-1` for at bekræfte de gemte indstillinger.
2. Udrul et repository, hvis tjeneste har labelen `rediacc.service_port`.
3. Åbn den URL, som `rdc repo up` viser til sidst i udrulningen.

Nye ruter bliver aktive få sekunder efter en udrulning.

## Del certifikater mellem maskiner

Certifikater caches i konfigurationen. `rdc machine infra tls push <machine>` kopierer cachen til en maskine, `tls pull` henter fra den, og `tls status` viser indholdet af cachen. Se [Netværk](/da/docs/networking) om forløbet for certifikater.

## Relateret

- [Netværk](/da/docs/networking) om labels, routing og DNS-poster
- [Opsætning af maskiner](/da/docs/setup) om den grundlæggende opsætning
- [Klargøring i skyen](/da/docs/setup-cloud-provisioning), som kan konfigurere infrastrukturen automatisk
