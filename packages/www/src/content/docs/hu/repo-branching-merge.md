---
title: "Commitok egyesítése és takarítása"
description: "Egy fork vagy commit beolvasztása egy másikba az élő adattár módosítása nélkül, majd az elérhetetlen commitok begyűjtése és a refek ellenőrzése."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: hu
sourceHash: "825a40ffd0b50bf9"
---

# Commitok egyesítése és takarítása

Az `rdc repo merge` egy forrás commitot vagy forkot olvaszt be a célként megadott munkaforkba. Az eredmény egy másolatban készül el, és utána kerül a helyére, így a megszakadt egyesítés érintetlenül hagyja az eredeti célt. Az `rdc repo gc` és az `rdc repo admin fsck` rendben tartja a committárat. A commitok és ágak mögötti modellt lásd: [Git-szerű elágaztatás](/hu/docs/repo-branching).

## Egyesítés

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Kapcsoló | Leírás |
|---|---|
| `--from <source>` | Forrás commit vagy fork. Kötelező |
| `--force` | Előbb leállítja a csatolt vagy futó célt, majd egyesít. Nélküle az ilyen célt elutasítja |
| `--resolve <ours\|theirs>` | Fájlonkénti háromutas egyesítés. A mindkét oldalon módosított fájlok a cél verzióját tartják meg (`ours`), vagy a forrásét veszik át (`theirs`) |
| `--base <guid>` | A háromutas egyesítés közös őse. Alapértelmezése a forrás commit szülője vagy a cél aktuális commitja |

A `--resolve` nélkül az egyesítés a teljes forrás-lemezképet veszi át, így a cél a forrással lesz azonos. A `--resolve` kapcsolóval a csak az egyik oldalon módosított fájlok arról az oldalról jönnek, a mindkét oldalon módosított fájlok pedig a kapcsolót követik. Az ütköző útvonalakat jelenti:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

A feloldás teljes fájlokon történik. Nem készülnek sorszintű részletek vagy ütközésjelölők.

## Elérhetetlen commitok begyűjtése

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Egy commit akkor elérhető, ha egy ág csúcsa vagy a `HEAD` a szülőláncon keresztül hozzá vezet. A `gc` felsorolja a gépen azokat a commitokat, amelyekhez egyetlen ref sem vezet, és csak `--apply` kapcsolóval törli őket. Csatolt commitot vagy munkaforkot soha nem töröl. Az előléptetés (promote) által lecserélt adatokat sem törli: a `gc` ezeket a `pre-promote-` bejegyzéseket külön listában sorolja fel, a már nem szükséges bejegyzést pedig az `rdc repo delete <name>:pre-promote-<date>` parancs törli. A kettőspont utáni részt mindig írja ki: nélküle a név magát az alkalmazást jelenti. Ilyenkor a parancsot a rendszer elutasítja, amíg a konfiguráció tartalmazza az alkalmazás egy forkját, egyébként pedig törli az alkalmazást.

## Refek ellenőrzése

```bash
rdc repo admin fsck -m server-1
```

Az `fsck` csak olvas. Jelenti a lógó refeket (a gépen nem lévő commitra mutató ágat vagy `HEAD`-et) és az árva commitokat (amelyekhez egyetlen ref sem vezet). Az árva commitok törléséhez először nézze meg az `rdc repo gc -m server-1` parancs előnézetét, és csak utána adja hozzá az `--apply` kapcsolót.

## Kapcsolódó oldalak

- [Git-szerű elágaztatás](/hu/docs/repo-branching)
- [rdc repo diff](/hu/docs/repo-diff)
