---
title: "Studené snímky"
description: "Zastavte repozitár na čas zmrazenia, aby bol uložený obraz konzistentný na úrovni aplikácie, a zistite, čo studený beh odmietne."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: sk
sourceHash: "2836918c2216fdac"
---

# Studené snímky

Horúca snímka je konzistentná ako po páde: zodpovedá stavu po výpadku napájania a nespôsobí žiadny výpadok. Väčšina databáz a frontov sa z takého stavu zotaví. Studená snímka pred zmrazením zastaví kontajnery repozitára, takže aplikácia otvorí obraz bez predchádzajúceho zotavovania. Za túto istotu zaplatíte krátkym výpadkom.

```bash
rdc backup snapshot my-app --cold
```

## Čo robí studený beh

Pre každý vybraný repozitár:

1. Zastaví jeho kontajnery cez funkciu `down()` v Rediaccfile.
2. Zapíše údaje repozitára na disk.
3. Overí, že sa kontajnery zastavili.
4. Okamžite vytvorí kópiu repozitára k danému okamihu.
5. Kontajnery znova spustí.

Nahrávanie sa začne až vtedy, keď všetky repozitáre znova bežia. Výpadok tvorí iba zastavenie a spustenie a s veľkosťou repozitára nerastie, pretože kópia trvá rovnako krátko pri akejkoľvek veľkosti. Snímka repozitára bez bežiacich kontajnerov nespôsobí žiadny výpadok.

Typické trvanie zastavenia a spustenia jedného repozitára: 5-15 s pri malom, 20-45 s pri webovej aplikácii s cache, 60-120 s pri databáze s frontami a poštou. Repozitáre sa reštartujú súbežne, takže celkové trvanie behu závisí od stroja.

## Čo studený beh odmietne

Studený beh sa nikdy potichu nezmení na horúci.

- **Kontajnery, ktoré sa nezastavili.** Repozitár sa odmietne. Ak sa zastavenie nedá overiť, považuje sa za nezastavený.
- **Nečitateľná licencia.** Takýto repozitár sa preskočí bez zastavenia. Ak nie je čitateľná žiadna, beh sa odmietne skôr, než sa čokoľvek zastaví.
- **Druhý studený beh na tom istom dátovom úložisku.** Obsadený zámok ho rovno odmietne.

Ak sa beh preruší, kým sú kontajnery zastavené, kontajnery sa pred jeho ukončením znova spustia. Ak beh zanikol, spustí ich obnova stroja.

## Kontrola výsledku

Ak po snímke zlyhá `up()`, kontajnery sa reštartujú priamo a strážny proces to skúša znova, kým nezačnú bežať, bez ohľadu na ich pravidlo reštartu.

1. Spustite `rdc machine status <machine> --containers` a porovnajte výsledok s očakávaným zoznamom.
2. Prečítajte posledný riadok záznamu behu, `Cold backup: post-snapshot restart summary`. Neprázdne `failed_repos` uvádza repozitáre, ktoré treba skontrolovať.

## Prekrývajúce sa plány

Beh, ktorý trvá dlhšie než interval plánu, nezaradí do poradia ďalší. Spustenia časovača počas behu sa zahodia, bez upozornenia a bez dobehnutia, a `Persistent=true` ich nezopakuje. Príkazom `systemctl show <unit> -p ActiveEnterTimestamp` zistíte, či sa služba neaktivuje dlhšie, než by mala. Ak má prebehnúť každý cyklus, použite namiesto `OnCalendar` voľbu `OnUnitInactiveSec`, ktorá každý beh spustí po skončení predchádzajúceho, pričom sa čas spustenia počas dňa posúva.

## Horúca alebo studená

| | Horúca | Studená |
|---|-----|------|
| Konzistencia | Ako po páde | Na úrovni aplikácie |
| Výpadok | Žiadny | Zastavenie a spustenie každého repozitára |
| Frekvencia | Každú hodinu alebo častejšie | Denne alebo týždenne |

Obe zapisujú do toho istého úložiska blokov a údaje, ktoré sú v oboch, sa ukladajú iba raz. Repozitár môže mať hodinovú horúcu stratégiu a zároveň týždennú studenú. Stratégie nájdete na stránke [Plánované zálohy](/sk/docs/backup-restore-schedules).

## Súvisiace

- [Zálohovacie snímky](/sk/docs/backup-restore-snapshots)
- [Automatické spúšťanie a obnova](/sk/docs/autostart-recovery)
