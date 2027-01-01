---
title: "Git-szerű elágaztatás"
description: "Kezelje a forkokat git commitokként: fagyasszon egy forkot megváltoztathatatlan commitba, nevezzen el ágakat, vegyen ki commitokat írható forkokba, és járja be az előzményeket."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: hu
sourceHash: "bc3cbc366cf18cbc"
---

# Git-szerű elágaztatás

A Rediacc az azonnali forkokat git-szerű előzményekké alakítja. A **commit** egy befagyasztott, bájtról bájtra változatlan fork, amely nem csatolható. Az **ág** egy commitra mutató név. Az `rdc repo checkout` a commitot ismét írható forkká alakítja, az `rdc repo merge` pedig két előzményvonalat egyesít.

A commitokat a gép tárolja. Az ágneveket, a `HEAD`-et és a reflogot a helyi CLI-konfiguráció tárolja, ami ugyanaz a felosztás, mint amit a git az objektumok és a refek között alkalmaz.

## Mikor használja

- Fagyasszon be és nevezzen el egy megőrzésre érdemes forkot, például az éles adattár forkjában dolgozó AI-ügynök munkájának eredményét.
- Kockázatos migráció előtt hozzon létre commitot, hogy legyen megváltoztathatatlan visszagörgetési pont.
- Hasonlítson össze bármely két commitot az [`rdc repo diff`](/hu/docs/repo-diff) paranccsal.
- Egyesítsen vissza egy átnézett munkaágat az [`rdc repo merge`](/hu/docs/repo-branching-merge) paranccsal.

Eldobható másolathoz elég egy egyszerű `rdc repo fork`. A commit akkor éri meg, ha egy állapotot érdemes elnevezni vagy továbbadni.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

A forknak csatolva kell lennie. A commit rögzíti az üzenetet, a szerzőt, az időpontot és a szülőt, a munkafork pedig változatlanul működik tovább. Megváltoztathatatlan adattárból a parancs nem készít commitot: előbb vegye ki írható forkba.

## Ág

```bash
rdc repo branch my-app:work --branch staging
```

Ez csak egy nevet rögzít a helyi konfigurációban. A forknak legalább egy commitra van szüksége.

## Kivétel (checkout)

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Az első forma a teljes GUID alapján vesz ki egy commitot, amelyet az `rdc repo commit` ír ki. A rövidített GUID-ot nem találja meg. A `--from` kapcsolóval az első argumentum az adott munkaforkon lévő ágnév. A kivétel bármekkora adattárnál szinte azonnali.

## Az előzmények bejárása

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

A `log` a commit készítésekor rögzített szülőláncot olvassa a legújabbtól kezdve, és semmit sem csatol. A JSON-eredményben `success`, `start` és egy `entries` tömb szerepel. Minden bejegyzésnek van `guid`, `parent`, `immutable` mezője, és ha be van állítva, `message`, `author` és `committed_at` is.

## Megváltoztathatatlan forkok

Az `rdc repo fork --immutable` egy lépésben hoz létre befagyasztott forkot, külön commit nélkül. Hasznos olyan alapnak, amelynek két gépen azonosnak kell lennie a [delta-átvitelhez](/hu/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Korlátok

- Az ágnevek, a `HEAD` és a reflog a helyi konfigurációban vannak, nem a gépen. A commit feltöltése a commitot viszi át, az ágnevet nem.
- A commit nem csatolható. A futtatásához vagy szerkesztéséhez vegye ki.
- Az előzmény egyetlen szülőlánc. A `log` megáll annál a commitnál, amelynek a metaadatai hiányoznak a lekérdezett gépen.

## Kapcsolódó oldalak

- [Egyesítés és takarítás](/hu/docs/repo-branching-merge)
- [Delta push és pull](/hu/docs/repo-branching-delta)
- [rdc repo diff](/hu/docs/repo-diff)
- [Adattárak](/hu/docs/repositories)
- [Elágaztatás: commit és visszagörgetés](/hu/docs/tutorial-branching)
