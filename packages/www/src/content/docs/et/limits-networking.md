---
title: Pordid, marsruudid ja sertifikaadid
description: Millised pordid Rediacc avab, kuidas avada rohkem ning HTTPS-marsruutide ja sertifikaatide piirangud.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: et
sourceHash: "773739ef8badfe13"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Pordid, marsruudid ja sertifikaadid

Masin ei ava ühtegi porti enne, kui avalik IP on seadistatud käsuga `rdc machine infra set <machine> --public-ipv4 <ip>`. Pärast seda on avatud väike kindel hulk porte ja kõik muu jääb suletuks, kuni seda taotletakse.

## Vaikimisi avatud pordid

| Port | Protokoll | Otstarve |
|---|---|---|
| 80 | TCP | HTTP, töötleb Traefik |
| 443 | TCP | HTTPS, töötleb Traefik |
| 10000-10010 | TCP | Rediacci hallatava TCP edastuse vahemik |

Pordid 80 ja 443 erinevad toorestest TCP portidest. Pöördproksi kontrollib iga päringut selge marsruutimistabeli vastu. Päring domeenile, millel pole seadistatud teenust, saab vastuseks 404 ega jõua kunagi rakenduse koodini.

## Teise pordi avamine

Andmebaasi-, vahemälu-, sõnumivahendaja-, DNS- ja meiliportid on vaikimisi suletud. Ühe teenuse pordi avamiseks lisa selle compose-faili sildid:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Pordi avamiseks kõigile masina teenustele:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Väldi andmebaasi- või vahemäluportide avamist väljapoole. Veebiteenused kasutavad automaatseid HTTPS-marsruute ja salvestusteenused jäävad sisemisteks.

## HTTPS-marsruudid ja sertifikaadid

Iga teenus, millel on silt `rediacc.service_port`, saab automaatselt ühe HTTPS-marsruudi. Marsruutide arvu piirab ainult hoidla 61 teenuse ülempiir.

Metamärgisertifikaadid antakse välja hoidla kohta esimesel juurutamisel Let's Encrypti kaudu DNS-01 väljakutsega. Let's Encrypt lubab nädalas 50 sertifikaati registreeritud domeeni kohta. Kuna iga hoidla saab ühe metamärgisertifikaadi, jõuab ülempiirini, kui ühe domeeni all luuakse nädalas 50 või rohkem hoidlat. Hargnemised kasutavad oma lähtehoidla sertifikaati ega kuluta kvoodist midagi.

## Seotud

- [Võrgundus](/et/docs/networking)
- [Piirangud ja kvoodid](/et/docs/limits)
