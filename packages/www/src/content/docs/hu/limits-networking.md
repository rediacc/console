---
title: Portok, útvonalak és tanúsítványok
description: Mely portokat nyitja meg a Rediacc, hogyan nyithatók meg továbbiak, és mik a HTTPS-útvonalak és tanúsítványok korlátai.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: hu
sourceHash: "773739ef8badfe13"
---

# Portok, útvonalak és tanúsítványok

A gép egyetlen portot sem nyit meg, amíg nem állít be nyilvános IP-címet az `rdc machine infra set <machine> --public-ipv4 <ip>` paranccsal. Utána a portok egy kis, rögzített köre nyitott, minden más zárva marad, amíg külön nem kéri a megnyitását.

## Alapértelmezetten nyitott portok

| Port | Protokoll | Cél |
|---|---|---|
| 80 | TCP | HTTP, a Traefik kezeli |
| 443 | TCP | HTTPS, a Traefik kezeli |
| 10000-10010 | TCP | A Rediacc által kezelt TCP-továbbítás tartománya |

A 80-as és a 443-as port eltér a nyers TCP-portoktól. A fordított proxy minden kérést egy pontosan megadott útvonaltáblával vet össze. Az a kérés, amelynek domainjéhez nincs beállított szolgáltatás, 404-es választ kap, és soha nem jut el az alkalmazás kódjáig.

## Másik port megnyitása

Az adatbázisok, gyorsítótárak, üzenetközvetítők, a DNS és a levelezés portjai alapértelmezetten zárva vannak. Ha egy szolgáltatás portját meg akarja nyitni, adjon címkéket a compose-fájljához:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Port megnyitása a gép összes szolgáltatásához:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Kerülje az adatbázis- vagy gyorsítótárportok külső elérhetővé tételét. A webszolgáltatások automatikus HTTPS-útvonalakat használnak, a tárolási szolgáltatások pedig belsők maradnak.

## HTTPS-útvonalak és tanúsítványok

A `rediacc.service_port` címkével rendelkező minden szolgáltatás automatikusan kap egy HTTPS-útvonalat. Az útvonalak számát csak az adattár 61 szolgáltatásos felső határa korlátozza.

A helyettesítő karakteres (wildcard) tanúsítványok adattáranként, az első telepítéskor készülnek a Let's Encrypt szolgáltatáson keresztül, DNS-01 kihívással. A Let's Encrypt regisztrált domainenként hetente 50 tanúsítványt engedélyez. Minden adattár egy helyettesítő karakteres tanúsítványt kap, ezért eléri a korlátot, ha egy héten belül 50 vagy több adattárat hoz létre ugyanazon a domainen. A forkok a szülőjük tanúsítványát használják, és nem fogyasztanak a kvótából.

## Kapcsolódó oldalak

- [Hálózatkezelés](/hu/docs/networking)
- [Korlátok és kvóták](/hu/docs/limits)
