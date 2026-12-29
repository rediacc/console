---
title: "Reakce na incident: vyšetření, vyhlášení a zajištění důkazů"
description: "Otevřete vyšetřování repozitáře nebo stroje, ověřte důkazy, vyhlaste incident, čímž důkazy zmrazíte a spustíte lhůty 24 hodin a 72 hodin, a exportujte ho pomocí rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: cs
sourceHash: "6d60d39c552007d6"
---

# Reakce na incident

Tento postup se týká incidentu ve vlastních repozitářích zákazníka. Vychází ze záznamů popsaných na stránce [Forenzní analýza](/cs/docs/forensics). Na účtech, které hostuje Rediacc, jsou tyto záznamy plánované a zatím nejsou dostupné. Incidenty ve vlastních systémech Rediacc se řídí postupem [Reakce na bezpečnostní incident](/cs/docs/security-incident-response).

## Přístup

Vyšetřování vyžaduje placený tarif a roli vlastníka nebo správce. K jeho otevření je potřeba nedávné opětovné ověření totožnosti. Vyšetřování pak zůstane otevřené 60 minut. Každé zobrazení se zaznamenává do auditu. Podpora Rediacc vidí data jen na základě oprávnění, které udělí zákazník. Platí nejvýše 7 dní a lze ho kdykoli odvolat.

Čtení přes CLI vyžaduje rozsah `forensics:read` a vyhlášení a uzavření vyžadují `incident:manage`. Vlastníci a správci oba dostanou po schválení se zvýšeným oprávněním v prohlížeči v portálu.

## Čtení časové osy

**Vyšetřování** v portálu se nejprve zeptá na aplikaci nebo server a na období. Seznam označí všechny, které neposlaly žádné záznamy. Stránka aplikace a stránka serveru mají tlačítko **Vyšetřování**, které vede přímo na jejich časovou osu.

Stránka Vyšetřování spojuje jeden repozitář nebo stroj do časové osy auditních událostí, běhů, síťových toků, otevření souborů a anomálií za časové okno až 31 dní. Úsek bez důkazů se zobrazí jako řádek mezery s názvem stroje a důvodem. Stejná data jsou dostupná z CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` a `--until` přijímají okamžik podle ISO 8601 nebo časový úsek zpětně od současnosti, například `90m`, `24h` nebo `7d`. Výchozím oknem je posledních 24 hodin.

## Ověření důkazů

**Ověřit důkazy** v prohlížeči znovu vypočítá řetězce hashů za dané okno a vypíše každou mezeru a úpravu. Důkazy nad 2 GiB jsou pro prohlížeč příliš velké, proto je ověřte z adresáře:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Příkaz skončí s kódem `1`, když najde mezeru nebo úpravu. `--machine-key` dodává 64znakový klíč stroje ze zdroje mimo adresář a lze ho uvést opakovaně.

## Vyhlášení incidentu

Vyhlášení zmrazí důkazy: incident se zaznamená s časovým oknem, osobou, která ho vyhlásila, a časem zjištění, okno je chráněno před odstraněním, z repozitáře se vytvoří fork jako snímek se značkou `incident-<id>` a zaznamenávání se přepne na `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Od okamžiku zjištění běží tři lhůty. Čas zjištění lze nastavit dříve než vyhlášení, nikdy později:

| Lhůta | Termín |
|---|---|
| Včasné varování | 24 hodin po zjištění |
| Oznámení | 72 hodin po zjištění |
| Závěrečná zpráva | Jeden kalendářní měsíc po oznámení |

`rdc incident status [id]` ukazuje u každé lhůty, zda čeká, zbývá do ní méně než 6 hodin, je po termínu nebo je splněna.

Když některý krok na stroji selže, záznam zůstane zachován, příkaz skončí s kódem `1` a uvede příkaz, který zopakuje jen neúspěšné kroky:

```bash
rdc incident declare mail --resume <id>
```

`--resume` zachová původní okno i čas zjištění, proto ho nelze kombinovat s `--since`, `--until` a `--aware-at`.

## Export důkazů

```bash
rdc incident export <id> --out ./incident-evidence
```

Export obsahuje záznam o incidentu, časovou osu a nezpracované soubory s důkazy. Řetězce se přitom ověřují a výsledek je v `verification.json`. Příkaz skončí s kódem `1`, když důkazy vykazují mezeru nebo úpravu. S volbou `--stage` místo toho zapíše podepsanou zprávu ([Zprávy o incidentu](/cs/docs/incident-reports)).

## Uzavření incidentu

```bash
rdc incident close <id>
```

Ochrana důkazů před odstraněním končí 30 dní po uzavření.

## Související

- [Forenzní analýza](/cs/docs/forensics)
- [Zprávy o incidentu](/cs/docs/incident-reports)
- [Reakce na bezpečnostní incident](/cs/docs/security-incident-response)
