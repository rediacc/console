---
title: "Úložisko a veľkosť repozitára"
description: "Zmeňte veľkosť repozitára, vráťte uvoľnené miesto do poolu pomocou trim a nechajte stroj repozitáre automaticky zväčšovať a čistiť."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: sk
sourceHash: "b29fc2faf638eb21"
---

# Úložisko a veľkosť repozitára

Veľkosť repozitára je maximum, nie pridelené miesto: repozitár zaberá v dátovom úložisku len miesto na skutočne zapísané údaje. Spravujú ju tri nástroje: zmena veľkosti pre maximum, trim na vrátenie uvoľnených blokov do poolu a pravidlá veľkosti, ktoré robia oboje automaticky.

## Zmena veľkosti

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` funguje pri pripojenom repozitári a nedokáže ho zmenšiť. `repo resize` vyžaduje najprv repozitár odpojiť (`rdc repo down my-app --unmount`).

## Uvoľnenie miesta pomocou trim

Odstránenie súborov v repozitári uvoľní miesto len pre tento repozitár. `repo trim` vráti tieto bloky do spoločného poolu dátového úložiska, za behu a bez výpadku.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Repozitár, ktorý sa práve zálohuje, sa preskočí a nahlási, pretože záloha stále odkazuje na jeho bloky.
- Druhý trim hneď po prvom nahlási 0 bajtov. To je očakávané.
- `--docker` nikdy neodstraňuje otagované obrazy. `--docker-volumes` odstráni aj nepoužívané zväzky, čím sa odstránia aj údaje, a je dostupný len v CLI. `--docker` beží aj počas zálohy.

Na dôkladnejšie vyčistenie Docker úložiska repozitára použite `rdc repo prune` (bez `--apply` len skúšobný beh).

## Automatické pravidlá veľkosti

Pravidlá zapínajú automatické zväčšovanie za behu a plánovaný trim. Stroj ich uplatňuje každých niekoľko minút.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Prepínač | Význam | Predvolene |
|---|---|---|
| `--auto-grow` | Zväčšiť za behu, keď súborový systém prekročí prah | vypnuté |
| `--max-quota` | Strop pre automatické zväčšovanie. Povinný s `--auto-grow`: jeho nastavením súhlasíte s pridelením väčšieho súčtu veľkostí, než má pool | žiadny |
| `--grow-threshold` | Percento využitia súborového systému, ktoré spustí zväčšenie | 85 |
| `--grow-step` | Prírastok na jeden krok: absolútny (`10G`) alebo v percentách (`20%`) | 20 % |
| `--grow-when-free-bytes` | Zväčšiť aj vtedy, keď voľné miesto klesne pod túto veľkosť | vypnuté |
| `--auto-trim` | Spúšťať plánovaný trim | vypnuté |
| `--trim-interval` | Najmenší počet hodín medzi dvoma trimami | 24 |

Poistky:

- Automatické zväčšenie sa odmietne, keď je voľné miesto v poole pod rezervou.
- Medzi dvoma zväčšeniami toho istého repozitára sa čaká a `--max-quota` sa nikdy neprekročí.
- Nič sa automaticky nezmenšuje. Zníženie maxima zostáva ručným príkazom `repo resize` pri odpojenom repozitári.
- Nastavenie pre repozitár má prednosť pred predvoleným nastavením stroja a opakovaný `policy set` zmení len zadané prepínače.

Rovnaký príkaz nastavuje aj [limity zdrojov](/sk/docs/repositories-limits).

## Súvisiace

- [Repozitáre](/sk/docs/repositories)
- [Prečisťovanie](/sk/docs/pruning)
- [Monitorovanie](/sk/docs/monitoring)
