---
title: Vrata, poti in potrdila
description: Katera vrata Rediacc odpre, kako jih odprete več ter omejitve poti HTTPS in potrdil.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: sl
sourceHash: "773739ef8badfe13"
---

# Vrata, poti in potrdila

Stroj ne odpre nobenih vrat, dokler z `rdc machine infra set <machine> --public-ipv4 <ip>` ne nastavite javnega IP. Nato je odprt majhen fiksen nabor, vse drugo pa ostane zaprto, dokler tega ne zahtevate.

## Privzeto odprta vrata

| Vrata | Protokol | Namen |
|---|---|---|
| 80 | TCP | HTTP, obdeluje Traefik |
| 443 | TCP | HTTPS, obdeluje Traefik |
| 10000-10010 | TCP | Obseg za posredovanje TCP, ki ga upravlja Rediacc |

Vrata 80 in 443 se razlikujejo od navadnih vrat TCP. Povratni posredniški strežnik vsako zahtevo preveri po izrecni usmerjevalni tabeli. Zahteva za domeno brez nastavljene storitve dobi 404 in nikoli ne doseže kode aplikacije.

## Odpiranje dodatnih vrat

Vrata podatkovnih zbirk, predpomnilnikov, posrednikov sporočil, DNS in pošte so privzeto zaprta. Če želite odpreti vrata ene storitve, v njeni datoteki compose dodajte oznake:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Če želite vrata odpreti za vse storitve na stroju:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Vrat podatkovnih zbirk ali predpomnilnikov ne odpirajte navzven. Spletne storitve uporabljajo samodejne poti HTTPS, storitve shrambe pa ostanejo notranje.

## Poti HTTPS in potrdila

Vsaka storitev z oznako `rediacc.service_port` samodejno dobi eno pot HTTPS. Število poti omejuje le zgornja meja 61 storitev na repozitorij.

Nadomestna potrdila (wildcard) se izdajo za vsak repozitorij ob prvi uvedbi prek Let's Encrypt z izzivom DNS-01. Let's Encrypt dovoljuje 50 potrdil na registrirano domeno na teden. Ker vsak repozitorij dobi eno nadomestno potrdilo, mejo dosežete, če v enem tednu pod eno domeno ustvarite 50 ali več repozitorijev. Forki znova uporabijo potrdilo svojega izvirnika in ne porabijo nič kvote.

## Povezane strani

- [Omrežje](/sl/docs/networking)
- [Omejitve in kvote](/sl/docs/limits)
