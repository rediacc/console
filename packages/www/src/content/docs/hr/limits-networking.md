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
sourceHash: "773739ef8badfe13"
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

Zamjenski (wildcard) certifikati izdaju se po repozitoriju pri prvom postavljanju putem servisa Let's Encrypt, uz provjeru DNS-01. Let's Encrypt dopušta 50 certifikata po registriranoj domeni tjedno. Budući da svaki repozitorij dobiva jedan zamjenski certifikat, granica se dosegne ako u tjedan dana pod jednom domenom stvorite 50 ili više repozitorija. Forkovi koriste certifikat svog izvornika i ne troše kvotu.

## Povezano

- [Umrežavanje](/hr/docs/networking)
- [Ograničenja i kvote](/hr/docs/limits)
