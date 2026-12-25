---
title: Végrehajtói hozzáférés és gépbelépők
description: Hogyan érik el a gépeket az emberek és a parancsszolgáltatás, és hogyan korlátozhatók azok a címek, amelyekről az SSH-kulcsok csatlakozhatnak
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: hu
sourceHash: "2db6e84fc71217bb"
---

# Végrehajtói hozzáférés és gépbelépők

Az emberek és a parancsszolgáltatás rövid élettartamú belépőkkel érik el a gépeket, a szervezet pedig korlátozhatja, mely hálózati címekről csatlakozhatnak az egyes SSH-kulcsok. A végrehajtási modellről lásd: [Proxy és végrehajtó](/hu/docs/proxy-and-executor).

## Gépbelépők

A gépbelépő körülbelül 8 órán át érvényes SSH-tanúsítvány, amelyet a szervezet adminisztrátorainak birtokában lévő hitelesítésszolgáltató ír alá. A gépek ebben a hitelesítésszolgáltatóban bíznak, nem az egyes kulcsokban. Az eltávolított tag a belépő lejártakor, vagy a vészleállítással azonnal elveszíti a gépekhez való hozzáférést.

## Gazdagép-azonosság rögzítése

A parancsszolgáltatás csak olyan gépekhez csatlakozik, amelyeknek rögzített gazdagépkulcsa van. A megváltozott gazdagépkulcsot a rendszer elutasítja, amíg egy adminisztrátor meg nem erősíti az újat.

```bash
rdc machine scan-keys <machine>
```

A `--dry-run` rögzítés nélkül mutatja meg a vizsgálat eredményét. A webkonzol ugyanezt a lépést kínálja, és megerősítésre megmutatja az ujjlenyomatot.

## Forráscímek korlátozása

A konfiguráció `access` szakasza tartalmazza az SSH-kulcsokhoz engedélyezett IPv4- és IPv6-tartományokat, a teljes konfigurációra, kulcsonként vagy gépenként beállítva. A gép ekkor csak azokról a címekről fogad el egy kulcsot, amelyekről a végrehajtója csatlakozik.

1. Regisztráljon egy kulcsot az üzemeltetett végrehajtó tartományaival:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   A két tartományt az üzemeltetett végrehajtó kimenő forgalmában figyeltük meg, ez nem közzétett lista, ezért változhat.

2. Rendelje a kulcsot egy géphez:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   Az `--ipv4`, `--ipv6` és `--clear-ranges` kapcsolókkal módosíthatja az adott gép tartományait.

3. Tekintse meg az előnézetet, majd írja a hozzáférési sorokat a gépre:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Az érvényben lévő sorokat az `rdc machine access show <machine>` paranccsal olvashatja ki.

A `machine setup` újra alkalmazza a hozzáférési sorokat, így az újraépített gép visszakapja a korlátozásait.

## Elutasított feltöltések

| Hiba | Jelentés | Teendő |
|---|---|---|
| `ACCESS_LOCKOUT` | A feltöltés kizárná a jelenlegi SSH-munkamenetet, mert a címe kívül esik a használt kulcs tartományain. A gépre semmi nem kerül. | Adja hozzá a jelenlegi címet a tartományokhoz, vagy végezze a feltöltést egy engedélyezett címről |
| `ACCESS_FILE_CHANGED` | A fájl időközben megváltozott a gépen. Semmi nem lépett érvénybe. | Ismételje meg a feltöltést |

## Kapcsolódó oldalak

- [Proxy és végrehajtó](/hu/docs/proxy-and-executor)
- [Biztonsági modell](/hu/docs/security-model)
- [Webkonzol](/hu/docs/web-console)
