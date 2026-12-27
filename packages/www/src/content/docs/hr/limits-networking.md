---
title: Portovi, rute i certifikati
description: Koje portove Rediacc otvara, kako otvoriti dodatne te koja su ograničenja HTTPS ruta i certifikata.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: hr
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Portovi, rute i certifikati

Stroj ne otvara nijedan port dok se naredbom `rdc machine infra set <machine> --public-ipv4 <ip>` ne konfigurira javna IP adresa. Nakon toga otvoren je mali, stalan skup portova, a sve ostalo ostaje zatvoreno dok to ne zatražite.

## Portovi otvoreni prema zadanim postavkama

| Port | Protokol | Namjena |
|---|---|---|
| 80 | TCP | HTTP, obrađuje ga Traefik |
| 443 | TCP | HTTPS, obrađuje ga Traefik |
| 10000-10010 | TCP | Raspon za TCP prosljeđivanje kojim upravlja Rediacc |

Portovi 80 i 443 razlikuju se od običnih TCP portova. Obrnuti proxy svaki zahtjev provjerava prema izričitoj tablici usmjeravanja. Zahtjev za domenu bez konfigurirane usluge dobiva 404 i nikad ne dolazi do koda aplikacije.

## Otvaranje dodatnog porta

Portovi baza podataka, predmemorija, posrednika poruka, DNS-a i e-pošte prema zadanim su postavkama zatvoreni. Kako biste otvorili port jedne usluge, dodajte oznake u njezinu compose datoteku:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Kako biste otvorili port za sve usluge na stroju:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Portove baza podataka i predmemorija nemojte izlagati prema van. Web-usluge koriste automatske HTTPS rute, a usluge za pohranu ostaju interne.

## HTTPS rute i certifikati

Svaka usluga s oznakom `rediacc.service_port` automatski dobiva jednu HTTPS rutu. Broj ruta ograničen je samo gornjom granicom od 61 usluge po repozitoriju.

Certifikati dolaze od servisa Let's Encrypt, koji dopušta 50 novih po registriranoj domeni tjedno. Koliko se brzo dosegne ta granica ovisi o [Cloudflare tokenu](/hr/docs/networking-tls#configure-issuance):

- **Uz token** svaki repozitorij dobiva jedan zamjenski (wildcard) certifikat pri prvom postavljanju, a koriste ga i njegovi forkovi. Granica se dosegne s 50 novih repozitorija pod jednom domenom u tjedan dana.
- **Bez tokena** svaka adresa dobiva vlastiti certifikat, pa novi fork traži po jedan za svaku web uslugu. Granica se dosegne s 50 novih adresa u tjedan dana.

## Povezano

- [Umrežavanje](/hr/docs/networking)
- [Ograničenja i kvote](/hr/docs/limits)
