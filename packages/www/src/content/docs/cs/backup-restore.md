---
title: "Zálohování a obnova"
description: "Ukládejte snímky šifrovaných repozitářů do úložiště bloků, kam se nahrávají jen změněné buňky a odkud se každý snímek obnovuje přímo, nebo mějte kopii na jiném stroji."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: cs
sourceHash: "0d2da61a5cca09fd"
---

# Zálohování a obnova

Rediacc zálohuje šifrované repozitáře a obnovuje je na stejném nebo jiném stroji. Stroj opouštějí jen šifrovaná data a k obnovení je potřeba klíč disku repozitáře z konfigurace.

Existují dvě nezávislé cesty. Repozitář zálohovaný jednou cestou není zálohovaný tou druhou.

| Cesta | Příkaz | Použití |
|------|---------|-----|
| Snímky do úložiště bloků | `rdc backup snapshot` | Historie, ke které se lze vracet. Hlavní cesta |
| Kopie na jiném stroji | `rdc repo push`, `rdc repo pull` | Současný stav na hardwaru pod vaší přímou kontrolou. Bez cloudového účtu |

## Pořízení snímku

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

První běh nahraje každou zapsanou buňku. Další běhy nahrají jen buňky, které úložiště ještě nemá, a každý snímek se obnovuje přímo, bez řetězce přírůstků. Snímky vyžadují server účtů, na který stroj dosáhne, a licencovaný repozitář. Bez nich je příkaz odmítnut, a to i s `--dry-run`. Viz [Snímky](/cs/docs/backup-restore-snapshots).

## Obnovení

`rdc backup restore` udělá ze zálohy ostrý repozitář. Stejný příkaz platí pro úložiště bloků i pro kopii, kterou na stroji zanechal push.

**První pravidlo obnovy:** Nikdy nepracujte s jedinou kopií, kterou zákazník má. Nejdřív z ní udělejte další kopii a obnovujte na nové místo.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Vypište celá id snímků pomocí `rdc backup manifests my-app -o json`; tabulka ukazuje zkrácený tvar. Seznam obsahuje také snímky forků repozitáře a snímky ze strojů, na kterých byl repozitář dříve, každý se svým repozitářem a strojem.
2. Vyberte okamžik přepínačem `--at`, který přijímá id snímku nebo čas podle RFC 3339. U času se použije nejnovější snímek tohoto repozitáře z tohoto stroje z daného okamžiku nebo před ním. Pokud žádný takový není, příkaz se odmítne. Než obnovení cokoli přečte, sdělí, ze kterého repozitáře, stroje a času snímek pochází. Pokud snímek patří jinému repozitáři, například forku, nejdřív se zeptá a bez terminálu skončí.
3. Výsledek pojmenujte přepínačem `--as`. Obnovení pod novým názvem nic nepřepíše a již existující název je odmítnut.
4. Přidejte `--up`, pokud chcete repozitář po přenosu rovnou nasadit.

Než se cokoli umístí na stroj, obnovení zkusí sestavený obraz otevřít klíčem disku z konfigurace. Při neúspěchu se nic neumístí a stažená data zůstanou připravena pro další pokus. `--allow-unopenable` umístí obraz z doby před změnou klíče disku.

Tajné údaje uložené v Rediacc se s obnovením nevrátí: vynechte `--up`, nastavte je znovu pomocí `rdc repo secret set <repo> --key <KEY> --value - --current ""` a potom spusťte repozitář pomocí `rdc repo up <repo>`. Viz [Tajné údaje repozitáře](/cs/docs/repositories-secrets).

| Přepínač | Účinek |
|------|--------|
| `--from <storeId>` | Čte jen uvedené úložiště, žádné náhradní nepoužije. Viz [Cíle záloh](/cs/docs/backup-destinations) |
| `--any-stream` | S `--at` vypíše i zálohy forků a jiných strojů a zeptá se, kterou použít. Bez terminálu příkaz skončí s tímto seznamem a s id snímku přepínač potvrzuje, že je myšlen jiný repozitář |
| `--path <file-or-dir>` | Obnoví jen tuto cestu, spolu s `--at` |
| `--to <dir>` | S `--path` určuje, kam ji umístit |
| `--no-seed` | Stáhne každý blok z úložiště, čímž se prokáže, že je úložiště čitelné |
| `--salvage` | Pokračuje i přes ztracené bloky, spolu s `--as`. Viz [Ověření a oprava](/cs/docs/backup-restore-verify) |

[Úložiště konfigurací](/cs/docs/config-storage) vrátí klíč disku na nový stroj.

Zálohu lze otevřít jen klíčem disku jejího repozitáře a účet ho nikdy nemá v čitelné podobě. Klíč disku je v konfiguraci pracovní stanice, na které repozitář vznikl.

- **S úložištěm konfigurací.** Spusťte `rdc auth login`, potom `rdc vault enable`, přidejte nový stroj a obnovte. Úložiště otevře odemykací klíč nebo obnovovací kód.
- **Bez něj.** Zkopírujte konfigurační soubor staré pracovní stanice, nebo zálohu tohoto souboru, do konfiguračního adresáře a uveďte ho pomocí `--config <name>`. Když žádná kopie nezbyla, zálohy nikdo neotevře. `rdc vault enable` tomu předchází, pokud byl spuštěn před ztrátou.

## Uchovávání

Server pročišťuje snímky podle pravidel uchovávání pro každou linii repozitáře. Pravidla nastavíte pomocí `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Pravidla, náhledy a odložené odstranění popisuje stránka [Uchovávání a úložiště](/cs/docs/backup-restore-retention).

## Hostované úložiště záloh

Stránka Úložiště v portálu na adrese `/account/backup-storage` ukazuje využití hostovaných záloh vůči limitu tarifu a repozitáře, které ho využívají. Stroj s licencí Free nemá hostované zálohy. Po překročení limitu se stávající zálohy uchovají a nové nahrávání je blokováno, dokud využití neklesne nebo nepřejdete na vyšší tarif.

## V této části

- [Snímky](/cs/docs/backup-restore-snapshots): jak fungují, cena a omezení.
- [Studené snímky](/cs/docs/backup-restore-cold): běhy konzistentní z pohledu aplikace.
- [Kopie mezi stroji](/cs/docs/backup-restore-machine-copy): push, pull a migrace.
- [Uchovávání a úložiště](/cs/docs/backup-restore-retention): pravidla, odložené odstranění, využití.
- [Ověření a oprava](/cs/docs/backup-restore-verify): stupně ověření, kontrola klíče disku, záchrana dat.
- [Zálohy kritické úrovně](/cs/docs/backup-restore-critical): cíle, hooky, velikost buňky.
- [Plánované zálohy](/cs/docs/backup-restore-schedules): strategie a časovače.

## Související

- [Cíle záloh](/cs/docs/backup-destinations)
- [Stažení zálohy](/cs/docs/backup-download)
- [Pročištění](/cs/docs/pruning)
