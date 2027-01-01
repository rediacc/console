---
title: "Životní cyklus Rediaccfile"
description: "Kontroly stavu, třídy oprav, časové limity a pořadí vypínání pro funkce v Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: cs
sourceHash: "34c86df1d8a0ed66"
---

# Životní cyklus Rediaccfile

Kromě `up()` a `down()` může Rediaccfile hlásit stav repozitáře a opravovat ho. Každá funkce má časový limit a `down()` vždy dostane příležitost doběhnout, než se zastaví kontejnery. Základy najdete na stránce [Služby](/cs/docs/services).

## Stav

`health()` hlásí stav samotného repozitáře svým návratovým kódem: `0` v pořádku, `1` varování, `2` chyba, `75` ještě nabíhá (varování). Spouští se při `rdc repo health`, `rdc machine health` a při kontrole stavu během nasazení.

- Spustí se `health()` z každého Rediaccfile a počítá se nejhorší úroveň.
- Repozitář, kde žádný Rediaccfile nedefinuje `health()`, hlásí chybějící kontrolu, nikdy stav v pořádku.
- Vypršení časového limitu je pro `rdc repo health` a `rdc machine health` chyba. Kontrola stavu během nasazení ho bere tak, že repozitář ještě nabíhá, a zkouší to znovu.

## Oprava

`repair()` se spouští při `rdc repo repair` a při `rdc machine repair` u repozitáře, jehož `health()` není v pořádku. Spustí se jen tehdy, když není v pořádku `health()` ze stejného souboru, a potom se `health()` spustí znovu. Když `repair()` selže nebo mu vyprší limit, je to chyba. Repozitář, který ještě nabíhá, nechte být.

`repair()` dostává `REDIACC_HEALTH_LEVEL` (`warning` nebo `error`) a `REDIACC_HEALTH_OUTPUT` (konec výstupu `health()`). Řádek s komentářem určuje, jak bezpečná funkce je:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Třída | Kdo ji spouští |
|---|---|
| `auto-safe` | `rdc machine repair` a `rdc repo repair` ji spouštějí samy |
| `auto-with-backup` | Spustí se jen s `--with-backup`, po úspěšném snímku |
| `operator-only` | Nikdy sama. `rdc repo repair` se nejprve zeptá nebo přijme `--yes` a `rdc machine repair` ji nikdy nespustí |

`repair()` bez deklarace je `operator-only`. `window=only` omezuje spuštění na okno údržby stroje (viz [Monitoring](/cs/docs/monitoring#repair)), pokud není zadáno `--window-override`. Když třídu deklaruje více řádků, platí ta nejpřísnější.

## Časové limity

`up()` a `down()` mají po 10 minutách. Rediaccfile může limit zvýšit řádkem s komentářem:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Klíč | Výchozí | Strop |
|---|---|---|
| `up` | 10 minut | 60 minut |
| `down` | 10 minut | 15 minut |
| `backup` | 30 sekund | 300 sekund |
| `health` | 30 sekund | 300 sekund |
| `repair` | 5 minut | 30 minut |

Direktiva limit jen zvyšuje a ořízne se na jeho strop, takže repozitář nemůže zkrátit `down()` tak, aby byl násilně ukončen. Neznámé klíče se s varováním ignorují. Po vypršení limitu je funkce požádána o ukončení a o 10 sekund později násilně ukončena.

## Pořadí vypínání

Kontejnery repozitáře se nezastaví, dokud nedoběhne jeho `down()`. Platí to pro `rdc repo down --unmount`, `machine converge`, restart služby Docker daného repozitáře i vypnutí hostitele. `down()` se při každém zastavení spustí jednou.

- Když `down()` vyprší limit při postupu, který ho nejprve potřebuje, například `repo down --unmount`, kontejnery zůstanou běžet. `--force` pokračuje i tak.
- Když `down()` vyprší limit při vypínání hostitele nebo restartu služby, je násilně ukončen a zastavování pokračuje.
- Pád démona Dockeru nebo hostitele či výpadek napájení `down()` přeskočí.

## Související

- [Služby](/cs/docs/services)
- [Automatické spouštění a obnova](/cs/docs/autostart-recovery)
- [Monitoring](/cs/docs/monitoring)
