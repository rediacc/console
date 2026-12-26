---
title: "Ověření a oprava záloh"
description: "Zkontrolujte, že snímky lze obnovit, ověřte klíč disku, opravte poškozené bloky, zachraňte, co zbylo, a čtěte upozornění na selhání."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: cs
sourceHash: "c85e91efbd4a61a6"
---

# Ověření a oprava záloh

Nahraný snímek ještě není snímek, který jde obnovit. Každý snímek má stav ověření a níže uvedené kontroly ho mění.

| Stav | Nastavuje | Co dokazuje |
|-------|--------|--------|
| `unverified` | Každý nový snímek | Zatím nic |
| `verified` | Namátková kontrola po běhu, `--deep` nebo čistý průchod `--store` | Bloky kotvy nebo uložené bloky odpovídají svým hashům |
| `proven` | `rdc backup check` nebo `--restore-test` | Klíč disku otevře skutečný obsah |
| `failed` | Kterákoli kontrola, která našla problém | Nelze se na něj spolehnout |

Snímek ve stavu `failed` v něm zůstane, dokud neprojde kontrola, která přečetla tatáž data. Pravidla uchovávání také ponechávají nejnovější snímek `verified` a nejnovější snímek `proven` z každého proudu a odstranění kteréhokoli z nich je odmítnuto.

## Spuštění kontroly

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` znovu spočítá hash každé buňky na stroji.
- `--store` nechá server znovu spočítat hash každého uloženého bloku a vyjmenovat všechny chybějící nebo poškozené. Zahrnuje repozitář s jeho forky a jeho kopie na jiných strojích, protože sdílejí bloky.
- `--restore-test` obnoví z úložiště snímek kotvy pod dočasným názvem, porovná ho a kopii odstraní. Pokud na zdroji není dost volného místa, `--restore-to <machine>` provede test jinde.
- `rdc backup check` vezme nejnovější snímek tohoto repozitáře, který pochází z jeho stroje, pomocí klíče disku otevře jeho výpis a obnoví jeden soubor do pracovního adresáře. Fork zkontrolujete jako `name:tag`. Soubor vyberete pomocí `--path <file>`. Snímek bez uloženého výpisu nezíská stav `proven`.

První tři nelze kombinovat. Plánované jednotky žádný klíč disku nemají, takže `check` a `--restore-test` se spouštějí z CLI. Rozumná četnost je `check` každý měsíc a `--restore-test` každé čtvrtletí.

## Plánované ověřování

`rdc backup schedule` přidává po každém běhu namátkovou kontrolu náhodných buněk a denní časovač, který při každém běhu úplně ověří jeden repozitář a postupně je vystřídá všechny. Upravuje se to v bloku `verify` strategie.

## Prokažte obnovení na každém stroji

Stroj, který nikdy neprošel celým cyklem zálohy a obnovení, zálohovaný není.

1. Spusťte `rdc backup snapshot my-app`.
2. Ověřte ho pomocí `rdc backup manifests my-app -o json`.
3. Spusťte `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Porovnejte kopii a potom spusťte `rdc repo delete my-app-drill --yes`.

Ostrý repozitář zůstane nedotčený. Jakékoli starší řešení zálohování ponechte v provozu, dokud tato zkouška neprojde.

## Oprava a záchrana

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` nechá server znovu přečíst každý poškozený objekt, odstraní ho jen tehdy, když je stále chybný, a znovu nahraje buňku z kotvy na stroji. Odmítne běžet, dokud v linii repozitáře běží záloha, dotčené snímky označí jako `failed` a skončí s nenulovým kódem, když v kotvě blok chybí. `--dry-run` nic nemění.

`--salvage` je určen pro snímky, které nelze opravit. Obnovuje jen pod novým názvem, vadné buňky zapíše jako díry, vypíše je po rozsazích bajtů a skončí s nenulovým kódem a stavem `restored-damaged`. Díra v šifrovací hlavičce repozitáře způsobí, že obraz nelze otevřít, ale jednotlivý soubor, který neleží ve vadné buňce, lze pomocí `--path` stále obnovit.

## Klíče výpisů

Výpisy snímků jsou zapečetěné veřejným klíčem, který CLI nainstaluje při nasazení plánu. `rdc backup toc-key sync my-app --dry-run` ho zkontroluje a `--replace` nahradí jiný klíč, který je na stroji. Snímek bez výpisu lze stále obnovit celý.

## Upozornění na selhání

Neúspěšný snímek nebo ověření, stejně jako proud, který se přestal hlásit, se k účtu dostanou v jednom denním souhrnném e-mailu za každé předplatné. Řídí ho předvolba Upozornění na stav záloh na stránce Upozornění v portálu. `rdc machine health` ukáže neúspěšné ověření a skončí s nenulovým kódem. Cíle přidávají vlastní upozornění, viz [Zálohy kritické úrovně](/cs/docs/backup-restore-critical).

## Související

- [Zálohování a obnova](/cs/docs/backup-restore)
- [Snímky záloh](/cs/docs/backup-restore-snapshots)
