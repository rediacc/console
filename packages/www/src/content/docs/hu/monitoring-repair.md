---
title: "Megfigyelés: javítás"
description: "A gépek és adattárak állapotával kapcsolatos hibák biztonságos javítása, karbantartási ablak beállítása és az ACME-kihívások ütközésének megszüntetése."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: hu
sourceHash: "c839e2225723c3cc"
---

# Megfigyelés: javítás

Az `rdc machine health` csak jelent. Az `rdc machine repair` elvégzi a biztonságosan javítható problémák javítását, majd újra ellenőrzi a gépet. Minden javítás előbb megerősíti, hogy a probléma még fennáll, ezért a második futtatás már nem talál tennivalót.

## Javítás futtatása

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Futtassa `--dry-run` kapcsolóval, hogy lássa, mi futna le.
2. Futtassa a kapcsoló nélkül az alapértelmezetten engedélyezett javítások elvégzéséhez.
3. A végén olvassa el az újraellenőrzés eredményét. A kilépési kód `0`, ha nem maradt semmi, `1`, ha figyelmeztetések vagy csak az üzemeltető által elvégezhető tételek maradtak, és `2`, ha hiba vagy kritikus probléma maradt, vagy egy javítás sikertelen volt. A repair soha nem lép ki `3` kóddal.

Minden művelet bekerül a gép naplójába a `rediacc-repair` címkével, és szerepel az `--output json` kimenet `actions` tömbjében.

## Javítási osztályok

| Osztály | Viselkedés |
|---|---|
| `auto-safe` | Alapértelmezés szerint lefut |
| `auto-with-backup` | Csak `--with-backup` kapcsolóval fut le, sikeres pillanatkép után; sikertelen pillanatkép esetén a javítás elmarad |
| `operator-only` | Soha nem fut le. A parancs kiírja, mit kell kézzel futtatni |

Minden, ami nevesített adatot töröl vagy pénzbe kerül, `operator-only`.

| Probléma | Javítás |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, majd a leállított konténerek, a gazdátlan kötetek és a nem használt lemezképek törlése |
| `container.unhealthy`, `container.restart-loop` | A konténer újraindítása |
| Egy Rediacc-szolgáltatás még egy lecserélt verziót futtat (a kód vége `.binary.replaced`) | Az érintett adattár-szolgáltatások újraindítása (csak karbantartási ablakban) |
| `cert.expiry.near` | A proxy újraindítása, hogy újrapróbálja a megújítást |
| `acme.challenge.cname-shared` | ACME-horgonyrekord hozzáadása (lásd alább) |
| `repo.health.warning`, `repo.health.error` | Az adattár `repair()` függvényének futtatása |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Futtatandó parancsként íródik ki |

A javítás nélküli problémákat, például a SMART-hibákat, a hőmérsékletet, a memóriát és a sikertelen mentésellenőrzést a rendszer csak jelenti. A törlés soha nem érinti a hubfelhasználók saját mappáit.

## Karbantartási ablak

Egyes javítások csak a gép karbantartási ablakában futnak le, amelyet UTC szerint `HH:MM-HH:MM` alakban kell megadni (átnyúlhat éjfélen). Ablak nélküli gép ezeket soha nem futtatja magától.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

A `--window-override` kézzel futtatja a csak ablakban futó javításokat.

## Adattár javítása

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

A parancs a Rediaccfile-ban deklarált `repair()` függvényeket futtatja ([Szolgáltatások](/hu/docs/services)), ugyanazokkal az osztályokkal. A deklaráció nélküli `repair()` `operator-only`, és csak rákérdezés után vagy `--yes` kapcsolóval fut le. Utána a parancs újra ellenőrzi az állapotot, és a kilépési kód a végső szintet követi: `0` rendben vagy nincs ellenőrzés, `1` figyelmeztetés, `2` hiba vagy sikertelen javítás.

## ACME-kihívások ütközése

Ha egy helyettesítő (wildcard) DNS-rekord CNAME, akkor minden `_acme-challenge.<host>` név követi, ezért a tanúsítványmegújítások ütköznek. A javítás minden ütköző névhez egy `rediacc-acme-anchor` értékű TXT-rekordot ad a proxy Cloudflare-tokenjével, majd újraindítja a proxyt. A meglévő rekordok soha nem változnak. A javítás az `rdc machine infra push` közben is lefut.

Szándékos delegálás esetén, például ha az `_acme-challenge.mail.example.com` egy másik zónára mutat, vegye fel a tanúsítványnevet a proxy `config.env` fájljában az `ACME_DELEGATED_NAMES` listára. A listán szereplő nevek soha nem kapnak horgonyrekordot, és a jelentésben sem szerepelnek. Használható Cloudflare-token nélkül a delegálás `operator-only` problémaként marad. Ha az ellenőrzés nem tud feloldani egy nevet, `acme.challenge.unknown` figyelmeztetést ad.

## Kapcsolódó oldalak

- [Megfigyelés](/hu/docs/monitoring)
- [Szolgáltatások](/hu/docs/services)
- [Adattárak](/hu/docs/repositories)
