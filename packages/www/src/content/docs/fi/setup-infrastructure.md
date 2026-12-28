---
title: "Julkisen liikenteen määritys"
description: "Aseta koneen perusverkkotunnus, julkiset osoitteet ja TLS-yhteystieto ja siirrä sitten välityspalvelimen konfiguraatio koneelle."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: fi
sourceHash: "3458c86c13ab5afb"
---

# Julkisen liikenteen määritys

Kone, jonka säilöt ovat käytettävissä internetissä, tarvitsee perusverkkotunnuksen, julkiset osoitteensa ja TLS-yhteystiedon. Nämä infrastruktuuriasetukset tallennetaan konfiguraatioon, ja yksi siirto ottaa käyttöön käänteisen välityspalvelimen, joka reitittää liikenteen säilöjen palveluille.

## Konfiguroi kone

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Valitsin | Laajuus | Kuvaus |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Kone | Julkinen IPv4-osoite |
| `--public-ipv6 <ip>` | Kone | Julkinen IPv6-osoite |
| `--base-domain <domain>` | Kone | Sovellusten perusverkkotunnus |
| `--cert-email <email>` | Konfiguraatio | Osoite, jonka Let's Encrypt saa varmenteita varten. Se ei lähetä ilmoituksia vanhenemisesta |
| `--cf-dns-token <token>` | Konfiguraatio | Cloudflaren DNS-API-tunnus varmenteen haastetta varten |
| `--tcp-ports <ports>` | Kone | Lisäksi välitettävät TCP-portit, pilkuilla erotettuina (`25,143,993`) |
| `--udp-ports <ports>` | Kone | Lisäksi välitettävät UDP-portit (`53`) |

Konekohtaiset valitsimet koskevat yhtä konetta. Konfiguraatiokohtaiset valitsimet (`--cert-email`, `--cf-dns-token`) asetetaan kerran, ja kaikki konfiguraation koneet jakavat ne. Välityspalvelimen sisäänmenopisteet ovat olemassa vain niille osoiteperheille, jotka on konfiguroitu.

Tarkista tulos:

```bash
rdc machine infra show server-1
```

## Siirrä konfiguraatio koneelle

```bash
rdc machine infra push server-1
```

Siirto ottaa käyttöön vastaavan Rediacc-agentin, konfiguroi käänteisen välityspalvelimen ja sen palvelut ja luo koneelle Cloudflaren DNS-tietueet (`server-1.example.com` ja `*.server-1.example.com`), kun DNS-tunnus on asetettu. Puuttuvat tietueet luodaan, muuttuneet osoitteet päivitetään ja oikeisiin tietueisiin ei kosketa. Ilman tunnusta DNS ohitetaan varoituksella.

Säilökohtaiset jokerimerkkitietueet luo `rdc repo up`.

## Tarkista tulos

1. Aja `rdc machine infra show server-1` ja varmista tallennetut asetukset.
2. Ota käyttöön säilö, jonka palvelulla on label `rediacc.service_port`.
3. Avaa URL, jonka `rdc repo up` tulostaa käyttöönoton lopussa.

Uudet reitit tulevat voimaan muutaman sekunnin kuluttua käyttöönotosta.

## Jaa varmenteet koneiden välillä

Varmenteet ovat välimuistissa konfiguraatiossa. `rdc machine infra tls push <machine>` kopioi välimuistin koneelle, `tls pull` lataa sen koneelta ja `tls status` luettelee välimuistin sisällön. Varmenteiden kulku kuvataan sivulla [Verkko](/fi/docs/networking).

## Aiheeseen liittyvää

- [Verkko](/fi/docs/networking): labelit, reititys ja DNS-tietueet
- [Koneen käyttöönotto](/fi/docs/setup): perusmääritys
- [Pilvipalvelinten luonti](/fi/docs/setup-cloud-provisioning), joka voi konfiguroida infrastruktuurin automaattisesti
