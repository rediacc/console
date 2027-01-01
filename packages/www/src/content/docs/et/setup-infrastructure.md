---
title: "Avaliku liikluse seadistus"
description: "Sea masina baasdomeen, avalikud aadressid ja TLS-i kontakt ning tee seejärel proksi konfiguratsiooni push."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: et
sourceHash: "3458c86c13ab5afb"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Avaliku liikluse seadistus

Masin, mis teenindab hoidlaid internetis, vajab baasdomeeni, oma avalikke aadresse ja TLS-i kontakti. Need infrastruktuuri seaded salvestatakse konfiguratsioonis ja üks push juurutab pöördproksi, mis marsruudib liikluse hoidla teenustele.

## Masina seadistamine

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Valik | Ulatus | Kirjeldus |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Masin | Avalik IPv4-aadress |
| `--public-ipv6 <ip>` | Masin | Avalik IPv6-aadress |
| `--base-domain <domain>` | Masin | Rakenduste baasdomeen |
| `--cert-email <email>` | Konfiguratsioon | Aadress, mille Let's Encrypt saab sertifikaatide jaoks. Aegumisteateid see ei saada |
| `--cf-dns-token <token>` | Konfiguratsioon | Cloudflare'i DNS API token sertifikaadi väljakutse jaoks |
| `--tcp-ports <ports>` | Masin | Lisaks edastatavad TCP-pordid, komadega eraldatud (`25,143,993`) |
| `--udp-ports <ports>` | Masin | Lisaks edastatavad UDP-pordid (`53`) |

Masinaulatusega valikud kehtivad ühele masinale. Konfiguratsiooniulatusega valikud (`--cert-email`, `--cf-dns-token`) seatakse üks kord ja neid jagavad kõik konfiguratsiooni masinad. Proksi sisendpunktid on olemas ainult seadistatud aadressiperede jaoks.

Vaata tulemust:

```bash
rdc machine infra show server-1
```

## Konfiguratsiooni push

```bash
rdc machine infra push server-1
```

Push juurutab sobiva Rediacci agendi, seadistab pöördproksi ja selle teenused ning loob masinale Cloudflare'i DNS-kirjed (`server-1.example.com` ja `*.server-1.example.com`), kui DNS-token on seatud. Puuduvad kirjed luuakse, muutunud aadressid uuendatakse ja õiged kirjed jäetakse rahule. Ilma tokenita jäetakse DNS hoiatusega vahele.

Hoidlapõhised metamärgikirjed loob `rdc repo up`.

## Tulemuse kontrollimine

1. Käivita `rdc machine infra show server-1`, et kinnitada salvestatud seaded.
2. Juuruta hoidla, mille teenusel on silt `rediacc.service_port`.
3. Ava URL, mille `rdc repo up` juurutuse lõpus prindib.

Uued marsruudid aktiveeruvad mõni sekund pärast juurutust.

## Sertifikaatide jagamine masinate vahel

Sertifikaadid salvestatakse konfiguratsiooni vahemällu. `rdc machine infra tls push <machine>` kopeerib vahemälu masinasse, `tls pull` laeb sellest alla ja `tls status` loetleb vahemällu salvestatud inventari. Sertifikaadi voo kohta vaata [Võrgundus](/et/docs/networking).

## Seotud

- [Võrgundus](/et/docs/networking) siltide, marsruutimise ja DNS-kirjete jaoks
- [Masina ülesseadmine](/et/docs/setup) põhiseadistuse jaoks
- [Pilveteenuse loomine](/et/docs/setup-cloud-provisioning), mis saab infrastruktuuri automaatselt seadistada
