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
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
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

Certifikáty pocházejí od Let's Encrypt, který povoluje 50 nových na registrovanou doménu za týden. Jak rychle se tento strop vyčerpá, závisí na [tokenu Cloudflare](/cs/docs/networking-tls#configure-issuance):

- **S tokenem** dostane každý repozitář při prvním nasazení jeden zástupný certifikát a jeho forky ho používají. 50 nových repozitářů pod jednou doménou během týdne strop vyčerpá.
- **Bez tokenu** dostane každá adresa vlastní certifikát, takže nový fork si vyžádá jeden pro každou webovou službu. 50 nových adres během týdne strop vyčerpá.

## Související

- [Síť](/cs/docs/networking)
- [Limity a kvóty](/cs/docs/limits)
