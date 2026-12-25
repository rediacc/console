---
title: "Resursgränser för repositoryn"
description: "Sätt tak för ett repositorys minne, CPU, disk-I/O och antal processer, och ge det en RAM-volym."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: sv
sourceHash: "80b5e823cf4a4121"
---

# Resursgränser för repositoryn

Ett repository har som standard ingen gräns för minne, CPU eller I/O, så ett hårt belastat repository kan ta resurser från värden och från alla andra repositoryn på den. En gräns sätter ett tak för repositoryt som helhet: dess containrar, `up()` och `down()` i dess Rediaccfile och dess RAM-volym.

## Ange gränser

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flagga | Betydelse |
|---|---|
| `--memory-max` | Minnestak (`10G`). Vid taket avslutas en av repositoryts containrar av OOM-mekanismen, och ingenting utanför repositoryt |
| `--memory-high` | Gräns under taket där strypningen börjar. Över den återvinns minne hårdare |
| `--cpu-max` | CPU-tak i kärnor (`4`, `2.5`) eller i procent (`250%`) |
| `--io-max` | Disktak: valfri kombination av `rbps=`, `wbps=` (byte per sekund), `riops=`, `wiops=` (operationer per sekund) |
| `--pids-max` | Tak för antalet processer |
| `--ram-volume` | RAM-volymens storlek (se nedan) |
| `--clear-limits` | Ta bort alla gränser och RAM-volymen |
| `--force` | Tillåt ett minnestak under repositoryts nuvarande användning |

- Värdet `max` tar bort en enskild gräns, till exempel `--memory-max max` eller `--io-max wbps=max`.
- En ändring gäller för det repository som körs, utan omstart.
- När taket nås avslutas bara den container som har den största processen. De andra containrarna och alla andra repositoryn fortsätter att köras.
- `rdc machine status` visar minnesanvändningen mot taket, OOM-avslutningar och RAM-volymen, och namnger varje repository utan minnestak.

## Vem kan ändra gränser

Repositoryts containrar, Rediaccfile och terminalsessioner kan varken läsa eller ändra dess gränser. En AI-agent som ändrar gränserna för ett grand-repository behöver `REDIACC_ALLOW_GRAND_REPO`, på samma sätt som för en sökvägsbehörighet. En fork behöver ingenting.

En fork ärver originalets gränser och RAM-volym, så en fork av ett repository med tak körs aldrig utan tak.

## RAM-volym

`--ram-volume 8G` ger repositoryt en RAM-disk på `.ram` inuti dess montering. Containrar binder en sökväg i den på samma sätt som andra sökvägar i repositoryt, till exempel `./.ram/data:/var/lib/data`.

Dess sidor räknas mot minnestaket, så taket måste ligga minst 1 GB över volymens storlek. `--memory-max 10G --ram-volume 8G` godtas, och `--memory-max 8G --ram-volume 8G` avvisas.

| Händelse | Vad som går förlorat |
|---|---|
| `repo down --unmount`, planerad omstart | Det som `down()` inte sparar |
| Krasch, strömavbrott, oplanerad omstart | Allt sedan senaste `down()` |
| Säkerhetskopiering eller fork | Volymen ingår inte i avbildningen. En forks `up()` återställer det som originalet senast sparade |

Medan volymen är monterad får `up()` och `down()` variabeln `REDIACC_RAM_DIR`. Mönstret är detta: återställ i `up()` sparade data till `$REDIACC_RAM_DIR` bara när `$REDIACC_RAM_DIR/.restored` saknas, och skapa sedan den markören. Stoppa i `down()` tjänsterna och kopiera sedan ut dessa data till en sparad katalog i repositoryt.

## Utgående trafik från forkar

`--egress <policy>` anger vad en fork får nå på nätverket: `none`, `registry`, `open` eller en kommaseparerad lista med värdar. `--egress-shells bound|exempt` väljer om terminal- och VS Code-skal följer den policyn.

## Relaterat

- [Repositoryn](/sv/docs/repositories)
- [Lagring och storlek](/sv/docs/repositories-storage)
- [Tjänster](/sv/docs/services)
