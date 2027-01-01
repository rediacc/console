---
title: "rdc repo diff"
description: "Git-stílusú, fájlszintű különbség két forkolt adattár között, csatolás és a két fa kézi bejárása nélkül."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: hu
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

Az `rdc repo diff` listázza a két rokon adattár között megváltozott fájlokat: egy fork és szülője, vagy bármely két, közös ősből forkolt adattár között. A parancs csak olvas. A gépen fut, és a költsége a megváltozott adatok mennyiségét követi, nem az adattár méretét, ezért egy 1 GB-os és egy 100 GB-os adattár azonos módosításokkal ugyanannyi ideig tart.

## Mikor használja

- Megnézheti, mely fájlokhoz nyúlt egy AI-ügynök az éles környezet forkjában, mielőtt a módosítást visszaolvasztaná.
- Visszaállítás után meggyőződhet arról, hogy a várt fájlkészlet jött vissza, és más nem tért el.
- Megvizsgálhatja egy hosszú életű fork felgyűlt eltéréseit.

A két oldalnak közös fork-őssel kell rendelkeznie, ezért nem rokon adattárak nem hasonlíthatók össze.

## Összehasonlítás futtatása

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

A pozíció szerint megadott hivatkozás a cél (az új oldal). A `--base` a régi oldal, alapértelmezés szerint a helyi konfigurációban rögzített szülő.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

Az `A` hozzáadott, az `M` módosított, a `D` törölt, az `R` átnevezett fájlt jelöl.

## Kapcsolók

| Kapcsoló | Leírás |
|---|---|
| `--base <ref>` | Az adattár, amelyhez a parancs hasonlít |
| `--name-only` | Soronként egy útvonal, állapotbetű nélkül |
| `--stat` | Bájt- és blokkváltozás fájlonként, összesítéssel |
| `--content [path]` | Egyetlen szövegfájl egyesített (unified) különbsége. Bináris fájloknál ez áll: `Binary files differ` |
| `--fast` | A tartalom megerősítésének kihagyása. Gyorsabb, de egy fájlt tévesen módosítottnak jelölhet |
| `-o json` | Strukturált kimenet szkripteknek és ügynököknek |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON-kimenet

Az eredmény a szabványos boríték `data` mezőjében van ([JSON-kimenet referencia](/hu/docs/ai-agents-json-output)): az `added`, `modified`, `deleted` és `renamed` darabszámok, a `total_bytes_changed` érték és egy `entries` tömb. A folyamatjelzés a stderr-re megy, így a stdout tiszta marad a `jq` számára.

| Bejegyzés mezője | Leírás |
|---|---|
| `status` | `A`, `M`, `D` vagy `R` |
| `path`, `old_path` | Útvonal a cél oldalon. Az `old_path` átnevezéskor jelenik meg |
| `type` | `file`, `dir`, `symlink` vagy `other` |
| `old_size`, `size` | Méret bájtban az egyes oldalakon |
| `bytes_changed`, `blocks_changed` | A megváltozott adatok mennyisége, egész blokkokra felfelé kerekítve |
| `content_changed` | Megváltozott-e a tartalom, nem csak a metaadat |
| `mode_changed`, `uid_changed`, `gid_changed` | Metaadat-változások; ha igaz, mellettük a régi és az új érték |
| `old_target`, `new_target` | Szimbolikus linkek célja, megváltozott linkeknél |

## Korlátozások

- Az átnevezés csak akkor észlelhető, ha ugyanaz a fájl megőrzi az identitását. A törlés és újralétrehozás törlésként és hozzáadásként jelenik meg.
- A `--content` csak szövegfájlokat kezel.
- Az erősen töredezett fájlrendszer meghosszabbítja a futást akkor is, ha kevés bájt változott.

## Kapcsolódó oldalak

- [Git-szerű elágaztatás](/hu/docs/repo-branching)
- [Adattárak](/hu/docs/repositories)
- [Git diff titkosított lemezképekhez](/hu/blog/git-diff-for-encrypted-disk-images)
