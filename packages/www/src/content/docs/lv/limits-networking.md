---
title: "Porti, maršruti un sertifikāti"
description: "Kurus portus Rediacc atver, kā atvērt vairāk, un HTTPS maršrutu un sertifikātu ierobežojumi."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: lv
sourceHash: "773739ef8badfe13"
---

# Porti, maršruti un sertifikāti

Ierīce neatver nevienu portu, kamēr ar `rdc machine infra set <machine> --public-ipv4 <ip>` nav konfigurēta publiska IP adrese. Pēc tam ir atvērts neliels, noteikts portu kopums, un viss pārējais paliek aizvērts, līdz to pieprasa.

## Pēc noklusējuma atvērtie porti

| Ports | Protokols | Nolūks |
|---|---|---|
| 80 | TCP | HTTP, to apstrādā Traefik |
| 443 | TCP | HTTPS, to apstrādā Traefik |
| 10000-10010 | TCP | Diapazons Rediacc pārvaldītai TCP pārsūtīšanai |

Porti 80 un 443 atšķiras no tiešajiem TCP portiem. Reversais starpniekserveris katru pieprasījumu salīdzina ar skaidri noteiktu maršrutēšanas tabulu. Pieprasījums domēnam, kam nav konfigurēta pakalpojuma, saņem 404 un nekad nesasniedz lietotnes kodu.

## Cita porta atvēršana

Datubāzu, kešatmiņu, ziņojumu brokeru, DNS un pasta porti pēc noklusējuma ir aizvērti. Lai atvērtu viena pakalpojuma portu, pievienojiet etiķetes tā compose failā:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Lai atvērtu portu visiem ierīces pakalpojumiem:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Neatveriet datubāzu vai kešatmiņu portus uz āru. Tīmekļa pakalpojumi izmanto automātiskus HTTPS maršrutus, un krātuves pakalpojumi paliek iekšēji.

## HTTPS maršruti un sertifikāti

Katrs pakalpojums ar etiķeti `rediacc.service_port` automātiski saņem vienu HTTPS maršrutu. Maršrutu skaitu ierobežo tikai repozitorija 61 pakalpojuma limits.

Aizstājējzīmju (wildcard) sertifikātus izsniedz katram repozitorijam pirmajā izvietošanā caur Let's Encrypt, izmantojot DNS-01 pārbaudi. Let's Encrypt atļauj 50 sertifikātus vienam reģistrētam domēnam nedēļā. Tā kā katrs repozitorijs saņem vienu aizstājējzīmju sertifikātu, limitu sasniedz, nedēļas laikā vienā domēnā izveidojot 50 vai vairāk repozitoriju. Atzarojumi atkārtoti izmanto sākotnējā repozitorija sertifikātu un kvotu netērē.

## Saistītās lapas

- [Tīkls](/lv/docs/networking)
- [Ierobežojumi un kvotas](/lv/docs/limits)
