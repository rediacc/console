---
title: "Monitorovanie"
description: "Kontrolujte stav stroja a repozitárov, kontajnery, služby a úložisko a spúšťajte diagnostiku z CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: sk
sourceHash: "3f198cf606092ff9"
---

# Monitorovanie

CLI hlási stav stroja, jeho repozitárov, kontajnerov a služieb a lokálneho prostredia. Každá kontrola iba číta a vracia návratový kód, takže tie isté príkazy fungujú ručne aj v CI.

## Stav stroja

```bash
rdc machine health server-1
```

Správa zahŕňa systémové prostriedky, kontajnery, služby systemd, stav diskov, pripojenia a využitie repozitárov, zálohy, licencie, zastarané procesy agenta Rediacc, stav repozitárov a certifikáty proxy. Každé zistenie má kód, závažnosť (`info`, `warning`, `error` alebo `critical`), predmet a podrobnosti. Zistenia s bezpečnou opravou obsahujú aj `fix`.

| Návratový kód | Význam |
|---|---|
| `0` | Žiadne zistenie |
| `1` | Varovanie |
| `2` | Chyba |
| `3` | Kritický stav: zlyhávajúci disk alebo kontajner či služba v cykle reštartov |

Pridaním `--output json` získate úplnú správu vrátane `findings` a jednej položky `repo_health` pre každý repozitár.

Certifikáty, ktorým do konca platnosti zostáva menej ako 21 dní, vyvolajú `cert.expiry.near` (varovanie, pod 7 dní chybu). Proxy ich obnovuje 30 dní vopred, takže upozornenie znamená, že obnovenie zlyháva už niekoľko dní. `acme.challenge.cname-shared` označuje záznamy DNS, pre ktoré sa obnovenia zrážajú. Oboje rieši [oprava](/sk/docs/monitoring-repair).

## Stav repozitára

Rediaccfile môže definovať funkciu `health()`: návratový kód `0` je v poriadku, `1` varovanie a `2` chyba ([Služby](/sk/docs/services)).

```bash
rdc repo health my-app@server-1
```

Repozitár bez kontroly `health()` vypíše **no check** a skončí s kódom `0`; nikdy sa nehlási ako v poriadku. Kontrola, ktorej vyprší čas, ktorá je násilne ukončená alebo sa nedostane k stroju, je chyba. `rdc machine health` spustí kontrolu každého pripojeného repozitára a najhoršiu úroveň premietne do vlastného návratového kódu.

## Kontajnery, služby a repozitáre

`rdc machine status` má pre každé zobrazenie jeden prepínač. Každé zobrazenie prijíma `--output json`.

| Príkaz | Zobrazuje |
|---|---|
| `rdc machine status server-1` | Prehľad hostiteľa, pamäte, disku, dátového úložiska a jednotlivých repozitárov |
| `rdc machine status server-1 --containers` | Stav kontajnerov a ich kontroly stavu, CPU, pamäť a repozitár, ktorému patria |
| `rdc machine status server-1 --services` | Jednotky systemd, stav a počty reštartov |
| `rdc machine status server-1 --repositories` | Veľkosť, stav pripojenia, démon Docker, kontajnery a využitie disku |

`--health-check` pridá aktívne kontroly kontajnerov. `--stability-check` označí zlyhané jednotky a jednotky s viac ako 3 reštartmi. `--search <text>` filtruje repozitáre podľa názvu alebo cesty pripojenia.

## Stav úložiska

`rdc machine status server-1 --storage-health` hlási pre každý repozitár kvótu, alokáciu, jedinečné a zdieľané údaje a miesto, ktoré možno uvoľniť, a navyše súhrn poolu. Pozrite si [Stav a kontrola úložiska](/sk/docs/monitoring-storage).

## Oprava

`rdc machine repair` uplatní bezpečné opravy zistení o stave a skontroluje ich znova. Triedy, okná údržby, opravu repozitárov a kotvu ACME opisuje stránka [Oprava](/sk/docs/monitoring-repair).

## Diagnostika

```bash
rdc doctor
```

`rdc doctor` skontroluje CLI, Node.js, agenta Rediacc, Docker, aktívnu konfiguráciu, kľúč SSH a podporu lokálnych virtuálnych strojov. Každá kontrola hlási OK, Warning alebo Error a návratový kód je podľa toho `0`, `1` alebo `2`. Spustite ho ako prvý, keď niečo zlyhá.

## Pripravenosť služieb počas nasadenia

Počas `repo up` sa službám, ktoré Docker hlási ako healthy (v poriadku), verí ihneď. Ostatné služby HTTP sa overujú cez TCP najviac 15 sekúnd. [Kontrola stavu Docker](https://docs.docker.com/reference/dockerfile/#healthcheck) na pomaly štartujúcich službách dá nasadeniam jasný signál pripravenosti.

## Súvisiace

- [Monitorovanie: oprava](/sk/docs/monitoring-repair)
- [Monitorovanie: stav a kontrola úložiska](/sk/docs/monitoring-storage)
- [Riešenie problémov](/sk/docs/troubleshooting)
- [Služby](/sk/docs/services)
- [Integrácia so SIEM](/sk/docs/siem-integration)
