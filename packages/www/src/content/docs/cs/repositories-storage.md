---
title: "Úložiště a velikost repozitáře"
description: "Změňte velikost repozitáře, vraťte uvolněné místo do poolu pomocí trim a nechte stroj, aby repozitáře zvětšoval a trim spouštěl automaticky."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: cs
sourceHash: "b29fc2faf638eb21"
---

# Úložiště a velikost repozitáře

Velikost repozitáře je maximum, ne alokace: repozitář zabírá v datovém úložišti místo jen pro skutečně zapsaná data. Spravují ji tři nástroje: změna velikosti pro maximum, trim pro vrácení uvolněných bloků do poolu a pravidla velikosti, která obojí dělají automaticky.

## Změna velikosti

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` funguje, když je repozitář připojený, a neumí zmenšovat. `repo resize` vyžaduje, aby byl repozitář nejprve odpojený (`rdc repo down my-app --unmount`).

## Uvolnění místa pomocí trim

Odstranění souborů uvnitř repozitáře uvolní místo jen pro tento repozitář. `repo trim` vrátí tyto bloky do sdíleného poolu datového úložiště, za provozu a bez odstávky.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Repozitář, na kterém právě běží záloha, se přeskočí a ohlásí, protože záloha na jeho bloky dál odkazuje.
- Druhý trim hned po prvním ohlásí 0 bajtů. To je očekávané.
- `--docker` nikdy neodstraní otagované obrazy. `--docker-volumes` navíc odstraní nepoužívané svazky, čímž odstraní data, a je dostupný jen z CLI. `--docker` běží i během zálohy.

Pro důkladnější úklid úložiště Docker v repozitáři použijte `rdc repo prune` (bez `--apply` jde jen o zkušební běh).

## Automatická pravidla velikosti

Pravidla zapínají automatické zvětšování za provozu a plánovaný trim. Stroj je uplatňuje každých několik minut.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Přepínač | Význam | Výchozí |
|---|---|---|
| `--auto-grow` | Zvětšit za provozu, když souborový systém překročí prahovou hodnotu | vypnuto |
| `--max-quota` | Strop pro automatické zvětšování. S `--auto-grow` je povinný: jeho nastavením souhlasíte s přidělením většího objemu, než pool má (over-provisioning) | žádný |
| `--grow-threshold` | Procento využití souborového systému, které spustí zvětšení | 85 |
| `--grow-step` | Přírůstek v jednom kroku: absolutní (`10G`) nebo v procentech (`20%`) | 20% |
| `--grow-when-free-bytes` | Zvětšit také tehdy, když volné místo klesne pod tuto velikost | vypnuto |
| `--auto-trim` | Spouštět plánovaný trim | vypnuto |
| `--trim-interval` | Minimální počet hodin mezi dvěma trimy | 24 |

Pojistky:

- Automatické zvětšení se neprovede, když je volné místo v poolu pod rezervou.
- Automatické zvětšování mezi dvěma zvětšeními téhož repozitáře čeká a nikdy nepřekročí `--max-quota`.
- Nic se nezmenšuje automaticky. Maximum lze snížit jen ručně pomocí `repo resize` při odpojeném repozitáři.
- Nastavení pro konkrétní repozitář má přednost před výchozím nastavením stroje a opakovaný příkaz `policy set` mění jen zadané přepínače.

Stejný příkaz nastavuje i [limity prostředků](/cs/docs/repositories-limits).

## Související

- [Repozitáře](/cs/docs/repositories)
- [Pročištění](/cs/docs/pruning)
- [Monitoring](/cs/docs/monitoring)
