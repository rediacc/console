---
title: "Automatické spouštění a obnova"
description: "Jak se repozitáře samy spouštějí při startu stroje, jak pravidelná kontrola obnovuje repozitáře, které vypadnou později, a jak zjistit stav obnovy."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: cs
sourceHash: "03b14ffb143cdc05"
---

# Automatické spouštění a obnova

Repozitáře se zapnutým automatickým spouštěním se při startu stroje spustí samy. Když některý později vypadne, pravidelná kontrola ho vrátí do provozu bez výzvy a bez ručního restartu. Zapnutí a vypnutí popisuje stránka [Automatické spouštění při startu](/cs/docs/services-autostart).

## Jak automatické spouštění funguje

Zapnutí automatického spouštění přidá k šifrovanému svazku repozitáře náhodný soubor s klíčem jako druhý způsob odemknutí, takže ho stroj připojí bez klíče disku. Klíč disku funguje dál beze změny. Při startu jednotka `rediacc-autostart.service` připojí každý repozitář s automatickým spouštěním, spustí jeho démona Dockeru a spustí hook `up()` z Rediaccfile. Při vypínání spustí `down()`, zastaví Docker a zavře svazky.

> **Bezpečnostní upozornění:** soubor s klíčem otevře repozitář bez klíče disku. Kdokoli s oprávněním root na stroji může repozitáře s automatickým spouštěním připojit. Než automatické spouštění zapnete u citlivých repozitářů, zvažte to podle svého modelu hrozeb.

Repozitáře vytvořené dříve, než existovalo rychlé odemknutí souborem s klíčem, se připojují o několik sekund déle, protože se pokaždé odvozuje klíč. Jejich převod je úkol obsluhy přímo na stroji a repozitář při něm musí být odpojený.

## Pravidelná kontrola

Automatické spouštění proběhne jednou za každý start a hlídací mechanismus routeru restartuje jen kontejnery uvnitř připojeného repozitáře s běžícím démonem Dockeru. Zbytek pokrývá pravidelná kontrola. Jednotka `rediacc-autostart-reconcile.timer` se spouští přibližně každé 3 minuty a u každého repozitáře s automatickým spouštěním zjišťuje:

1. Je svazek připojený?
2. Běží jeho démon Dockeru?
3. Běží jeho služby?

Když je některá odpověď záporná, pravidelná kontrola pomocí souboru s klíčem připojí svazek, spustí démona a zavolá `up()`. Repozitáře v pořádku, repozitáře, se kterými právě pracuje běžící [studená záloha](/cs/docs/backup-restore-cold), a repozitáře v čekací době před dalším pokusem se přeskakují.

| Vrstva | Řeší |
|-------|---------|
| Hlídací mechanismus routeru | Kontejner, který spadl uvnitř zdravého repozitáře |
| Pravidelná kontrola | Repozitář, jehož svazek nebo démon Dockeru přestal být dostupný |

## Čekací doba a značky selhání

Repozitář, který se nepodaří obnovit, se zkouší znovu s rostoucími prodlevami.

| Počet selhání | Čekání před dalším pokusem |
|---------------|------------------------------|
| 1 | 1 minuta |
| 2 | 2 minuty |
| 3 | 5 minut |
| 4 | 15 minut |
| 5 | 30 minut |
| 6 a více | 60 minut |

Po 5 selháních za sebou zapíše pravidelná kontrola soubor se značkou a zaznamená chybu. Značka přetrvá i rotaci logů a znamená, že repozitář potřebuje zásah obsluhy. Automatická obnova pokračuje dál, s jedním pokusem každých 60 minut. Po úspěšném obnovení se značka odstraní.

Časté příčiny:

- Nedůvěryhodná nebo prošlá licence repozitáře.
- Odstraněný soubor s klíčem, takže bez klíče disku nelze repozitář připojit.
- Vadný Rediaccfile, například chyba syntaxe nebo `up()`, který vždy selže.

## Zjištění stavu obnovy

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Každý soubor se značkou je pojmenován podle GUID repozitáře. Název k němu najdete pomocí `rdc repo list`. Po odstranění příčiny následuje další pokus do 60 minut. Má-li to časovač zkusit už při příštím spuštění, odstraňte značku i uložené čekání:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Související

- [Automatické spouštění při startu](/cs/docs/services-autostart)
- [Zálohování a obnova](/cs/docs/backup-restore)
