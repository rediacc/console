---
title: "Postavljanje javnog prometa"
description: "Postavite osnovnu domenu, javne adrese i TLS kontakt za stroj, a zatim pošaljite konfiguraciju proxyja."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: hr
sourceHash: "3458c86c13ab5afb"
---

# Postavljanje javnog prometa

Stroju koji poslužuje repozitorije na internetu potrebni su osnovna domena, njegove javne adrese i TLS kontakt. Te se infrastrukturne postavke pohranjuju u konfiguraciju, a jedno slanje postavlja obrnuti proxy koji usmjerava promet prema uslugama repozitorija.

## Konfiguriranje stroja

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Opcija | Opseg | Opis |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Stroj | Javna IPv4 adresa |
| `--public-ipv6 <ip>` | Stroj | Javna IPv6 adresa |
| `--base-domain <domain>` | Stroj | Osnovna domena za aplikacije |
| `--cert-email <email>` | Konfiguracija | Adresa koju Let's Encrypt dobiva za certifikate. Obavijesti o isteku ne šalje |
| `--cf-dns-token <token>` | Konfiguracija | Cloudflare DNS API token za provjeru pri izdavanju certifikata |
| `--tcp-ports <ports>` | Stroj | Dodatni TCP portovi za prosljeđivanje, odvojeni zarezom (`25,143,993`) |
| `--udp-ports <ports>` | Stroj | Dodatni UDP portovi za prosljeđivanje (`53`) |

Opcije s opsegom stroja vrijede za jedan stroj. Opcije s opsegom konfiguracije (`--cert-email`, `--cf-dns-token`) postavljaju se jednom i zajedničke su svim strojevima u konfiguraciji. Ulazne točke proxyja postoje samo za vrste adresa koje su konfigurirane.

Provjerite rezultat:

```bash
rdc machine infra show server-1
```

## Slanje konfiguracije

```bash
rdc machine infra push server-1
```

Slanje postavlja odgovarajućeg Rediacc agenta, konfigurira obrnuti proxy i njegove usluge te stvara Cloudflare DNS zapise za stroj (`server-1.example.com` i `*.server-1.example.com`) kada je postavljen DNS token. Nedostajući zapisi stvaraju se, promijenjene adrese ažuriraju, a ispravni zapisi ostaju netaknuti. Bez tokena DNS se preskače uz upozorenje.

Zamjenske (wildcard) zapise po repozitoriju stvara `rdc repo up`.

## Provjera rezultata

1. Pokrenite `rdc machine infra show server-1` da biste potvrdili spremljene postavke.
2. Postavite repozitorij čija usluga ima oznaku `rediacc.service_port`.
3. Otvorite URL koji `rdc repo up` ispiše na kraju postavljanja.

Nove rute postaju aktivne nekoliko sekundi nakon postavljanja.

## Dijeljenje certifikata među strojevima

Certifikati se predmemoriraju u konfiguraciji. `rdc machine infra tls push <machine>` kopira predmemoriju na stroj, `tls pull` preuzima s njega, a `tls status` navodi predmemorirani popis. Tijek izdavanja certifikata opisan je na stranici [Umrežavanje](/hr/docs/networking).

## Povezano

- [Umrežavanje](/hr/docs/networking) za oznake, usmjeravanje i DNS zapise
- [Postavljanje stroja](/hr/docs/setup) za osnovno postavljanje
- [Stvaranje strojeva u oblaku](/hr/docs/setup-cloud-provisioning), koje može automatski konfigurirati infrastrukturu
