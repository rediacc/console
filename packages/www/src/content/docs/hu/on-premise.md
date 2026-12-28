---
title: "Helyszíni telepítés"
description: "Telepítse a Rediacc fiókkiszolgálót egy saját irányítás alatt álló gépre egyetlen paranccsal, és tartsa naprakészen."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: hu
sourceHash: "1dd0a3795414c4d9"
---

# Helyszíni telepítés

A Rediacc a fiókkiszolgálót, a webes portált és a CLI terjesztését az ügyfél által irányított infrastruktúrán is futtathatja. Az `rdc server install` a teljes feladatot elvégzi egy SSH-n elérhető gépen: gépellenőrzés, a Rediacc-ügynök beállítása, DNS, TLS, kulcsgenerálás, licencelés, indítás és a tulajdonosi fiók. Ehhez regisztrált fiók kell (`rdc auth login`). A kiszolgáló ezután a csomag korlátain belül maga kezeli a licenceit.

Minden értékhez tartozik egy kapcsoló. Terminálon a hiányzó értéket a parancs megkérdezi. A `--yes` kapcsolóval semmit nem kérdez, a hiányzó értéket pedig elutasítja. Minden lépést rögzít, így az újrafuttatás kihagyja a már elvégzetteket.

## Telepítés

A gépnek már léteznie kell: kiszolgáló egy adatközpontban vagy eszköz a helyi hálózaton. A felhős virtuális gépeket előbb az `rdc machine provision` hozza létre.

1. Telepítsen egy már konfigurált gépre, vagy regisztráljon egy újat cím alapján:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   A `--port` és a `--name` az SSH-portot és a regisztrált gépnevet állítja be.

2. Hozza létre a telepítés által kiírt DNS-rekordokat. A kiszolgáló domainjéhez és a mentési tár domainjéhez (`--store-domain`) tartozó A- és AAAA-rekordokat sorolja fel, és megvárja, amíg mindkettő feloldódik. Egyetlen zónába sem ír rekordot. A `--no-dns-wait` kiírja őket, és folytatja, ami helyi hálózati névnél megfelelő.

3. Válasszon TLS-módszert a `--tls` kapcsolóval:

   | Módszer | Amire szüksége van |
   |---|---|
   | `letsencrypt` | A 443-as port elérhető az internetről. A Let's Encrypt megkapja a `--cert-email` címét, de lejárati értesítést nem küld. |
   | `cloudflare` | `--cf-token`, a DNS-01 kihíváshoz |
   | `byo` | `--tls-cert` és `--tls-key`, mindkét domaint lefedő PEM-tanúsítvánnyal. A `--tls-ca` az állapotellenőrzés által használt hitelesítésszolgáltatót adja meg. |

4. Mentse el a helyreállítási csomagot. Terminálon a telepítés végén egyszer kiírja: az aláírókulcsokat és az objektumtár hitelesítő adatait. Soha nem kerül naplóba, és nem része az `--output json` kimenetnek. Bármikor újra kiírathatja:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   Az `--out` csak a tulajdonos által elérhető jogosultságokkal írja ki a fájlt. Enélkül a csomag a szabványos kimenetre kerül. A `--bws-project <id>` a kulcsokat egy Bitwarden Secrets Manager projektbe is átmásolja. Enélkül a kulcsok csak a helyreállítási csomagban hagyják el a gépet.

A kiszolgáló lemezképe alapértelmezés szerint `ghcr.io/rediacc/server:latest`. Az `--image` másik hivatkozást választ, az `--image-file` egy `docker save` tar fájlt szállít, a `--local-image` pedig az `--image` lemezképet menti a helyi Dockerből, és elküldi. Az utóbbi kettőnél a gépnek nem kell elérnie a registryt.

## Állapot ellenőrzése

```bash
rdc server status accounts.example.com
```

Az állapot mutatja a működőképességet, a szintet, a tanúsítványt és a lemezképet. Ha az eszközön nincs telepítési bejegyzés a domainhez, a `--machine` és a `--repo` adja meg a célt.

## Passkey-k és konfigurációtár


A [konfigurációtárhoz](/hu/docs/config-storage) passkey-k kellenek, a böngésző pedig a passkey-t a portál domainjéhez köti. A kiszolgáló mindkét értéket a nyilvános címéből veszi, így a `--domain` kapcsolóval végzett telepítéshez nem kell további beállítás. A kiszolgáló `secrets.env` fájljának két változója felülírhatja őket:

