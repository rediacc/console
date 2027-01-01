---
title: "Megújítás és audit elszigetelt hálózatban"
description: "Újítsa meg a delegációs tanúsítványt kimenő hozzáférés nélkül, észlelje a megosztott tanúsítványokat, és állítsa be az e-mailt a helyszíni kiszolgálókhoz."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: hu
sourceHash: "e0bfa479a963d287"
---

# Megújítás és audit elszigetelt hálózatban

A kimenő HTTPS-hozzáférés nélküli helyszíni telepítés egy kézzel átvitt, aláírt fájllal újítja meg a delegációs tanúsítványát.

## Tanúsítvány megújítása offline

1. A helyszíni telepítés adminisztrációs oldalán válassza a **Download renewal request** gombot. A fájl tartalmazza a helyi lánc pozícióját, és a telepítés írja alá.
2. Vigye át a fájlt egy portálhozzáféréssel rendelkező gépre USB-n vagy titkosított e-mailben.
3. A portálon a **/account/delegation-certs** oldalon válassza az **Upload renewal request** lehetőséget, és adja meg a fájlt.
4. Töltse le az új tanúsítványt, és vigye vissza a helyszíni kiszolgálóra.
5. Töltse fel a helyszíni telepítés adminisztrációs oldalán.

A felettes kiszolgáló elutasítja azt a kérelmet, amely 7 napnál régebbi, amelyet az aktív tanúsítványétól eltérő kulccsal írtak alá, vagy amelyhez nincs megújítható aktív tanúsítvány. A lánceltérés miatt elutasított kérelem észlelt elágazás (lásd alább). Az elutasított kérelem a jelenlegi tanúsítványt érintetlenül hagyja.

A telepítés a fájl átvitele közben is kiad licenceket. Az új tanúsítvány feltöltésekor a telepítés elfogadja, ha a helyi főkönyv egy ismert pontjához kapcsolódik. A helyi láncnál előrébb tartó vagy azzal ellentmondó tanúsítványt `chain-ahead` vagy `chain-fork` hibával elutasítja. Az írásokat nem kell befagyasztani.

## Elágazás észlelése
Két kiszolgáló, amely egy tanúsítványról fut, két különböző láncot épít. A megújított tanúsítvány megnevezi a kérő kiszolgáló láncpozícióját, és az a kiszolgáló, amelynek saját lánca nem egyezik ezzel a pozícióval, `chain-ahead` vagy `chain-fork` hibával elutasítja. A felettes kiszolgáló `CHAIN_FORK_DETECTED` hibával utasítja el a megújítást, ha a jelentett pozíció ellentmond egy olyan licencnek, amelyet ő maga adott ki az előfizetéshez. A helyszíni kiszolgáló által kiadott licenceket nem látja, ezért nem vesz észre minden megosztott tanúsítványt.

## Audit kérésre
A megújítások között nincs automatikus audit. Ha egy lánccal kapcsolatban kétség merül fel, a Rediacc támogatása összehasonlíthatja az ügyféltől kapott láncpozíciókat a saját nyilvántartásával. A válasz: érvényes, vagy az első sorszám, ahol a kettő eltér.

## E-mail-továbbítás

A helyszíni kiszolgáló a fiókhoz kapcsolódó e-maileket (bejelentkező linkek, jelszó-visszaállítások, biztonsági értesítések) két átvitel egyikén küldi, amelyet indításkor az `EMAIL_TRANSPORT` változóval választ ki.

| Átvitel | Beállítások |
|---|---|
| `ses` (alapértelmezett) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Bármely SMTP-kiszolgáló megfelel, például Exchange, Postfix, SendGrid vagy Mailgun. A sablonok minden átvitelnél azonosak.

## Kapcsolódó oldalak

- [Delegációs tanúsítványok](/hu/docs/license-chain-delegation)
- [Licenclánc és delegáció](/hu/docs/license-chain)
- [Helyszíni telepítés](/hu/docs/on-premise)
