---
title: "Referencia servera"
description: "Kde sú súbory repozitárov, ktoré služby na pozadí udržiavajú repozitáre v chode a bežné úlohy na serveri Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: sk
sourceHash: "8a22892414c7dfef"
---

# Referencia servera

Táto stránka opisuje, čo ponúka server Rediacc, keď úloha potrebuje viac než bežné príkazy `rdc`: kde sú súbory repozitárov, čo udržiava repozitáre v chode a ako vykonávať bežné úlohy. Väčšina práce sa robí z pracovnej stanice pomocou `rdc`. Celkový návrh opisuje [Architektúra](/sk/docs/architecture) a dve časti Rediacc stránka [CLI a serverový agent](/sk/docs/cli-and-server-agent).

## Štruktúra priečinkov

Dátové úložisko obsahuje všetky repozitáre na stroji, predvolene v `/mnt/rediacc`. Súbory repozitára sú čitateľné iba vtedy, keď je pripojený, a shell otvorený príkazom `rdc term connect my-app` sa spustí v ňom. Každá služba má vlastný priečinok:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Obrazy Docker, zväzky a údaje kontajnerov sú tiež uložené v repozitári, takže sú s ním zašifrované a prenášajú sa s ním v zálohách aj forkoch.

## Služby systemd

Agent Rediacc beží na stroji ako služby na pozadí a pri bežnej prevádzke nepotrebuje žiadnu pozornosť. Tieto služby:

- Prevádzkujú jedného izolovaného démona Docker na každý pripojený repozitár.
- Udržiavajú trasy reverzného proxy servera v súlade s bežiacimi kontajnermi.
- Pri štarte pripoja repozitáre s automatickým spúšťaním a každých niekoľko minút reštartujú každý taký repozitár, ktorý spadol.

`rdc machine status server-1` ich zobrazí a `rdc machine health server-1` nahlási službu, ktorá nebeží. Po aktualizácii ich `rdc machine restart-services server-1` prepne na novú verziu. Pozrite si [Automatické spúšťanie](/sk/docs/services-autostart).

## Bežné úlohy

### Spustenie príkazu v kontajneri

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Opätovné vytvorenie služieb po zmene konfigurácie

Spustite z pracovnej stanice znova `rdc repo up`:

```bash
rdc repo up my-app
```

Zmenené kontajnery sa vytvoria znova. V shelli repozitára urobí to isté pre jednu službu príkaz `renet compose -- up -d` spustený z priečinka so súborom `docker-compose.yml`.

### Zistenie, ktorý démon prevádzkuje kontajner

```bash
rdc machine status server-1
```

Správa vypíše každý repozitár s jeho kontajnermi. `rdc repo status my-app` ju zúži na jeden repozitár.

### Vytvorenie a spustenie repozitára

1. Vytvorte ho. Repozitáre sú predvolene šifrované:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Pridajte do repozitára `docker-compose.yml` a `Rediaccfile`.
3. Spustite ho:

   ```bash
   rdc repo up my-app
   ```

## Tipy

- Compose spúšťajte z priečinka, v ktorom je `docker-compose.yml`.
- Po nasadení nikdy nemeňte slot adresy služby v `.rediacc.json`.
- Občas spustite `rdc machine prune server-1 --dry-run`, aby ste našli zvyšné zdroje.
- Pred rizikovými zmenami urobte zálohovú snímku (`rdc backup snapshot`).
- Strata hesla repozitára znamená stratu jeho údajov.

## Súvisiace

- [Referencia servera: príkazy](/sk/docs/server-reference-commands)
- [Referencia servera: úložisko](/sk/docs/server-reference-storage)
- [Sieť](/sk/docs/networking)
- [Hub](/sk/docs/hub)
