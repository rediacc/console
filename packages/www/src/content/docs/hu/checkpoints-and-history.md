---
title: "Ellenőrzőpontok és előzmények"
description: "Mit ment egy ellenőrzőpont, hogyan olvashatók az előzmények és a változások, hogyan lehet egy új másolaton visszalépni, és mibe kerülnek az ellenőrzőpontok a csomagjában."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: hu
sourceHash: "895d77c23b59d58b"
---

# Ellenőrzőpontok és előzmények

Az **ellenőrzőpont** egy teljes adattár elmentett állapota: az alkalmazás, az adatbázisa és a fájljai együtt. Az `rdc repo commit` bármekkora adattárról pillanatok alatt készít ilyet, mert az ellenőrzőpont minden változatlan adaton osztozik a munkapéldánnyal. Az ellenőrzőpontok az üzemeltetőnek vagy a helyette dolgozó AI-ügynöknek olvasható előzményeket adnak, megmutatják, mi változott, és biztonságos visszautat kínálnak.

## Mi az ellenőrzőpont

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

A munkapéldánynak csatolva kell lennie, és futhat is. Az ellenőrzőpont rögzít egy üzenetet, egy szerzőt, az időpontot és a szülő ellenőrzőpontot, így az ellenőrzőpontok előzményláncot alkotnak. A munkapéldány változatlanul működik tovább. A parancs kiírja az ellenőrzőpont GUID azonosítóját, és a helyi konfigurációban feljegyzi, hol található.

