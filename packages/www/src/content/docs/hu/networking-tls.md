---
title: "TLS-tanúsítványok"
description: "Automatikus Let's Encrypt tanúsítványok, helyettesítő karakteres tanúsítványok, a tanúsítványok exportálása egy adattárba és a kliensoldali gyorsítótár szinkronizálása."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: hu
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS-tanúsítványok

A tanúsítványok kiadása automatikus, a Let's Encrypt állítja ki őket. Cloudflare-tokennel ezek helyettesítő karakteres (wildcard) tanúsítványok, amelyek DNS-01 kihívással készülnek. Token nélkül minden cím saját tanúsítványt kap. A hitelesítő adatokat konfigurációnként egyszer kell beállítani, és minden gép ezeket használja. A megújítás a gépen történik, nagyjából 30 nappal a lejárat előtt, Önnek nincs vele teendője.

## A kiadás beállítása

1. Hozzon létre egy Cloudflare API-tokent `Zone:Zone:Read` és `Zone:DNS:Edit` jogosultsággal a védendő domainekre.
2. Tárolja el, és küldje ki a konfigurációt:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Token nélkül a HTTPS minden olyan címen működik, amely a gépre mutat, feltéve, hogy a Let's Encrypt ott eléri a 443-as portot. Helyettesítő karakteres tanúsítványok nem adhatók ki, ezért minden új cím saját tanúsítványt kér, egy fork pedig webszolgáltatásonként egyet. A Let's Encrypt [domainenként és hetente 50-et](/hu/docs/limits-networking#https-routes-and-certificates) engedélyez.

## Mit kapnak az egyes útvonalak

Tokennel:

- **Az automatikus útvonalak** adattáranként egy helyettesítő karakteres tanúsítványt használnak, például `*.marketing.server-1.example.com`, amelyet az első `rdc repo up` kér meg.
- **A forkok** a szülő helyettesítő karakteres tanúsítványát használják újra, és soha nem indítanak új kérést.
- **Az egyéni domaines útvonalak** (`rediacc.domain`) az alapdomain helyettesítő karakteres tanúsítványát használják: `*.example.com`. A gép alatti második címük a `*.server-1.example.com` tanúsítványt használja.
- **A `tls.certresolver=letsencrypt` beállítású útvonalak** az útvonal gazdagépnevéből kapnak helyettesítő karakteres neveket. Az alapdomainen kívüli gazdagépnév csak az adott névre szóló tanúsítványt kap.

## Tanúsítvány használata egy konténerben

Az a szolgáltatás, amely maga olvassa a tanúsítványfájlokat, például egy levelezőkiszolgáló, az útvonallal rendelkező konténerén a `rediacc.cert_export=true` címkével kérheti az exportálást. A gép ekkor az adott adattár Traefik szabályaiban szereplő gazdagépek tanúsítványait az adattár csatolási könyvtárába írja:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Csak az adattár saját gazdagépei exportálódnak, így egyetlen adattár sem kaphatja meg más tanúsítványát. A fájlok néhány percenként és az útvonalak változásakor frissülnek. A könyvtárat csak olvashatóan csatolja a compose-fájlból. Egy alkönyvtárban, például a `mail/` mappában lévő compose-fájl a szülőkönyvtáron keresztül éri el:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Ha a `data/tls/<domain>/` üres marad, ellenőrizze ezt a három dolgot:

1. Az útvonallal rendelkező konténeren szerepel a `rediacc.cert_export=true` címke.
2. A domain szerepel valamelyik Traefik `Host` vagy `HostSNI` szabályában, és van kiadott tanúsítványa.
3. Az export telepítve van. Az `rdc machine infra push <machine>` a proxyval együtt telepíti; ha bizonytalan, futtassa újra a parancsot.

## Kliensoldali tanúsítvány-gyorsítótár

A CLI a kiadott tanúsítványok tömörített másolatát a konfigurációban tartja, alapdomain szerint. Így több gép megoszthatja a tanúsítványokat, és offline leltárként is szolgál.

| Művelet | Parancs |
|---|---|
| Letöltés egy gépről | `rdc machine infra tls pull <machine>` |
| Küldés egy gépre | `rdc machine infra tls push <machine>` |
| Letöltés állapotellenőrzés közben | `rdc machine status <machine> --sync-certs` |
| A gyorsítótár megjelenítése | `rdc machine infra tls status` |
| Elavult bejegyzések eltávolítása | `rdc config prune --certs-only` |

Az `rdc repo up` automatikusan letölt, ha az alapdomain gyorsítótárazott másolata 6 óránál régebbi. Az `rdc machine infra push` elküldi a gyorsítótárat a gépre, és a hosszabb lejáratú tanúsítvány érvényesül. Minden letöltés törli az elavult automatikus útvonalak bejegyzéseit és a több mint 7 napja lejárt tanúsítványokat.

## Kapcsolódó oldalak

- [Hálózatkezelés](/hu/docs/networking)
- [Útválasztási címkék](/hu/docs/networking-labels)
- [DNS és portok](/hu/docs/networking-dns-ports)
- [Gép beállítása](/hu/docs/setup#infrastructure-configuration)
