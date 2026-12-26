---
title: "Monitorovanie: stav a kontrola úložiska"
description: "Prečítajte si správu o stave úložiska s kvótou, zdieľaným a uvoľniteľným miestom a overte výsledok týždennej kontroly integrity dátového úložiska."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: sk
sourceHash: "11b9b44331887555"
---

# Monitorovanie: stav a kontrola úložiska

Repozitár zaberá na disku len toľko, koľko údajov obsahuje, a forky zdieľajú nezmenené údaje s rodičom. Správa o stave úložiska ukazuje, koľko každý repozitár v poole naozaj stojí, a týždenná kontrola (scrub) odhaľuje tiché poškodenie údajov.

## Správa o stave úložiska

```bash
rdc machine status server-1 --storage-health
```

| Stĺpec | Význam |
|---|---|
| Quota | Najväčšia veľkosť, na akú môže repozitár narásť |
| Allocated | Koľko repozitár práve zaberá v poole |
| Unique | Údaje, ktoré patria len tomuto repozitáru |
| Shared | Údaje zdieľané s forkmi a inými príbuznými repozitármi |
| Reclaimable | Pridelené miesto, ktoré sa už nepoužíva. Vráti ho [`rdc repo trim`](/sk/docs/repositories-storage#reclaim-space-with-trim). Pri odpojenom repozitári `-` |
| Discards | Či sa miesto uvoľnené v repozitári vracia do poolu |
| Divergence | Podiel repozitára, ktorý je jedinečný len preň |
| Frag | Skóre fragmentácie, len informatívne |

Kvóta a pridelené miesto sa zámerne líšia. Repozitár s kvótou 20 GB, ktorý ukladá 6 GB, stojí pool približne 6 GB, takže súčet kvót môže presiahnuť veľkosť poolu.

Pod tabuľkou súhrn poolu ukazuje mieru zaplnenia a koľko miesta držia snímky záloh. Kým záloha beží, jej snímka stále odkazuje na zdieľané údaje, takže odstraňovanie a trim uvoľnia menej miesta, kým sa cyklus neskončí. Zastarané snímky po prerušených zálohách sa odstraňujú automaticky alebo príkazom `rdc machine prune`. Druhý súhrn uvádza virtuálnu veľkosť, jedinečné údaje, zdieľané údaje a efektivitu. Efektivita blízko 100 % je pri mnohých forkoch jedného rodiča bežná.

Prehľadanie trvá 5 až 15 sekúnd.

### O fragmentácii

Stĺpec Frag pri databázach a kontajneroch ukazuje vysoké hodnoty a na diskoch SSD nepredpovedá rýchlosť čítania. Príkaz na defragmentáciu zámerne neexistuje: defragmentácia by zrušila zdieľanie údajov medzi forkmi a snímkami a mohla by nafúknuť využitie poolu.

## Týždenná kontrola

Na každom stroji prebieha raz týždenne kontrola integrity dátového úložiska, v nedeľu o 02:00 času stroja s náhodným oneskorením najviac hodinu a s najnižšou prioritou I/O. Na SSD počítajte približne s 8 minútami na 100 GB. Plán sa nastaví automaticky pri inštalácii alebo aktualizácii agenta Rediacc.

Posledný výsledok uvádza `scrub_status` v `rdc machine status server-1 --system --output json`.

| Stav | Význam |
|---|---|
| `ok` | Posledná kontrola nenašla chyby |
| `never_run` | Kontrola je naplánovaná, ale ešte neprebehla |
| `overdue` | Posledná kontrola bola pred viac ako 14 dňami |
| `errors_found` | Nezhody kontrolných súčtov, pozrite `total_errors` a `uncorrectable` |
| `failed` | Kontrola skončila s chybou |

Neopraviteľné bloky sa nedajú opraviť, pretože dátové úložisko na jednom disku nemá druhú kópiu. Obnovte dotknutý repozitár z poslednej zálohy ([Zálohovanie a obnovenie](/sk/docs/backup-restore)).

### Spustenie kontroly hneď

Po výpadku napájania alebo presune na iný disk:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Príkaz sa skončí, keď je kontrola (scrub) hotová, a nevypíše žiadny výsledok. Výsledok si prečítajte v `scrub_status`.

## Súvisiace

- [Monitorovanie](/sk/docs/monitoring)
- [Repozitáre](/sk/docs/repositories)
- [Limity a kvóty](/sk/docs/limits)