Az ellenőrzőpont csak olvasható. Nem csatolható és nem indítható el, és később semmi nem módosíthatja, ezért megbízható visszatérési pont. Ha futtatni vagy szerkeszteni szeretné, vegye ki (checkout) egy új másolatba (lásd [Visszalépés](#go-back)).

## Összeomlás-konzisztens

Egy futó alkalmazás ellenőrzőpontja összeomlás-konzisztens: azt tartalmazza, ami egy hirtelen áramszünet után a lemezen maradna. A naplóval vagy előreíró naplóval rendelkező adatbázisok (PostgreSQL, MySQL, SQLite és a legtöbb más) a következő indításkor helyreállnak ebből az állapotból, ugyanúgy, mint áramszünet után. Az alkalmazás memóriájában még bent lévő írások nincsenek benne az ellenőrzőpontban. Teljesen nyugalmi állapothoz a commit előtt állítsa le az alkalmazást az `rdc repo down` paranccsal.

## Az előzmények olvasása

```bash
rdc repo log my-app:work
```

A `log` felsorolja egy munkapéldány mögötti ellenőrzőpontokat, a legfrissebbel kezdve, mindegyiknél az üzenettel, a szerzővel és az időponttal. Csak az előzménybejegyzéseket olvassa, ezért semmit nem old fel, és akárhány ellenőrzőpont esetén is gyors marad.

## Mi változott

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

A `diff` felsorolja a két összetartozó állapot között, például egy ellenőrzőpont és a munkapéldány vagy két ellenőrzőpont között hozzáadott, módosított, törölt és átnevezett fájlokat. Ehhez nem olvassa be az adattár adatait, ezért az ideje a változás méretétől függ, nem az adattár méretétől. A `--content <path>` kapcsoló egy szövegfájl soronkénti különbségét mutatja. Az összes lehetőséget az [rdc repo diff](/hu/docs/repo-diff) oldal írja le.

## Visszalépés

A visszalépés soha nem ír felül semmit. A `checkout` egy ellenőrzőpontot egy **új**, írható másolatba másol, a munkapéldány és minden ellenőrzőpont pedig változatlan marad:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Az első argumentum a munkapéldány egy ágneve (lásd [Ágnevek](#branch-names)), vagy `--from` nélkül egy ellenőrzőpont teljes GUID azonosítója, ahogyan az `rdc repo commit` és az `rdc repo log` kiírja. A `<guid>@<machine>` alakban az ellenőrzőpontot tároló gép is megadható. Indítsa el az új másolatot, ellenőrizze, majd tartsa meg vagy törölje. Ha ennek kell az éles példány helyébe lépnie, az `rdc repo promote my-app:rollback-test` teszi éles adattárrá. Az előléptetés (promote) destruktív művelet, mert lecseréli az éles példány tartalmát, ezért grand adattárat módosít, és mindig jóváhagyást kér: passkey-érintést, ha a konfiguráció a [konfigurációtárban](/hu/docs/config-storage) van.

## Egyesítés

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Az egyesítés szándékosan durva felbontású. `--resolve` nélkül a cél átveszi a teljes forrásállapotot. A `--resolve ours` vagy a `--resolve theirs` esetén az egyik oldalon módosított fájlok arról az oldalról jönnek, a mindkét oldalon módosított fájlok pedig egészben a kapcsolóban megnevezett oldalról. Nincs soronkénti egyesítés, és nincsenek ütközésjelölők. Lásd [Egyesítés és takarítás](/hu/docs/repo-branching-merge).

## Takarítás

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Semmi nem törlődik automatikusan: nincs megőrzési szabály. Egy ellenőrzőpont csak az utána megváltozott adatok miatt foglal lemezterületet, de ez összeadódik, ezért a `gc` futtatásáig a tárhelyhasználat minden ellenőrzőponttal nő. A `gc` azokat az ellenőrzőpontokat törli, amelyeket egyetlen ágnév és egyetlen `HEAD` sem ér el, és csak az `--apply` kapcsolóval. Amit egy előléptetés (promote) lecserélt, vagyis a `pre-promote-` címkéjű bejegyzéseket, nem bántja.

## Ágnevek

```bash
rdc repo branch my-app:work --branch before-migration
```

Az ágnév egy munkapéldány legutóbbi ellenőrzőpontjára mutat, így a `checkout` GUID helyett ezzel is megnevezheti. Az ágnevek, a `HEAD` és a korábbi pozíciók nyilvántartása a helyi CLI-konfigurációban van, nem a gépen, ugyanúgy, ahogy a git is elválasztja az objektumokat a referenciáktól. Ha egy ellenőrzőpontot egy másik gépre küld, az ellenőrzőpont átkerül, az ágnevei nem.

## AI-ügynököknek

Az [MCP-kiszolgáló](/hu/docs/ai-agents-mcp) ugyanezeket a műveleteket eszközként kínálja: `repo_commit`, `repo_log`, `repo_diff` és `repo_checkout`. Az ügynök egy kockázatos lépés előtt ellenőrzőpontot készíthet, megnézheti, mit változtatott a munkája, és egy új másolaton újrakezdheti egy ellenőrzőponttól, az éles rendszer érintése nélkül. Az éles adattár módosítása továbbra is tiltott, amíg egy ember nem engedélyezi; lásd [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety).

## Mibe kerül egy ellenőrzőpont

Minden ellenőrzőpont új adattár saját licenccel, és ugyanígy minden checkout is.

- **Fiókkal** (Free fiók vagy fizetős csomag) minden ellenőrzőpont és minden checkout felhasznál egy kiszolgáló-létrehozást a csomag havi keretéből. A havi létrehozások számát a [csomagok korlátai](/hu/docs/subscription-licensing) sorolják fel. Egy ellenőrzőpont pontosan egy létrehozást használ fel, a licencének későbbi megújítása pedig egyet sem.
- **Az ellenőrzőpontok nem számítanak bele az adattárkorlátba.** A korlát csak az eredeti adattárakat számolja, ezért a hosszú előzmény soha nem viszi a csomagot a korlát fölé.
- **Fiók nélkül** (Free licenc) minden ellenőrzőpont és minden checkout felhasználja a 3 ingyenes licenc egyikét, amennyit egy gép egyszerre tarthat; mindegyik 48 óráig érvényes.

A több ellenőrzőpont az egyik ok a fizetős csomagra váltásra: a nagyobb létrehozási keret fedezi a gyakori ellenőrzőpontokat, például minden ügynökfuttatás előtt egyet.

**Kapcsolódó oldalak:** [Git-szerű elágaztatás](/hu/docs/repo-branching), [rdc repo diff](/hu/docs/repo-diff), [Elágaztatás: commit és visszagörgetés](/hu/docs/tutorial-branching), [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety).
