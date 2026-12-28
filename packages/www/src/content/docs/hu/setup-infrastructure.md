---
title: "Nyilvános forgalom beállítása"
description: "Állítsa be egy gép alapdomainjét, nyilvános címeit és TLS-kapcsolattartóját, majd töltse fel a proxykonfigurációt."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: hu
sourceHash: "3458c86c13ab5afb"
---

# Nyilvános forgalom beállítása

Annak a gépnek, amely adattárakat szolgál ki az interneten, alapdomain, nyilvános címek és TLS-kapcsolattartó kell. Ezek az infrastruktúra-beállítások a konfigurációban tárolódnak, és egyetlen feltöltés telepíti a fordított proxyt, amely a forgalmat az adattárak szolgáltatásaihoz irányítja.

## Gép beállítása

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Kapcsoló | Hatókör | Leírás |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Gép | Nyilvános IPv4-cím |
| `--public-ipv6 <ip>` | Gép | Nyilvános IPv6-cím |
| `--base-domain <domain>` | Gép | Az alkalmazások alapdomainje |
| `--cert-email <email>` | Konfiguráció | Az a cím, amelyet a Let's Encrypt a tanúsítványokhoz megkap. Lejárati értesítést nem küld |
| `--cf-dns-token <token>` | Konfiguráció | Cloudflare DNS API-token a tanúsítvány kiállításához szükséges ellenőrzéshez |
| `--tcp-ports <ports>` | Gép | További továbbítandó TCP-portok, vesszővel elválasztva (`25,143,993`) |
| `--udp-ports <ports>` | Gép | További továbbítandó UDP-portok (`53`) |

A „Gép” hatókörű kapcsolók egy gépre vonatkoznak. A „Konfiguráció” hatókörűeket (`--cert-email`, `--cf-dns-token`) egyszer kell beállítani, és a konfiguráció minden gépe ezeket használja. Proxybelépési pontok csak a beállított címcsaládokhoz jönnek létre.

Ellenőrizze az eredményt:

```bash
rdc machine infra show server-1
```

## A konfiguráció feltöltése

```bash
rdc machine infra push server-1
```

A feltöltés telepíti a megfelelő Rediacc-ügynököt, beállítja a fordított proxyt és a szolgáltatásait, és ha meg van adva DNS-token, létrehozza a géphez a Cloudflare DNS-rekordokat (`server-1.example.com` és `*.server-1.example.com`). A hiányzó rekordok létrejönnek, a megváltozott címek frissülnek, a helyes rekordok pedig változatlanok maradnak. Token nélkül a DNS-lépés figyelmeztetéssel kimarad.

Az adattárankénti helyettesítő karakteres (wildcard) rekordokat az `rdc repo up` hozza létre.

## Az eredmény ellenőrzése

1. Futtassa az `rdc machine infra show server-1` parancsot a tárolt beállítások ellenőrzéséhez.
2. Telepítsen olyan adattárat, amelynek szolgáltatásán van `rediacc.service_port` címke.
3. Nyissa meg azt az URL-t, amelyet az `rdc repo up` a telepítés végén kiír.

Az új útvonalak a telepítés után néhány másodperccel aktívvá válnak.

## Tanúsítványok megosztása gépek között

A tanúsítványok a konfigurációban vannak gyorsítótárazva. Az `rdc machine infra tls push <machine>` a gyorsítótárat egy gépre másolja, a `tls pull` letölti onnan, a `tls status` pedig felsorolja a gyorsítótárazott tételeket. A tanúsítványok folyamatáról lásd: [Hálózatkezelés](/hu/docs/networking).

## Kapcsolódó oldalak

- [Hálózatkezelés](/hu/docs/networking): címkék, útválasztás és DNS-rekordok
- [Gép beállítása](/hu/docs/setup): az alapbeállítás
- [Felhős kiszolgálók létrehozása](/hu/docs/setup-cloud-provisioning): automatikusan is beállíthatja az infrastruktúrát
