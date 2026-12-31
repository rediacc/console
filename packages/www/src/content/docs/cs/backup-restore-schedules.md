---
title: "Plánované zálohy"
description: "Definujte pojmenované zálohovací strategie, přiřaďte je strojům, nasaďte je na stroj jako plány a zálohy spouštějte, kontrolujte a rušte."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: cs
sourceHash: "936f111711ac67ed"
---

# Plánované zálohy

Strategie je pojmenovaný plán s režimem zálohy, volitelným omezením přenosové rychlosti, filtry repozitářů a pravidlem uchovávání. Strategie se přiřazují strojům a nasazení z přiřazených strategií vytvoří na stroji naplánované časovače.

Běžné nastavení je hodinová horká strategie pro každý originální repozitář a k ní týdenní studená pro repozitáře, které potřebují [snímky konzistentní z pohledu aplikace](/cs/docs/backup-restore-cold). Sdílené buňky se ukládají jen jednou.

## Definice strategie

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Volba | Účinek |
|--------|--------|
| `--destination <name>` | Označení cíle. Přidáním `--target <storeId>` vyberete úložiště, viz [Cíle záloh](/cs/docs/backup-destinations) |
| `--cron <expression>` | Plán, například `"0 2 * * *"` |
| `--mode <hot\|cold>` | Režim zálohy |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Omezení nahrávání, čtení z disku a procesoru. `none` zruší poslední dvě |
| `--include <repos>`, `--exclude <repos>` | Filtry oddělené čárkami. Nastavení jednoho zruší druhý a `none` filtr zruší |
| `--include-forks`, `--no-include-forks` | Zálohovat i forky všech repozitářů, které strategie zahrnuje. Ve výchozím nastavení vypnuto |
| `--retention <spec>` | Například `last=7,daily=7,weekly=4,monthly=6`. `none` pravidlo odstraní. Na které aplikace se vztahuje, popisuje [Určení pravidel](/cs/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Viz [Zálohy kritické úrovně](/cs/docs/backup-restore-critical) |
| `--enable`, `--disable` | Zapne nebo vypne strategii |

Neznámé názvy se při ukládání strategie odmítnou.

Strategie vypíšete a zkontrolujete pomocí `rdc backup strategy list` a `rdc backup strategy show <name>`. Odstraníte je pomocí `rdc backup strategy remove <name>`. Přidáním `--unbind` ji odeberete ze všech strojů, pomocí `--destination <name>` odstraníte jen jeden cíl.

## Originály a forky

Strategie zálohuje originály. Fork je pracovní kopie, takže jeho záloha je volitelná. Bez `--include` zahrnuje strategie všechno v datovém úložišti kromě forků zaznamenaných v konfiguraci. Repozitář, který konfigurace nezná, zůstává zahrnutý.

| Co zálohovat | Použijte |
|------------|-----|
| Jeden originál | `--include orders` |
| Jeden fork | `--include orders:test` |
| Originál a jeho forky | `--include 'orders:*'` |
| Všechny forky | `--include-forks` |

`--include` omezuje strategii na názvy, které uvádí. Chcete-li přidat jeden fork ke strategii, která zahrnuje všechno, nastavte forku cíl RPO pomocí `--repo-rpo orders:test=24h` nebo použijte druhou strategii. `--exclude orders` vynechá originál a `--exclude 'orders:*'` i jeho forky.

Vytvoření, odstranění nebo povýšení forku pomocí rdc na počítači aktualizuje nasazený plán. Ten zůstane beze změny po příkazu, který běžel přes hostovanou službu, dále během běžící zálohy a také když časovače neuvádějí žádný server účtů. rdc to pak oznámí a `rdc backup schedule -m server-1` plán aktualizuje. Po povýšení zůstávají originálu jeho zálohy, nyní už s povýšenými daty.

Když je originál odstraněn nebo je fork v konfiguraci přejmenován, může se z forku stát originál, který časovače stále vynechávají. `rdc backup status` takovou aplikaci jmenuje a skončí s kódem 1.

Plán nasazený pomocí rdc 4.0.1 zálohuje i forky. Po aktualizaci jednou spusťte `rdc backup schedule -m server-1` s konfigurací, ze které byl nasazen. Příkaz nejprve vypíše originály, které zůstávají, a forky, které se vynechají, a `--dry-run` vypíše totéž beze změny. Forky, které se do té doby zálohovaly, jsou vyjmenovány v upozornění i se svými ID, protože jiná konfigurace může některý z nich vést jako originál. Už uložené snímky se neodstraňují.

Než použijete `--include-forks`, aktualizujte rdc na všech počítačích, které konfiguraci sdílejí: rdc 4.0.1 toto nastavení při ukládání konfigurace zahodí.

## Přiřazení a nasazení

Strategie, která není přiřazená žádnému stroji, se nikdy nenasadí. Přiřazení mění jen místní konfiguraci, takže se stroje do nasazení nic nedotkne.

1. Přiřazení: `rdc backup strategy bind hourly-hot --machine server-1`. Zrušíte ho pomocí `unbind`.
2. Náhled: `rdc backup schedule -m server-1 --dry-run`. Vypíše každou strategii jako `created`, `updated`, `unchanged` nebo `removed`.
3. Nasazení: `rdc backup schedule -m server-1`. Spusťte znovu po každé změně strategie nebo přiřazení. Po deaktivaci nebo odpojení poslední strategie příkaz odstraní časovače ze stroje. Dokud ho nespustíte, běží dál. Příkaz se nejdřív zeptá, protože se tím zastaví všechny plánované zálohy na tomto stroji a časovače z jiné konfigurace mohou vypadat stejně. Skript to potvrdí pomocí `--adopt-origin`.

Nasazení mění jen plány, jejichž obsah se změnil, takže opakované spuštění nic neudělá. Pokud u strategie, která se má změnit, právě běží záloha, nasazení se zastaví a doporučí ji zrušit, nebo přidat `--force`. S touto volbou se změna použije při dalším spuštění časovače a běžící záloha se neukončí. `--reset-failed` po úspěšném nasazení vymaže na stroji záznamy o dřívějších neúspěšných bězích. Ve výchozím nastavení je vypnuté, aby dřívější selhání zůstala viditelná pro upozornění.

Nasazení porovná nové časovače s těmi na stroji. Jmenuje každý originál, který by se zálohoval méně často, a uvede nejdelší mezeru nebo počet záloh za týden, předtím a potom. Několik záloh během jedné hodiny se počítá jako jedna. Člověk se to dozví a nasazení pokračuje, AI agent je odmítnut. Čas nastavený přímo na stroji pomocí `systemctl edit` zůstává v platnosti a neporovnává se.


## Spuštění, kontrola a zrušení

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` spustí zálohu hned, i když žádné časovače nasazené nejsou. `status` ukazuje časovače, poslední výsledky a jeden řádek za každý cíl a jmenuje každý repozitář, jehož vlastní zálohování se zastavilo. Fork, který nezahrnuje žádný plán, je uveden jako volitelný a nepovažuje se za zjištění. Bez názvu strategie se příkaz týká všech.

## Velké repozitáře nepatří do častých strategií

Velký repozitář, který lze celý znovu vytvořit, nebo takový, jehož záloha by trvala déle než interval, patří pomocí `--include` do týdenní strategie, protože dokud běh překračuje interval, každé spuštění časovače se vynechá ([Studené snímky](/cs/docs/backup-restore-cold)). Často stačí zálohovat jen zdrojová data.

## Místo v poolu a přerušení

Každý běh pracuje z okamžitého snímku datového úložiště, takže jsou data konzistentní, zatímco repozitáře dál zapisují. Dokud běh neskončí, snímek drží sdílené bloky, takže odstraňování a [trim](/cs/docs/repositories-storage#reclaim-space-with-trim) uvolní méně místa. [Zpráva o stavu úložiště](/cs/docs/monitoring#storage-health) ukazuje, kolik místa je takto drženo. Zastavení nebo restart přenos přeruší a další běh pokračuje od už uložených buněk.

## Související

- [Zálohování a obnova](/cs/docs/backup-restore)
- [Cíle záloh](/cs/docs/backup-destinations)
- [Uchovávání a úložiště](/cs/docs/backup-restore-retention)
