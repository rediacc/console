---
title: "Nastavitev javnega prometa"
description: "Za stroj nastavite osnovno domeno, javne naslove in stik za TLS, nato nanj prenesite konfiguracijo posredniškega strežnika."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: sl
sourceHash: "3458c86c13ab5afb"
---

# Nastavitev javnega prometa

Stroj, ki streže repozitorije na internetu, potrebuje osnovno domeno, svoje javne naslove in stik za TLS. Te infrastrukturne nastavitve so shranjene v konfiguraciji, en prenos pa uvede obratni posredniški strežnik, ki usmerja promet do storitev repozitorijev.

## Nastavite stroj

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Možnost | Obseg | Opis |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Stroj | Javni naslov IPv4 |
| `--public-ipv6 <ip>` | Stroj | Javni naslov IPv6 |
| `--base-domain <domain>` | Stroj | Osnovna domena za aplikacije |
| `--cert-email <email>` | Konfiguracija | Naslov, ki ga Let's Encrypt prejme za potrdila. Obvestil o poteku ne pošilja |
| `--cf-dns-token <token>` | Konfiguracija | Žeton API za Cloudflare DNS za preverjanje pri izdaji potrdila |
| `--tcp-ports <ports>` | Stroj | Dodatna vrata TCP za posredovanje, ločena z vejico (`25,143,993`) |
| `--udp-ports <ports>` | Stroj | Dodatna vrata UDP za posredovanje (`53`) |

Možnosti z obsegom stroja veljajo za en stroj. Možnosti z obsegom konfiguracije (`--cert-email`, `--cf-dns-token`) se nastavijo enkrat in si jih delijo vsi stroji v konfiguraciji. Vstopne točke posredniškega strežnika obstajajo samo za nastavljene družine naslovov.

Preverite rezultat:

```bash
rdc machine infra show server-1
```

## Prenesite konfiguracijo

```bash
rdc machine infra push server-1
```

Prenos uvede ustreznega agenta Rediacc, nastavi obratni posredniški strežnik in njegove storitve ter, če je nastavljen žeton DNS, ustvari zapise Cloudflare DNS za stroj (`server-1.example.com` in `*.server-1.example.com`). Manjkajoči zapisi se ustvarijo, spremenjeni naslovi posodobijo, pravilni zapisi pa ostanejo. Brez žetona se DNS z opozorilom preskoči.

Nadomestne (wildcard) zapise za posamezen repozitorij ustvari `rdc repo up`.

## Preverite delovanje

1. Zaženite `rdc machine infra show server-1` in preverite shranjene nastavitve.
2. Uvedite repozitorij, katerega storitev ima oznako `rediacc.service_port`.
3. Odprite URL, ki ga `rdc repo up` izpiše ob koncu uvedbe.

Nove poti začnejo delovati nekaj sekund po uvedbi.

## Deljenje potrdil med stroji

Potrdila so predpomnjena v konfiguraciji. `rdc machine infra tls push <machine>` predpomnilnik kopira na stroj, `tls pull` ga prenese z njega, `tls status` pa našteje potrdila v predpomnilniku. Kako potekajo potrdila, je opisano na strani [Omrežje](/sl/docs/networking).

## Povezane strani

- [Omrežje](/sl/docs/networking) za oznake, usmerjanje in zapise DNS
- [Nastavitev stroja](/sl/docs/setup) za osnovno nastavitev
- [Ustvarjanje strežnikov v oblaku](/sl/docs/setup-cloud-provisioning), ki lahko infrastrukturo nastavi samodejno
