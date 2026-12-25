---
title: Porty, trasy a certifikáty
description: Ktoré porty Rediacc otvára, ako sprístupniť ďalšie a aké sú limity trás HTTPS a certifikátov.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: sk
sourceHash: "773739ef8badfe13"
---

# Porty, trasy a certifikáty

Stroj neotvorí žiadne porty, kým nenastavíte verejnú IP adresu príkazom `rdc machine infra set <machine> --public-ipv4 <ip>`. Potom je otvorená malá pevná množina portov a všetko ostatné zostáva zatvorené, kým o to nepožiadate.

## Predvolene otvorené porty

| Port | Protokol | Účel |
|---|---|---|
| 80 | TCP | HTTP, obsluhuje Traefik |
| 443 | TCP | HTTPS, obsluhuje Traefik |
| 10000-10010 | TCP | Rozsah pre presmerovanie TCP spravované Rediacc |

Porty 80 a 443 sa líšia od obyčajných portov TCP. Reverzný proxy server kontroluje každú požiadavku podľa výslovnej smerovacej tabuľky. Požiadavka na doménu bez nakonfigurovanej služby dostane odpoveď 404 a nikdy sa nedostane ku kódu aplikácie.

## Otvorenie ďalšieho portu

Porty databáz, cache, sprostredkovateľov správ, DNS a pošty sú predvolene zatvorené. Port jednej služby sprístupníte pridaním štítkov v jej súbore compose:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Port pre všetky služby na stroji otvoríte takto:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Porty databáz ani cache nesprístupňujte navonok. Webové služby používajú automatické trasy HTTPS a služby úložiska zostávajú interné.

## Trasy HTTPS a certifikáty

Každá služba so štítkom `rediacc.service_port` dostane automaticky jednu trasu HTTPS. Počet trás obmedzuje iba strop 61 služieb na repozitár.

Zástupné (wildcard) certifikáty sa vydávajú pre každý repozitár pri prvom nasadení cez Let's Encrypt s overením DNS-01. Let's Encrypt povoľuje 50 certifikátov na registrovanú doménu za týždeň. Keďže každý repozitár dostane jeden zástupný certifikát, vytvorením 50 alebo viacerých repozitárov pod jednou doménou za týždeň sa tento strop dosiahne. Forky používajú certifikát svojho rodiča a kvótu nevyužívajú.

## Súvisiace

- [Sieť](/sk/docs/networking)
- [Limity a kvóty](/sk/docs/limits)
