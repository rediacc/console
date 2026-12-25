---
title: "Limity prostředků repozitáře"
description: "Omezte paměť, CPU, diskové I/O a počet procesů repozitáře a přidělte mu svazek v paměti RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: cs
sourceHash: "80b5e823cf4a4121"
---

# Limity prostředků repozitáře

Repozitář nemá ve výchozím stavu žádný limit paměti, CPU ani I/O, takže jeden vytížený repozitář může ubírat prostředky hostiteli i všem ostatním repozitářům na něm. Limit omezuje repozitář jako celek: jeho kontejnery, `up()` a `down()` z jeho Rediaccfile a jeho svazek v paměti RAM.

## Nastavení limitů

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Přepínač | Význam |
|---|---|
| `--memory-max` | Strop paměti (`10G`). Při jeho dosažení ukončí mechanismus OOM jeden z kontejnerů repozitáře a nic mimo repozitář |
| `--memory-high` | Hranice pod stropem, nad kterou se paměť uvolňuje důrazněji |
| `--cpu-max` | Strop CPU v jádrech (`4`, `2.5`) nebo v procentech (`250%`) |
| `--io-max` | Strop disku: libovolná podmnožina `rbps=`, `wbps=` (bajty za sekundu), `riops=`, `wiops=` (operace za sekundu) |
| `--pids-max` | Strop počtu procesů |
| `--ram-volume` | Velikost svazku v paměti RAM (viz níže) |
| `--clear-limits` | Odstraní všechny limity a svazek v paměti RAM |
| `--force` | Povolí strop paměti pod aktuální spotřebou repozitáře |

- Hodnota `max` odstraní jeden limit, například `--memory-max max` nebo `--io-max wbps=max`.
- Změna se na běžící repozitář uplatní bez restartu.
- Při dosažení stropu se ukončí jen kontejner s největším procesem. Ostatní kontejnery a všechny ostatní repozitáře běží dál.
- `rdc machine status` ukazuje spotřebu paměti vůči stropu, ukončení kvůli OOM a svazek v paměti RAM a jmenuje každý repozitář bez stropu paměti.

## Kdo smí limity měnit

Kontejnery repozitáře, jeho Rediaccfile ani terminálové relace nemohou limity číst ani měnit. AI agent, který mění limity grand repozitáře, potřebuje `REDIACC_ALLOW_GRAND_REPO`, stejně jako u udělení přístupu k cestě. Fork nepotřebuje nic.

Fork dědí limity a svazek v paměti RAM od původního repozitáře, takže fork omezeného repozitáře nikdy neběží bez omezení.

## Svazek v paměti RAM

`--ram-volume 8G` dá repozitáři disk v paměti RAM v adresáři `.ram` uvnitř jeho přípojného bodu. Kontejnery připojují cestu v něm stejně jako kteroukoli jinou cestu repozitáře, například `./.ram/data:/var/lib/data`.

Jeho stránky se počítají do stropu paměti, proto musí být strop alespoň o 1 GB vyšší než velikost svazku. `--memory-max 10G --ram-volume 8G` se přijme a `--memory-max 8G --ram-volume 8G` se odmítne.

| Událost | Co se ztratí |
|---|---|
| `repo down --unmount`, plánovaný restart | Všechno, co `down()` neuloží |
| Pád, výpadek napájení, neplánovaný restart | Všechno od posledního `down()` |
| Záloha nebo fork | Svazek není součástí obrazu. `up()` forku obnovuje data z posledního uložení původního repozitáře |

Dokud je svazek připojený, dostávají `up()` a `down()` proměnnou `REDIACC_RAM_DIR`. Postup: v `up()` obnovte uložená data do `$REDIACC_RAM_DIR` jen tehdy, když chybí `$REDIACC_RAM_DIR/.restored`, a potom tuto značku vytvořte. V `down()` zastavte služby a potom zkopírujte data do adresáře v repozitáři, který je pro uložená data určený.

## Odchozí provoz forku

`--egress <policy>` určuje, kam smí fork po síti: `none`, `registry`, `open` nebo seznam hostitelů oddělených čárkami. `--egress-shells bound|exempt` volí, zda se těmito pravidly řídí i terminálové shelly a shelly ve VS Code.

## Související

- [Repozitáře](/cs/docs/repositories)
- [Úložiště a velikost repozitáře](/cs/docs/repositories-storage)
- [Služby](/cs/docs/services)
