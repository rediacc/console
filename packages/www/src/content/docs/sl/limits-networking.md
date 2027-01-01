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
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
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

Potrdila izdaja Let's Encrypt, ki dovoljuje 50 novih na registrirano domeno na teden. Kako hitro dosežete to mejo, je odvisno od [žetona Cloudflare](/sl/docs/networking-tls#configure-issuance):

- **Z žetonom** dobi vsak repozitorij ob prvi uvedbi eno nadomestno potrdilo (wildcard), ki ga uporabljajo tudi njegovi forki. Mejo doseže 50 novih repozitorijev pod eno domeno v enem tednu.
- **Brez žetona** dobi vsak naslov svoje potrdilo, zato nov fork zahteva po eno za vsako spletno storitev. Mejo doseže 50 novih naslovov v enem tednu.

## Povezane strani

- [Omrežje](/sl/docs/networking)
- [Omejitve in kvote](/sl/docs/limits)
