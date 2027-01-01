---
title: "Monitoring: stav úložiště a scrub"
description: "Čtěte zprávu o stavu úložiště s kvótou, sdíleným a uvolnitelným místem a kontrolujte týdenní scrub integrity datového úložiště."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: cs
sourceHash: "11b9b44331887555"
---

# Monitoring: stav úložiště a scrub

Repozitář zabírá na disku jen tolik, kolik dat obsahuje, a forky sdílejí nezměněná data s původním repozitářem. Zpráva o stavu úložiště ukazuje, co každý repozitář skutečně stojí společný prostor (pool), a týdenní scrub odhaluje tiché poškození dat.

## Zpráva o stavu úložiště

```bash
rdc machine status server-1 --storage-health
```

| Sloupec | Význam |
|---|---|
| Quota | Maximální velikost, na kterou může repozitář narůst |
| Allocated | Kolik repozitář právě teď zabírá v poolu |
| Unique | Data, která patří jen tomuto repozitáři |
| Shared | Data sdílená s forky a dalšími příbuznými repozitáři |
| Reclaimable | Alokované místo, které se už nepoužívá; vrátí ho [`rdc repo trim`](/cs/docs/repositories-storage#reclaim-space-with-trim). `-`, když repozitář není připojený |
| Discards | Zda se místo uvolněné uvnitř repozitáře vrací do poolu |
| Divergence | Podíl repozitáře, který je jen jeho |
| Frag | Míra fragmentace; jen informativní |

Kvóta a alokace se liší záměrně. Repozitář s kvótou 20 GB, který ukládá 6 GB, stojí pool přibližně 6 GB, takže součet kvót může velikost poolu překročit.

Pod tabulkou souhrn poolu ukazuje míru zaplnění a kolik místa drží snímky pro zálohy. Během zálohování její snímek dál odkazuje na sdílená data, takže odstranění a trim uvolní méně místa, dokud cyklus neskončí. Zastaralé snímky po přerušených zálohách se odstraňují automaticky nebo pomocí `rdc machine prune`. Druhý souhrn uvádí virtuální velikost, jedinečná data, sdílená data a efektivitu. U mnoha forků jednoho repozitáře je efektivita blízká 100 % normální.

Sken trvá 5 až 15 sekund.

### O fragmentaci

Sloupec Frag ukazuje u databázových a kontejnerových úloh vysoké hodnoty a nevypovídá o rychlosti čtení na SSD. Příkaz pro defragmentaci záměrně neexistuje: defragmentace by zrušila sdílení dat mezi forky a snímky a mohla by zvětšit zaplnění poolu.

## Týdenní scrub

Každý stroj spouští jednou týdně scrub integrity svého datového úložiště, a to v neděli ve 02:00 času stroje s náhodným zpožděním až jedné hodiny a s nejnižší prioritou vstupů a výstupů (idle). Počítejte přibližně s 8 minutami na 100 GB na SSD. Plán se nastaví automaticky při instalaci nebo aktualizaci agenta Rediacc.

Poslední výsledek najdete jako `scrub_status` ve výstupu `rdc machine status server-1 --system --output json`.

| Stav | Význam |
|---|---|
| `ok` | Poslední scrub nenašel žádné chyby |
| `never_run` | Scrub je naplánovaný, ale ještě neproběhl |
| `overdue` | Poslední scrub proběhl před více než 14 dny |
| `errors_found` | Nesouhlasí kontrolní součty; viz `total_errors` a `uncorrectable` |
| `failed` | Scrub skončil chybou |

Neopravitelné bloky nelze opravit, protože datové úložiště na jednom disku nemá druhou kopii. Obnovte postižený repozitář z poslední zálohy ([Zálohování a obnova](/cs/docs/backup-restore)).

### Spuštění scrubu hned

Po výpadku napájení nebo migraci disku:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Příkaz skončí, až bude scrub hotový, a nevypíše žádný výsledek. Výsledek si přečtěte v `scrub_status`.

## Související

- [Monitoring](/cs/docs/monitoring)
- [Repozitáře](/cs/docs/repositories)
- [Limity a kvóty](/cs/docs/limits)
