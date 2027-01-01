---
title: "Biztonsági mentések ellenőrzése és javítása"
description: "Ellenőrizze, hogy a pillanatképek visszaállíthatók, igazolja a lemezkulcsot, javítsa a sérült darabokat, mentse a megmaradt adatot, és értelmezze a hibariasztásokat."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: hu
sourceHash: "c85e91efbd4a61a6"
---

# Biztonsági mentések ellenőrzése és javítása

A feltöltött pillanatkép még nem feltétlenül visszaállítható pillanatkép. Minden pillanatképnek van ellenőrzési állapota, amelyet az alábbi ellenőrzések léptetnek.

| Állapot | Ki állítja be | Mit igazol |
|-------|--------|--------|
| `unverified` | Minden új pillanatkép | Még semmit |
| `verified` | A futás utáni szúrópróba, a `--deep`, vagy egy hibátlan `--store` menet | A horgony vagy a tárolt darabok egyeznek a hash-eikkel |
| `proven` | `rdc backup check` vagy `--restore-test` | A lemezkulcs valódi tartalmat nyit meg |
| `failed` | Bármely problémát találó ellenőrzés | Nem szabad rá számítani |

A `failed` pillanatkép mindaddig hibás marad, amíg egy ugyanazokat az adatokat olvasó ellenőrzés sikeresen le nem fut. A megőrzés ezenfelül minden folyamból megtartja a legújabb `verified` és a legújabb `proven` pillanatképet, és egyik törlése sem engedélyezett.

## Ellenőrzés futtatása

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- A `--deep` minden cella hash-ét újraszámítja a gépen.
- A `--store` esetén a kiszolgáló minden tárolt darab hash-ét újraszámítja, és megnevezi a hiányzó vagy sérült darabokat. Ez az adattárra a forkjaival és a más gépeken lévő másolataival együtt kiterjed, mert közös darabjaik vannak.
- A `--restore-test` a horgony pillanatképét a mentési tárból eldobható néven visszaállítja, összehasonlítja, majd törli a másolatot. A `--restore-to <machine>` máshol futtatja, ha a forráson nincs elég szabad hely.
- Az `rdc backup check` az adott adattárnak a saját gépén készült legújabb pillanatképét veszi, a lemezkulcs segítségével megnyitja a fájllistáját, és egy fájlt ideiglenes könyvtárba állít vissza. Forkot `name:tag` alakban ellenőrizhet. A `--path <file>` választja ki a fájlt. A tárolt fájllista nélküli pillanatkép nem `proven`.

Az első három nem kombinálható. Az ütemezett egységeknél nincs lemezkulcs, ezért a `check` és a `--restore-test` a CLI-ből fut. Ésszerű ütem a havonta futtatott `check` és a negyedévente futtatott `--restore-test`.

## Ütemezett ellenőrzés

Az `rdc backup schedule` minden futás után véletlenszerű cellák szúrópróbáját adja hozzá, valamint egy napi időzítőt, amely futásonként egy adattárat teljesen ellenőriz, sorban végigmenve mindegyiken. Ezt a stratégia `verify` blokkja hangolja.

## A visszaállítás igazolása minden gépen

Amelyik gépen még nem ment végig egy teljes mentés és visszaállítás, annak nincs biztos mentése.

1. Futtassa az `rdc backup snapshot my-app` parancsot.
2. Ellenőrizze az `rdc backup manifests my-app -o json` paranccsal.
3. Futtassa az `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>` parancsot.
4. Hasonlítsa össze a másolatot, majd futtassa az `rdc repo delete my-app-drill --yes` parancsot.

Az éles adattár érintetlen marad. Minden korábbi mentési megoldást tartson üzemben, amíg ez sikerrel le nem futott.

## Javítás és adatmentés

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

A `repair` hatására a kiszolgáló minden sérült objektumot újraolvas, csak akkor törli, ha még mindig hibás, és a cellát újra feltölti a gép horgonyából. Nem fut le, amíg egy mentés foglalja a leszármazási vonalat, az érintett pillanatképeket `failed` állapotúra állítja, és nem nulla kóddal lép ki, ha a horgonyból hiányzik egy darab. A `--dry-run` semmit sem változtat.

A `--salvage` a nem javítható pillanatképekhez való. Csak új néven állít vissza, a hibás cellákat lyukként írja ki, bájttartomány szerint felsorolja őket, és nem nulla kóddal, `restored-damaged` jelzéssel lép ki. Az adattár titkosítási fejlécében lévő lyuk miatt a lemezkép nem nyitható meg, de a hibás cellától távol eső egyetlen fájl a `--path` kapcsolóval még visszaállítható.

## A fájllisták kulcsai

A pillanatképek fájllistái egy nyilvános kulccsal vannak lezárva, amelyet a CLI az ütemezés telepítésekor helyez el. Az `rdc backup toc-key sync my-app --dry-run` ellenőrzi, a `--replace` pedig lecseréli, ha eltérő. A fájllista nélküli pillanatkép egészben akkor is visszaállítható.

## Hibariasztások

A sikertelen pillanatkép vagy ellenőrzés, illetve a jelentést már nem küldő folyam előfizetésenként egy napi összefoglaló e-mailben jut el a fiókhoz; ezt a portál Értesítési beállítások oldalán lévő, a mentések állapotára vonatkozó beállítás szabályozza. Az `rdc machine health` megmutatja a sikertelen ellenőrzést, és nem nulla kóddal lép ki. A célok saját riasztásokat is adnak, lásd [Kritikus szintű biztonsági mentések](/hu/docs/backup-restore-critical).

## Kapcsolódó oldalak

- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Mentési pillanatképek](/hu/docs/backup-restore-snapshots)
