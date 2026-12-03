---
title: "rdc repo diff"
description: "Näita git-laadset failitaseme erinevust kahe kirjutamisel kopeeriva hargnenud hoidla vahel ilma mõlemat puud käsitsi haakimata või läbi käimata."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: et
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

`rdc repo diff` loetleb failid, mis kahe seotud hoidla vahel muutusid: hargnemine ja selle lähtehoidla või mis tahes kaks hoidlat, mis jagavad kirjutamisel kopeerivat eellast. Käsk on ainult lugemiseks. See töötab masinas ja selle hind järgib muutunud plokkide arvu, mitte hoidla suurust, seega võtavad 1 GB ja 100 GB hoidla samade muudatustega sama aja.

## Millal kasutada

- Vaata, milliseid faile AI agent tootmise hargnemises puudutas, enne muudatuse tagasi liitmist.
- Pärast taastamist kinnita, et oodatud failide hulk tuli tagasi ja midagi muud ei triivinud.
- Uuri pikaealise hargnemise kogunenud lahknemist.

Mõlemal poolel peab olema ühine kirjutamisel kopeeriv eellane, seega ei saa seostamata hoidlaid võrrelda.

## Erinevuse käivitamine

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Positsiooniline viide on sihtmärk (uus pool). `--base` on vana pool ja on vaikimisi kohalikus konfiguratsioonis salvestatud lähtehoidla.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` on lisatud, `M` muudetud, `D` kustutatud ja `R` ümbernimetatud.

## Valikud

| Valik | Kirjeldus |
|---|---|
| `--base <ref>` | Hoidla, mille vastu erinevust teha |
| `--name-only` | Üks tee rea kohta, ilma olekutähe |
| `--stat` | Baidi- ja plokimuutus faili kohta, koos kogusummaga |
| `--content [path]` | Ühe tekstifaili unifitseeritud erinevus. Binaarfailid teatavad `Binary files differ` |
| `--fast` | Jäta sisu kinnitus vahele. Kiirem, kuid fail võib olla üleliia muudetuks teatatud |
| `-o json` | Struktureeritud väljund skriptidele ja agentidele |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON-väljund

Tulemus on standardümbriku väljal `data` ([JSON-väljundi viide](/et/docs/ai-agents-json-output)): loendurid `added`, `modified`, `deleted` ja `renamed`, `total_bytes_changed` ning massiiv `entries`. Edenemine läheb stderr'i, seega jääb stdout `jq` jaoks puhtaks.

| Kirje väli | Kirjeldus |
|---|---|
| `status` | `A`, `M`, `D` või `R` |
| `path`, `old_path` | Tee sihtmärgi poolel. `old_path` ilmub ümbernimetamistel |
| `type` | `file`, `dir`, `symlink` või `other` |
| `old_size`, `size` | Suurus baitides kummalgi poolel |
| `bytes_changed`, `blocks_changed` | Muutunud andmete hulk, ümardatud täisplokkideni |
| `content_changed` | Kas sisu muutus, mitte ainult metaandmed |
| `mode_changed`, `uid_changed`, `gid_changed` | Metaandmete muutused, tõesel juhul vana ja uue väärtusega |
| `old_target`, `new_target` | Sümboollingi sihtmärgid muutunud sümboollinkide jaoks |

## Piirangud

- Ümbernimetamine tuvastatakse ainult siis, kui sama fail säilitab oma identiteedi. Kustutamine ja uuesti loomine näib kustutamise pluss lisamisena.
- `--content` käsitleb ainult tekstifaile.
- Tugevasti killustunud failisüsteem pikendab käivitust ka siis, kui muutunud baite on vähe.

## Seotud

- [Git-laadne hargnemine](/et/docs/repo-branching)
- [Repositooriumid](/et/docs/repositories)
- [Git diff krüptitud kettatõmmistele](/et/blog/git-diff-for-encrypted-disk-images)
