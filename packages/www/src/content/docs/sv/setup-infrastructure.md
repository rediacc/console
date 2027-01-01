---
title: "Konfigurera publik trafik"
description: "Ange basdomän, publika adresser och TLS-kontakt för en maskin och överför sedan proxykonfigurationen."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: sv
sourceHash: "3458c86c13ab5afb"
---

# Konfigurera publik trafik

En maskin som gör repositoryn tillgängliga på internet behöver en basdomän, sina publika adresser och en TLS-kontakt. Dessa infrastrukturinställningar sparas i konfigurationen, och en enda överföring driftsätter den omvända proxy som leder trafiken till tjänsterna i repositoryn.

## Konfigurera en maskin

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Alternativ | Nivå | Beskrivning |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Maskin | Publik IPv4-adress |
| `--public-ipv6 <ip>` | Maskin | Publik IPv6-adress |
| `--base-domain <domain>` | Maskin | Basdomän för applikationerna |
| `--cert-email <email>` | Konfiguration | Adress som Let's Encrypt får för certifikaten. Inga meddelanden om utgångsdatum skickas |
| `--cf-dns-token <token>` | Konfiguration | API-token för Cloudflare DNS till certifikatkontrollen |
| `--tcp-ports <ports>` | Maskin | Extra TCP-portar att vidarebefordra, kommaseparerade (`25,143,993`) |
| `--udp-ports <ports>` | Maskin | Extra UDP-portar att vidarebefordra (`53`) |

Alternativ på maskinnivå gäller en maskin. Alternativ på konfigurationsnivå (`--cert-email`, `--cf-dns-token`) anges en gång och delas av alla maskiner i konfigurationen. Proxyns ingångspunkter finns bara för de adressfamiljer som är konfigurerade.

Granska resultatet:

```bash
rdc machine infra show server-1
```

## Överför konfigurationen

```bash
rdc machine infra push server-1
```

Överföringen driftsätter den matchande Rediacc-agenten, konfigurerar den omvända proxyn och dess tjänster och skapar DNS-poster i Cloudflare för maskinen (`server-1.example.com` och `*.server-1.example.com`) när en DNS-token har angetts. Poster som saknas skapas, ändrade adresser uppdateras och korrekta poster lämnas orörda. Utan token hoppas DNS-steget över och en varning visas.

Wildcard-poster per repository skapas av `rdc repo up`.

## Kontrollera resultatet

1. Kör `rdc machine infra show server-1` för att kontrollera de sparade inställningarna.
2. Driftsätt ett repository vars tjänst har etiketten `rediacc.service_port`.
3. Öppna URL:en som `rdc repo up` skriver ut i slutet av driftsättningen.

Nya rutter blir aktiva några sekunder efter en driftsättning.

## Dela certifikat mellan maskiner

Certifikaten cachas i konfigurationen. `rdc machine infra tls push <machine>` kopierar cachen till en maskin, `tls pull` hämtar från den och `tls status` listar det cachade innehållet. Se [Nätverk](/sv/docs/networking) för hur certifikaten hanteras.

## Relaterat

- [Nätverk](/sv/docs/networking) om etiketter, routning och DNS-poster
- [Konfigurera en maskin](/sv/docs/setup) för grundkonfigurationen
- [Provisionering i molnet](/sv/docs/setup-cloud-provisioning), som kan konfigurera infrastrukturen automatiskt
