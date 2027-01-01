---
title: "Licencmegújítás a gépeken"
description: "Hogyan újítják meg a gépek a saját licencüket a felügyelet nélküli mentésekhez, és hogyan kell értelmezni egy letiltott mentést."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: hu
sourceHash: "eae778938efb6be3"
---

# Licencmegújítás a gépeken

Az ütemezett biztonsági mentések felügyelet nélkül futnak, és le nem járt licenc kell hozzájuk. A fork licence legfeljebb 7 napig érvényes, a gépeken pedig nincsenek fiókhoz tartozó hitelesítő adatok. Ezt az önmegújítás oldja meg: a gép a saját telepített licence alapján újít, token és bejelentkezés nélkül.

## Hogyan működik a megújítás

Minden licenc rögzíti az azt aláíró fiókkiszolgáló címét. A gép bemutatja a telepített licencét annak a kiszolgálónak, amely ellenőrzi a saját aláírását, és új érvényességű, friss licencet ad vissza. A gép telepíti és újra ellenőrzi. A két fiókkiszolgálóhoz tartozó gép mindkettőnél megújít. Virtuális gép áthelyezése után a megújítás a licencet újra a géphez is köti.

Minden ütemezett mentés először megpróbál megújítani. A kísérlet sikere nem feltétel, ezért az elutasítás, a hálózati hiba vagy egy régebbi Rediacc-ügynök soha nem akadályozza magát a mentést. A licencek kézzel is frissíthetők a munkaállomásról:

```bash
rdc plan refresh -m <machine>
```

Bejelentkezve a parancs újra lekéri a gép licenceit a fiókból. Bejelentkezés nélkül a gép maga újítja meg a saját esedékes licenceit, ahogy mentés előtt is.

Egyetlen lejárt adattár nem akadályozza a többit ugyanazon a gépen.

## Miért utasíthatja el a kiszolgáló a megújítást

| Ok | Megoldás |
|---|---|
| Az előfizetés megszűnt, fel van függesztve, vagy túl van a türelmi időn | Rendezze a számlázást. A megújítás folytatódik, amint az előfizetés aktív |
| A delegációs tanúsítvány lejárt vagy visszavonták | Újítsa meg a tanúsítványt a helyszíni (on-premise) kiszolgálón |
| A gép már nem egyezik, és a 40 napos türelmi idő letelt | Adja ki újra a jelenlegi gépről |

A megújítást a kiszolgáló soha nem utasítja el a gépek száma miatt, sem azért, mert egy gépet eltávolítottak.

Az elutasított megújítás érintetlenül hagyja a telepített licencet, és a gép a végleges lejáratig azzal működik tovább.

## A letiltott mentés értelmezése

Ha a licencelés elutasít egy mentést, a gép ezt feljegyzi. Ellenőrzés:

```bash
rdc machine status <machine> --licenses
```

A `backups` oszlopban `BLOCKED` és az ok olvasható, ugyanez a szöveg pedig hibaként a táblázat alatt is megjelenik. A `renewed` oszlop az utolsó felügyelet nélküli megújítás eredményét mutatja, a kiszolgáló elutasítási kódjával együtt, amely megkülönbözteti a számlázási problémát a tanúsítványproblémától. A sikeres megújítás vagy az ellenőrzésen átmenő mentés törli a jelzést. Semmit nem kell nyugtázni.

## Kapcsolódó oldalak

- [Mi kell az egyes műveletekhez](/hu/docs/subscription-licensing-operations)
- [Gépek és fürtök](/hu/docs/subscription-licensing-slots)
- [Licenclánc és delegáció](/hu/docs/license-chain)
