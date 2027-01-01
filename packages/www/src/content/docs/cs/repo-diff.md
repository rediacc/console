---
title: "rdc repo diff"
description: "Zobrazí rozdíl mezi dvěma forkovanými repozitáři po souborech ve stylu gitu, bez ručního připojování a procházení obou stromů."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: cs
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` vypíše soubory, které se liší mezi dvěma příbuznými repozitáři: forkem a jeho původním repozitářem nebo kterýmikoli dvěma repozitáři forkovanými ze společného předka. Příkaz jen čte. Běží na stroji a jeho náročnost závisí na množství změněných dat, ne na velikosti repozitáře, takže repozitář o velikosti 1 GB i 100 GB se stejnými úpravami zabere stejný čas.

## Kdy ho použít

- Zjistit, které soubory změnil AI agent ve forku produkce, než změnu sloučíte zpět.
- Po obnovení ověřit, že se vrátila očekávaná sada souborů a nic jiného se nezměnilo.
- Zkontrolovat, jak moc se dlouho existující fork rozešel.

Obě strany musí mít společného předka, takže nepříbuzné repozitáře porovnat nelze.

## Spuštění porovnání

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Poziční odkaz je cíl (nová strana). `--base` je stará strana a ve výchozím stavu je to původní repozitář zaznamenaný v místní konfiguraci.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` znamená přidaný, `M` upravený, `D` odstraněný a `R` přejmenovaný.

## Volby

| Volba | Popis |
|---|---|
| `--base <ref>` | Repozitář, se kterým se porovnává |
| `--name-only` | Jedna cesta na řádek, bez písmene stavu |
| `--stat` | Změny bajtů a bloků po souborech a celkový součet |
| `--content [path]` | Sjednocený diff jednoho textového souboru. U binárních souborů vypíše `Binary files differ` |
| `--fast` | Přeskočí potvrzení obsahu. Je rychlejší, ale soubor může být chybně uveden jako upravený |
| `-o json` | Strukturovaný výstup pro skripty a agenty |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## Výstup JSON

Výsledek je v poli `data` standardní obálky ([Referenční popis výstupu JSON](/cs/docs/ai-agents-json-output)): počty `added`, `modified`, `deleted` a `renamed`, `total_bytes_changed` a pole `entries`. Průběh se vypisuje na stderr, takže stdout zůstává čistý pro `jq`.

| Pole položky | Popis |
|---|---|
| `status` | `A`, `M`, `D` nebo `R` |
| `path`, `old_path` | Cesta na cílové straně. `old_path` se objevuje u přejmenování |
| `type` | `file`, `dir`, `symlink` nebo `other` |
| `old_size`, `size` | Velikost v bajtech na každé straně |
| `bytes_changed`, `blocks_changed` | Množství změněných dat zaokrouhlené nahoru na celé bloky |
| `content_changed` | Zda se změnil obsah, nejen metadata |
| `mode_changed`, `uid_changed`, `gid_changed` | Změny metadat; pokud platí, je uvedena i stará a nová hodnota |
| `old_target`, `new_target` | Cíle symbolických odkazů u změněných odkazů |

## Omezení

- Přejmenování se rozpozná, jen když si soubor zachová identitu. Odstranění a nové vytvoření se zobrazí jako odstranění a přidání.
- `--content` pracuje jen s textovými soubory.
- Silně fragmentovaný souborový systém běh prodlužuje, i když se změnilo jen málo bajtů.

## Související

- [Větvení jako v Gitu](/cs/docs/repo-branching)
- [Repozitáře](/cs/docs/repositories)
- [Git diff pro šifrované obrazy disků](/cs/blog/git-diff-for-encrypted-disk-images)
