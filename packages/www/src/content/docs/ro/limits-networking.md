---
title: Porturi, rute și certificate
description: Ce porturi deschide Rediacc, cum expuneți altele și limitele pentru rutele HTTPS și certificate.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: ro
sourceHash: "773739ef8badfe13"
---

# Porturi, rute și certificate

Un sistem nu deschide niciun port până când nu configurați o adresă IP publică cu `rdc machine infra set <machine> --public-ipv4 <ip>`. După aceea, un set mic și fix de porturi este deschis, iar toate celelalte rămân închise până când sunt cerute.

## Porturi deschise implicit

| Port | Protocol | Scop |
|---|---|---|
| 80 | TCP | HTTP, gestionat de Traefik |
| 443 | TCP | HTTPS, gestionat de Traefik |
| 10000-10010 | TCP | Interval pentru redirecționarea TCP administrată de Rediacc |

Porturile 80 și 443 diferă de porturile TCP brute. Reverse proxy-ul verifică fiecare cerere într-un tabel de rutare explicit. O cerere pentru un domeniu fără serviciu configurat primește 404 și nu ajunge niciodată la codul aplicației.

## Deschiderea altui port

Porturile pentru baze de date, cache-uri, brokere de mesaje, DNS și e-mail sunt închise implicit. Ca să expuneți un port al unui serviciu, adăugați etichete în fișierul compose al acestuia:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Ca să deschideți un port pentru toate serviciile de pe un sistem:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Evitați să expuneți în exterior porturile bazelor de date sau ale cache-urilor. Serviciile web folosesc rute HTTPS automate, iar serviciile de stocare rămân interne.

## Rute HTTPS și certificate

Fiecare serviciu cu eticheta `rediacc.service_port` primește automat o rută HTTPS. Numărul de rute este limitat numai de plafonul de 61 de servicii al depozitului.

Certificatele wildcard sunt emise pentru fiecare depozit la prima implementare, prin Let's Encrypt, cu o verificare DNS-01. Let's Encrypt permite 50 de certificate pe domeniu înregistrat pe săptămână. Pentru că fiecare depozit primește un certificat wildcard, crearea a 50 sau mai multe depozite sub un domeniu într-o săptămână atinge plafonul. Forkurile refolosesc certificatul depozitului părinte și nu consumă din cotă.

## Pagini conexe

- [Rețea](/ro/docs/networking)
- [Limite și cote](/ro/docs/limits)
