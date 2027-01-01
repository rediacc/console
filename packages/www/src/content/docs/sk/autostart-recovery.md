---
title: "Automatické spúšťanie a obnova"
description: "Ako automatické spúšťanie naštartuje repozitáre pri štarte stroja, ako pravidelná kontrola obnoví repozitáre, ktoré spadnú neskôr, a ako skontrolovať stav obnovy."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: sk
sourceHash: "03b14ffb143cdc05"
---

# Automatické spúšťanie a obnova

Repozitáre so zapnutým automatickým spúšťaním sa pri štarte stroja spustia samy. Ak niektorý neskôr spadne, pravidelná kontrola ho znova spustí, bez výzvy a bez ručného reštartu. Zapnutie a vypnutie automatického spúšťania opisuje stránka [Automatické spúšťanie pri štarte](/sk/docs/services-autostart).

## Ako funguje automatické spúšťanie

Zapnutie automatického spúšťania pridá k šifrovanému zväzku repozitára náhodný súbor s kľúčom ako druhý spôsob odomknutia, takže stroj ho pripojí bez kľúča disku. Kľúč disku funguje ďalej bez zmeny. Pri štarte jednotka `rediacc-autostart.service` pripojí každý repozitár s automatickým spúšťaním, spustí jeho démona Docker a zavolá hook `up()` zo súboru Rediaccfile. Pri vypínaní zavolá `down()`, zastaví Docker a zatvorí zväzky.

> **Bezpečnostná poznámka:** súbor s kľúčom otvorí repozitár bez kľúča disku. Ktokoľvek s právami root na stroji môže pripojiť repozitáre s automatickým spúšťaním. Pred zapnutím automatického spúšťania pri citlivých repozitároch to zvážte vzhľadom na svoj model hrozieb.

Repozitáre vytvorené pred zavedením rýchleho odomykania súborom s kľúčom pri každom pripojení čakajú niekoľko sekúnd na odvodenie kľúča. Ich prevod je úloha pre prevádzkovateľa priamo na stroji, pri odpojenom repozitári.

## Pravidelná kontrola

Automatické spúšťanie pri štarte prebehne raz za štart a watchdog routera reštartuje len kontajnery v pripojenom repozitári s bežiacim démonom Docker. Zvyšok pokrýva pravidelná kontrola (reconciler). Jednotka `rediacc-autostart-reconcile.timer` sa spúšťa približne každé 3 minúty a kontroluje každý repozitár s automatickým spúšťaním:

1. Je zväzok pripojený?
2. Beží jeho démon Docker?
3. Bežia jeho služby?

Ak odpoveď na niektorú otázku znie nie, pravidelná kontrola pomocou súboru s kľúčom pripojí zväzok, spustí démona a zavolá `up()`. Preskakuje repozitáre, ktoré sú v poriadku, repozitáre, ktoré práve používa bežiaca [studená záloha](/sk/docs/backup-restore-cold), a repozitáre v čakacom okne po neúspechu.

| Vrstva | Rieši |
|-------|---------|
| Watchdog routera | Kontajner, ktorý spadol v repozitári, ktorý je inak v poriadku |
| Pravidelná kontrola | Repozitár, ktorého zväzok už nie je pripojený alebo ktorého démon Docker už nebeží |

## Čakanie medzi pokusmi a značky zlyhania

Repozitár, ktorý sa nepodarí obnoviť, sa skúša znova s rastúcimi odstupmi.

| Počet zlyhaní | Čakanie pred ďalším pokusom |
|---------------|------------------------------|
| 1 | 1 minúta |
| 2 | 2 minúty |
| 3 | 5 minút |
| 4 | 15 minút |
| 5 | 30 minút |
| 6 a viac | 60 minút |

Po 5 zlyhaniach za sebou zapíše pravidelná kontrola súbor so značkou a zaznamená chybu. Značka prežije rotáciu záznamov a znamená, že repozitár potrebuje pozornosť prevádzkovateľa. Automatická obnova pokračuje ďalej, s jedným pokusom každých 60 minút. Úspešná obnova značku odstráni.

Bežné príčiny:

- Licencia repozitára, ktorá nie je dôveryhodná alebo už neplatí.
- Odstránený súbor s kľúčom, takže repozitár sa bez kľúča disku nedá pripojiť.
- Chybný Rediaccfile, napríklad so syntaktickou chybou alebo s `up()`, ktorý vždy zlyhá.

## Kontrola stavu obnovy

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Každý súbor so značkou je pomenovaný podľa GUID repozitára. Názov k nemu nájdete príkazom `rdc repo list`. Po odstránení príčiny prebehne ďalší pokus do 60 minút. Ak sa má zopakovať už pri najbližšom spustení časovača, odstráňte značku aj uložené čakanie:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Súvisiace

- [Automatické spúšťanie pri štarte](/sk/docs/services-autostart)
- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
