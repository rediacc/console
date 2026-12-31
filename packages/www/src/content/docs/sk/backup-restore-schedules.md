---
title: "Plánované zálohy"
description: "Definujte pomenované stratégie zálohovania, priraďte ich strojom, nasaďte ich ako plány na stroji a zálohy spúšťajte, kontrolujte alebo rušte."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: sk
sourceHash: "936f111711ac67ed"
---

# Plánované zálohy

Stratégia je pomenovaný plán s režimom zálohovania, voliteľným obmedzením šírky pásma, filtrami repozitárov a pravidlami uchovávania. Stratégie sa priraďujú strojom a nasadenie zmení priradené stratégie na plánované časovače na stroji.

Bežné nastavenie je horúca stratégia každú hodinu pre každý originálny repozitár a studená raz týždenne pre repozitáre, ktoré potrebujú [snímky konzistentné z pohľadu aplikácie](/sk/docs/backup-restore-cold). Spoločné bunky sa ukladajú iba raz.

## Definovanie stratégie

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Voľba | Účinok |
|--------|--------|
| `--destination <name>` | Označenie cieľa. Úložisko vyberiete pridaním `--target <storeId>`, pozrite si stránku [Ciele zálohovania](/sk/docs/backup-destinations) |
| `--cron <expression>` | Plán, napríklad `"0 2 * * *"` |
| `--mode <hot\|cold>` | Režim zálohovania |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Limity nahrávania, čítania z disku a CPU. `none` zruší posledné dva |
| `--include <repos>`, `--exclude <repos>` | Filtre oddelené čiarkami. Nastavenie jedného zruší druhý a `none` zruší filter |
| `--include-forks`, `--no-include-forks` | Zálohuje aj forky každého repozitára, ktorý stratégia pokrýva. Predvolene vypnuté |
| `--retention <spec>` | Napríklad `last=7,daily=7,weekly=4,monthly=6`. `none` ho odstráni. Na ktoré aplikácie sa pravidlá vzťahujú, opisuje časť [Nastavenie pravidiel](/sk/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Pozrite si stránku [Zálohy kritickej úrovne](/sk/docs/backup-restore-critical) |
| `--enable`, `--disable` | Zapne alebo vypne stratégiu |

Neznáme názvy sa pri ukladaní stratégie odmietnu.

Stratégie vypíšete a skontrolujete cez `rdc backup strategy list` a `rdc backup strategy show <name>`. Odstránite ich cez `rdc backup strategy remove <name>`, s `--unbind` sa odoberie zo všetkých strojov, s `--destination <name>` sa odstráni iba jeden cieľ.

## Originály a forky

Stratégia zálohuje originály. Fork je kópia na prácu, preto je jeho záloha voliteľná. Bez `--include` pokrýva stratégia všetko v dátovom úložisku okrem forkov zapísaných v konfigurácii. Repozitár, ktorý konfigurácia nepozná, zostáva pokrytý.

| Čo zálohovať | Použite |
|------------|-----|
| Jeden originál | `--include orders` |
| Jeden fork | `--include orders:test` |
| Originál a jeho forky | `--include 'orders:*'` |
| Všetky forky | `--include-forks` |

`--include` obmedzí stratégiu na názvy, ktoré uvádza. Ak chcete pridať jeden fork do stratégie, ktorá pokrýva všetko, dajte forku cieľovú hodnotu cez `--repo-rpo orders:test=24h` alebo preň vytvorte druhú stratégiu. `--exclude orders` vynechá originál a `--exclude 'orders:*'` aj jeho forky.

Vytvorenie, odstránenie alebo povýšenie forku cez rdc na počítači aktualizuje nasadený plán. Plán zostane bez zmeny po príkaze, ktorý bežal cez hosťovanú službu, počas bežiacej zálohy a vtedy, keď časovače neuvádzajú žiadny server účtov. rdc to v takom prípade oznámi a `rdc backup schedule -m server-1` plán aktualizuje. Po povýšení si originál ponecháva svoje zálohy, teraz už s údajmi povýšeného forku.

Keď sa v konfigurácii odstráni originál alebo premenuje fork, z forku sa môže stať originál, ktorý časovače stále vynechávajú. `rdc backup status` takúto aplikáciu vymenuje a skončí s kódom 1.

Plán nasadený cez rdc 4.0.1 zálohuje aj forky. Po aktualizácii raz spustite `rdc backup schedule -m server-1` s konfiguráciou, z ktorej bol nasadený. Príkaz najprv vypíše originály, ktoré zostávajú, a forky, ktoré sa vynechajú, a `--dry-run` vypíše to isté bez zmeny. Forky, ktoré sa dovtedy zálohovali, sa vymenujú v upozornení aj so svojimi id, pretože iná konfigurácia môže niektorý z nich viesť ako originál. Už uložené snímky sa neodstránia.

Pred použitím `--include-forks` aktualizujte rdc na každom počítači, ktorý zdieľa túto konfiguráciu: rdc 4.0.1 toto nastavenie pri uložení konfigurácie zahodí.

## Priradenie a nasadenie

Stratégia, ktorá nie je priradená žiadnemu stroju, sa nikdy nenasadí. Priradenie mení iba lokálnu konfiguráciu, takže stroj zostáva až do nasadenia nedotknutý.

1. Priraďte: `rdc backup strategy bind hourly-hot --machine server-1`. Priradenie zrušíte cez `unbind`.
2. Zobrazte náhľad: `rdc backup schedule -m server-1 --dry-run`. Vypíše každú stratégiu ako `created`, `updated`, `unchanged` alebo `removed`.
3. Nasaďte: `rdc backup schedule -m server-1`. Po každej zmene stratégie alebo priradenia to spustite znova. Po vypnutí alebo zrušení priradenia poslednej stratégie príkaz odstráni časovače zo stroja. Dovtedy bežia ďalej. Najprv sa spýta, pretože tým sa zastaví každé plánované zálohovanie na stroji a časovače z inej konfigurácie môžu vyzerať rovnako. Skript to potvrdí prepínačom `--adopt-origin`.

Nasadenie mení iba plány, ktorých obsah sa zmenil, takže opakované spustenie nič neurobí. Ak beží záloha stratégie, ktorá sa má zmeniť, nasadenie sa zastaví s radou zálohu zrušiť alebo pridať `--force`, ktorý zmenu uplatní pri ďalšom cykle bez ukončenia behu. `--reset-failed` po úspešnom nasadení vymaže záznam stroja o skorších neúspešných behoch. Predvolene je vypnutý, aby skoršie zlyhania zostali viditeľné pre výstrahy.

Nasadenie porovná nové časovače s tými na stroji. Vymenuje každý originál, ktorý by sa zálohoval menej často, s najdlhšou medzerou alebo počtom záloh za týždeň, pred zmenou a po nej. Viacero záloh v rámci jednej hodiny sa počíta ako jedna. Človek dostane informáciu a nasadenie pokračuje, AI agent je odmietnutý. Čas, ktorý bol nastavený priamo na stroji pomocou `systemctl edit`, zostáva v platnosti a neporovnáva sa.


## Spustenie, kontrola a zrušenie

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` spustí zálohu hneď, aj keď nie sú nasadené žiadne časovače. `status` zobrazí časovače, posledné výsledky a jeden riadok pre každý cieľ a vymenuje každý repozitár, ktorého vlastné zálohovanie sa zastavilo. Fork, ktorý nepokrýva žiadny plán, sa uvedie ako voliteľný a nepovažuje sa za nález. Ak vynecháte názov stratégie, príkaz platí pre všetky.

## Veľké repozitáre nepatria do častých stratégií

Veľký repozitár, ktorý sa dá celý znova vytvoriť, alebo taký, ktorého záloha by trvala dlhšie ako interval, patrí cez `--include` do týždennej stratégie, pretože kým sa takáto záloha nedokončí, každé ďalšie spustenie časovača sa vynechá ([Studené snímky](/sk/docs/backup-restore-cold)). Často stačí zálohovať iba zdrojové údaje.

## Miesto v poole a prerušenia

Každý beh pracuje z dočasnej snímky dátového úložiska, takže údaje sú konzistentné, aj keď repozitáre ďalej zapisujú. Do konca behu táto snímka drží spoločné bloky, takže odstraňovanie a [trim](/sk/docs/repositories-storage#reclaim-space-with-trim) uvoľnia menej miesta. Koľko je zadržaného, ukazuje [správa o stave úložiska](/sk/docs/monitoring#storage-health). Zastavenie alebo reštart preruší prenos a ďalší beh pokračuje od už uložených buniek.

## Súvisiace

- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Ciele zálohovania](/sk/docs/backup-destinations)
- [Uchovávanie záloh a úložisko](/sk/docs/backup-restore-retention)
