---
title: "Publiskās datplūsmas iestatīšana"
description: "Iestatiet ierīcei bāzes domēnu, publiskās adreses un TLS kontaktadresi un tad nosūtiet starpniekservera konfigurāciju."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: lv
sourceHash: "3458c86c13ab5afb"
---

# Publiskās datplūsmas iestatīšana

Ierīcei, kas internetā apkalpo repozitorijus, vajag bāzes domēnu, publiskās adreses un TLS kontaktadresi. Šos infrastruktūras iestatījumus glabā konfigurācijā, un ar vienu nosūtīšanas komandu izvieto reverso starpniekserveri, kas datplūsmu novirza uz repozitoriju pakalpojumiem.

## Ierīces konfigurēšana

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Opcija | Tvērums | Apraksts |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Ierīce | Publiskā IPv4 adrese |
| `--public-ipv6 <ip>` | Ierīce | Publiskā IPv6 adrese |
| `--base-domain <domain>` | Ierīce | Lietotņu bāzes domēns |
| `--cert-email <email>` | Konfigurācija | Adrese, ko Let's Encrypt saņem sertifikātiem. Paziņojumi par derīguma beigām netiek sūtīti |
| `--cf-dns-token <token>` | Konfigurācija | Cloudflare DNS API pilnvara sertifikāta pārbaudei |
| `--tcp-ports <ports>` | Ierīce | Papildu pārsūtāmie TCP porti, atdalīti ar komatiem (`25,143,993`) |
| `--udp-ports <ports>` | Ierīce | Papildu pārsūtāmie UDP porti (`53`) |

Ierīces tvēruma opcijas attiecas uz vienu ierīci. Konfigurācijas tvēruma opcijas (`--cert-email`, `--cf-dns-token`) iestata vienu reizi, un tās ir kopīgas visām konfigurācijas ierīcēm. Starpniekservera ieejas punkti ir tikai tām adrešu saimēm, kas ir konfigurētas.

Pārbaudiet rezultātu:

```bash
rdc machine infra show server-1
```

## Konfigurācijas nosūtīšana

```bash
rdc machine infra push server-1
```

Nosūtīšana izvieto atbilstošo Rediacc aģentu, konfigurē reverso starpniekserveri un tā pakalpojumus un, ja iestatīta DNS pilnvara, izveido ierīcei Cloudflare DNS ierakstus (`server-1.example.com` un `*.server-1.example.com`). Trūkstošos ierakstus izveido, mainītās adreses atjaunina, un pareizos ierakstus atstāj neskartus. Bez pilnvaras DNS solis tiek izlaists un parādās brīdinājums.

Repozitoriju aizstājējzīmju ierakstus izveido `rdc repo up`.

## Rezultāta pārbaude

1. Izpildiet `rdc machine infra show server-1`, lai pārliecinātos par saglabātajiem iestatījumiem.
2. Izvietojiet repozitoriju, kura pakalpojumam ir etiķete `rediacc.service_port`.
3. Atveriet URL, ko `rdc repo up` parāda izvietošanas beigās.

Jaunie maršruti sāk darboties dažas sekundes pēc izvietošanas.

## Sertifikātu koplietošana starp ierīcēm

Sertifikātu kešatmiņa ir konfigurācijā. `rdc machine infra tls push <machine>` nokopē kešatmiņu uz ierīci, `tls pull` lejupielādē no tās, un `tls status` parāda kešoto sertifikātu sarakstu. Par sertifikātu plūsmu skatiet [Tīkls](/lv/docs/networking).

## Saistītās lapas

- [Tīkls](/lv/docs/networking): etiķetes, maršrutēšana un DNS ieraksti
- [Ierīces iestatīšana](/lv/docs/setup): pamata iestatīšana
- [Serveru izveide mākonī](/lv/docs/setup-cloud-provisioning), kas infrastruktūru var konfigurēt automātiski
