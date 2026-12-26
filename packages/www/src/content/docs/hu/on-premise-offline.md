---
title: "Helyszíni telepítés offline és CLI"
description: "Telepítse a kiszolgálót hálózattól elszigetelt gépre, és telepítse, illetve frissítse a CLI-t a helyszíni kiszolgálóról."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: hu
sourceHash: "80255c0fef27d0d8"
---

# Helyszíni telepítés offline és CLI

A hálózattól elszigetelt gépek máshol elkészített, aláírt csomagból telepíthetők. Ha a kiszolgáló már fut, a CLI telepíthető róla, és beállítható, hogy onnan frissüljön. A szokásos telepítést a [Helyszíni telepítés](/hu/docs/on-premise) oldal írja le.

## Telepítés hálózattól elszigetelt gépre

1. Egy internet-hozzáféréssel rendelkező gépen készítse el a csomagot:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   A parancs kiírja az aláíró ujjlenyomatát. Ezt a csomagtól eltérő úton vigye át az elszigetelt oldalra.

2. Vigye át a csomagot arra a munkaállomásra, amelyik eléri a gépet, és indítsa el a telepítést:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   A telepítés ellenőrzi a csomagot, semmilyen külső szolgáltatást nem hív, és a licencelési lépésnél megáll. Egy tanúsítványkérelem-fájlt ír ki. Offline csak a `--tls byo` működik.

3. Egy internetkapcsolattal rendelkező gépen, amelyen be van jelentkezve, adja ki a tanúsítványt:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Futtassa újra a 2. lépés telepítését a `--cert cert.json` kapcsolóval.

A frissítés ugyanígy történik, az `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>` paranccsal.

## A CLI telepítése a kiszolgálóról

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

A szkript letölti a CLI-t a kiszolgálóról, onnan olvassa be a frissítési csatornát, és egy rá mutató alapértelmezett konfigurációt ír. Az `rdc update` ezután a kiszolgálón keres frissítést. Nem kell csatornaváltozót megadni.

Ha nincs internet-hozzáférés, adja meg a kiadások helyét is, hogy a frissítések a kiszolgálóról és ne a nyilvános CDN-ről érkezzenek:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Több kiszolgáló használata

A névvel ellátott konfigurációk elkülönítik a környezeteket. Mindegyik a saját fiókkiszolgáló-URL-jét és API-tokenjét tárolja, ezért a konfiguráció váltásával a teljes környezet is vált.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Változók

| Változó | Ki használja | Cél |
|---|---|---|
| `REDIACC_SERVER_URL` | Telepítőszkript | A fiókkiszolgáló URL-je |
| `REDIACC_RELEASES_URL` | Telepítőszkript, frissítő | A kiadások végpontja. Alapértelmezés: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Telepítőszkript | Felülírja a kiszolgálóról észlelt frissítési csatornát |
| `REDIACC_ACCOUNT_SERVER` | CLI | Felülírja a fiókkiszolgálót minden parancsnál |
| `REDIACC_UPDATE_CHANNEL` | CLI | Felülírja az `rdc update` csatornáját |

A CLI a kiszolgáló titkosítási nyilvános kulcsát, a legalacsonyabb támogatott CLI-verziót és a frissítési csatornát magától a kiszolgálótól tudja meg, ezért csak a kiszolgáló URL-je szükséges.

## Kapcsolódó oldalak

- [Helyszíni telepítés](/hu/docs/on-premise)
- [Helyszíni licencelés](/hu/docs/on-premise-licensing)
- [Kiadási csatornák](/hu/docs/release-channels)