| Változó | Érték |
|---|---|
| `WEBAUTHN_ORIGIN` | Az a cím, amelyen a portált megnyitják, például `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | A domain, amelyhez a passkey-k kötődnek: az adott cím gazdagépe vagy annak szülődomainje |

A kiszolgáló nem indul el olyan felülírással, amely nem működhet, és a napló megnevezi a javítandó értéket. IP-címen vagy sima HTTP-n a böngészők nem kínálnak passkey-t. A kiszolgáló ekkor konfigurációtár nélkül fut, és naplózza az okát.

A domain későbbi módosítása a meglévő passkey-ket használhatatlanná teszi. A tagok ekkor a helyreállítási készletükkel jelentkeznek be újra a konfigurációtárba, és új passkey-t adnak hozzá.

## Frissítés

| Összetevő | Parancs |
|---|---|
| CLI | `rdc update` |
| A Rediacc-ügynök a gépen | `rdc machine setup <machine>` |
| A kiszolgáló lemezképe és sablonja | `rdc server upgrade <domain>` |

Az `rdc server upgrade` visszagörgetési pontként forkolja az adattárat, elhelyezi az új lemezképet, újra alkalmazza a sablont, ha a beépített újabb, majd újraindít. A telepítéshez hasonlóan elfogadja az `--image`, az `--image-file` és a `--local-image` kapcsolót.

## Távoli MCP-végpont


A kiszolgáló a [távoli MCP-végpontot](/hu/docs/ai-agents-mcp-remote) is kiszolgálja az `/mcp` alatt, így az ügynök a kiszolgáló saját domainjén lévő `/mcp/g/<grantId>` címre kapcsolódik egy `mcp.<region>.rediacc.cloud` cím helyett. Ugyanaz a kezelő fut itt, mint a felhőben, a kiszolgáló saját adatbázisa felett, ugyanazokkal a korlátokkal: engedélyenként percenként 60 hívás és egyszerre 5 folyamatban lévő hívás.

Az eszközhívások a szervezet saját irányítása alatt álló démonon futnak, amelyet az `rdc serve --mode daemon` paranccsal indítanak, és amelynek `REDIACC_TOKEN` változója egy tulajdonos vagy adminisztrátor által készített, `proxy:exec` és `audit:write` hatókörű token (lásd: [Proxy és végrehajtó](/hu/docs/proxy-and-executor)). A kiszolgáló az `EXECUTOR_URL` beállításán keresztül éri el, vagy, ha egy telepítés több szervezetet szolgál ki, a szervezetnél tárolt végrehajtó-URL-en keresztül. Az URL csak HTTPS lehet, vagy visszacsatolási címre mutató HTTP, a tárolt CA-tanúsítvány pedig a démon tanúsítványát rögzíti. A használható démon nélküli szervezet `EXECUTOR_NOT_MAPPED` vagy `EXECUTOR_ENDPOINT_REFUSED` hibát kap, nem pedig egy másik szervezet démonját. A parancshoz szükséges licencet a hívó személy nevében adja ki a rendszer.

Különbségek a felhőhöz képest:

- Nincs Cloudflare az útvonalon. A felhőben Worker-titokként tárolt titkok a kiszolgáló gazdagépén környezeti változók vagy konfiguráció, így a gazdagéphez való hozzáférés veszi át a Worker-titok határát.
- A két kérés-aláíró kulcs folyamatonként véletlenszerű. Az újraindításkor folyamatban lévő bejelentkezést vagy megerősítést újra kéri a rendszer.
- A metaadat-dokumentummal regisztráló OAuth-klienseknél a kiszolgálónak le kell töltenie azt, ezért internet-hozzáférés nélküli gazdagép nem tudja regisztrálni őket. Az ügynök bearer tokenje továbbra is működik.

## Kapcsolódó oldalak

- [Helyszíni licencelés](/hu/docs/on-premise-licensing): delegációs tanúsítványok és megújítás
- [Helyszíni telepítés offline és CLI](/hu/docs/on-premise-offline): elszigetelt telepítések és a CLI a kiszolgálóról
- [Licenclánc és delegáció](/hu/docs/license-chain)
- [Kiadási csatornák](/hu/docs/release-channels)
