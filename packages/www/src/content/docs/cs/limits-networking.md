---
title: Porty, trasy a certifikáty
description: Které porty Rediacc otevírá, jak zpřístupnit další a jaké jsou limity tras HTTPS a certifikátů.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: cs
sourceHash: "773739ef8badfe13"
---

# Porty, trasy a certifikáty

Stroj neotevře žádné porty, dokud pro něj nenastavíte veřejnou IP adresu příkazem `rdc machine infra set <machine> --public-ipv4 <ip>`. Potom je otevřeno jen několik pevně daných portů a vše ostatní zůstává zavřené, dokud to neotevřete.

## Porty otevřené ve výchozím stavu

| Port | Protokol | Účel |
|---|---|---|
| 80 | TCP | HTTP, obsluhuje Traefik |
| 443 | TCP | HTTPS, obsluhuje Traefik |
| 10000-10010 | TCP | Rozsah pro přesměrování TCP spravované Rediacc |

Porty 80 a 443 se liší od přímých portů TCP. Reverzní proxy kontroluje každý požadavek podle výslovně určené směrovací tabulky. Požadavek na doménu bez nakonfigurované služby dostane 404 a ke kódu aplikace se nikdy nedostane.

## Otevření dalšího portu

Porty databází, mezipamětí, zprostředkovatelů zpráv, DNS a pošty jsou ve výchozím stavu zavřené. Chcete-li zpřístupnit port jedné služby, přidejte štítky v jejím souboru compose:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Port pro všechny služby na stroji otevřete takto:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Porty databází a mezipamětí navenek raději nezpřístupňujte. Webové služby používají automatické trasy HTTPS a služby úložiště zůstávají vnitřní.

## Trasy HTTPS a certifikáty

Každá služba se štítkem `rediacc.service_port` dostane automaticky jednu trasu HTTPS. Počet tras omezuje jen strop 61 služeb na repozitář.

Zástupné (wildcard) certifikáty se vydávají pro každý repozitář při prvním nasazení přes Let's Encrypt pomocí ověření DNS-01. Let's Encrypt povoluje 50 certifikátů na registrovanou doménu za týden. Protože každý repozitář dostane jeden zástupný certifikát, při vytvoření 50 nebo více repozitářů pod jednou doménou během týdne strop vyčerpáte. Forky používají certifikát původního repozitáře a kvótu nečerpají.

## Související

- [Síť](/cs/docs/networking)
- [Limity a kvóty](/cs/docs/limits)
