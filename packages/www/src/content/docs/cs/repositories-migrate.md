---
title: "Migrace repozitáře"
description: "Přesuňte repozitář na jiný stroj s krátkou odstávkou a ukliďte pozůstatky po neúspěšných operacích."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: cs
sourceHash: "43077971f9f377e3"
---

# Migrace repozitáře

`rdc repo migrate` přesune repozitář z jednoho stroje na druhý. První kopie vzniká, zatímco aplikace běží. Potom se aplikace zastaví, přenesou se změny od první kopie a aplikace se spustí na novém stroji. Odstávku tvoří vypnutí aplikace, tato poslední kopie a start na novém stroji a obvykle trvá od několika sekund do několika minut.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Jak migrace probíhá

1. **Předběžné kopírování.** Data se přenášejí, zatímco repozitář dál běží na zdroji.
2. **Přepnutí.** Repozitář se na zdroji zastaví, závěrečný průchod dosynchronizuje zbývající změny a repozitář se spustí na cíli.
3. **Přesměrování.** Směrování ukáže na nový stroj a aktualizuje se DNS, pokud není zadáno `--skip-dns`.

Ve výchozím nastavení se po úspěšném přesunu zdrojové obrazy odstraní. Chcete-li je ponechat, předejte `--keep-source`.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Volby

| Volba | Popis |
|---|---|
| `--to <place>` | Cílový stroj nebo cluster |
| `--provision <provider>` | Nejprve zřídí cíl u poskytovatele cloudu, například `hetzner` nebo `linode` |
| `--checkpoint` | Zatím se nepřijímá. Aplikace se na cíli spustí načisto ze svého disku |
| `--bwlimit <limit>` | Omezení přenosové rychlosti, například `12.5M`, `12Mi` nebo `100Mbps` |
| `--skip-dns` | DNS záznamy zůstanou beze změny |
| `--keep-source` | Po úspěšném přesunu ponechá zdrojové obrazy |
| `--delta-base <guid>`, `--strategy <strategy>` | Pokročilé řízení delty při přepnutí. Viz [delta přenos](/cs/docs/repo-branching-delta) |

## Push, nebo migrace

| | `repo push` | `repo migrate` |
|---|---|---|
| Operace | Kopie | Přesun |
| Zdroj poté | Beze změny | Odstraněn, není-li `--keep-source` |
| Odstávka | Žádná | Krátké přepnutí |
| Aktualizace DNS | Ne | Ano, není-li `--skip-dns` |
| Typické použití | Záloha, klon pro testovací prostředí | Výměna stroje |

## Úklid pozůstatků

Po odstranění repozitářů nebo zotavení z neúspěšných operací mohou zůstat osiřelé adresáře pro připojení a soubory zámků. Nejprve si je zobrazte, pak je odstraňte:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Odstraňují se jen zdroje, ke kterým neexistuje odpovídající obraz repozitáře, a neprázdné adresáře pro připojení se neodstraňují nikdy. Všechny volby popisuje stránka [Pročištění](/cs/docs/pruning).

## Související

- [Repozitáře](/cs/docs/repositories)
- [Tutoriál živé migrace](/cs/docs/tutorial-live-migration)
- [Průvodce migrací](/cs/docs/migration)
