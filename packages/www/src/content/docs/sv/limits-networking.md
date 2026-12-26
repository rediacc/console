---
title: Portar, rutter och certifikat
description: Vilka portar Rediacc öppnar, hur du exponerar fler och vilka gränser som gäller för HTTPS-rutter och certifikat.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: sv
sourceHash: "773739ef8badfe13"
---

# Portar, rutter och certifikat

En maskin öppnar inga portar förrän en publik IP har konfigurerats med `rdc machine infra set <machine> --public-ipv4 <ip>`. Därefter är en liten fast uppsättning öppen, och allt annat förblir stängt tills du begär det.

## Portar som är öppna som standard

| Port | Protokoll | Syfte |
|---|---|---|
| 80 | TCP | HTTP, hanteras av Traefik |
| 443 | TCP | HTTPS, hanteras av Traefik |
| 10000-10010 | TCP | Intervall för TCP-vidarebefordran som hanteras av Rediacc |

Portarna 80 och 443 skiljer sig från råa TCP-portar. Den omvända proxyn kontrollerar varje förfrågan mot en uttrycklig routningstabell. En förfrågan för en domän utan konfigurerad tjänst får 404 och når aldrig programkoden.

## Öppna en annan port

Portar för databaser, cacher, meddelandeköer, DNS och e-post är stängda som standard. Vill du exponera en port från en tjänst lägger du till etiketter i tjänstens compose-fil:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Så här öppnar du en port för alla tjänster på en maskin:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Undvik att exponera portar för databaser eller cacher utåt. Webbtjänster använder automatiska HTTPS-rutter, och lagringstjänster stannar internt.

## HTTPS-rutter och certifikat

Varje tjänst med etiketten `rediacc.service_port` får automatiskt en HTTPS-rutt. Antalet rutter begränsas bara av repositoryts tak på 61 tjänster.

Wildcard-certifikat utfärdas per repository vid första driftsättningen via Let's Encrypt, med en DNS-01-utmaning. Let's Encrypt tillåter 50 certifikat per registrerad domän och vecka. Eftersom varje repository får ett wildcard-certifikat når du taket om du skapar 50 eller fler repositoryn under en domän på en vecka. Forkar återanvänder originalets certifikat och förbrukar inget av kvoten.

## Relaterat

- [Nätverk](/sv/docs/networking)
- [Gränser och kvoter](/sv/docs/limits)
