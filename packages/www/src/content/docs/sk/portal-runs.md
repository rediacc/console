---
title: Spustenia v portáli
description: "História za posledných 30 dní: každý príkaz spustený na strojoch, s filtrami, výsledkom, krokmi a odkazom na podrobnosti."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: sk
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Spustenia v portáli

Spustenia sú históriou príkazov na adrese **/account/console/runs**. Každý príkaz, ktorý spustí vykonávač organizácie, zanechá riadok, takže na stránke netreba zadávať žiadny stroj. Neúspešné spustenie aj spustenie, ktoré skončilo okamžite, sa v zozname zobrazujú ako každé iné.

## Filtre

Zoznam zužujú štyri filtre. Vždy je aktívny práve jeden a po jeho zmene sa zoznam začne znova od najnovšieho spustenia:

- **Moje** zobrazí spustenia, ktoré spustil prihlásený používateľ. Tento filter je vybraný hneď po otvorení stránky.
- **Tím** zobrazí spustenia tímu používateľa.
- **Bežiace** zobrazí spustenia, ktoré ešte prebiehajú.
- **Zlyhané** zobrazí spustenia, ktoré sa skončili zlyhaním.

Textové pole nad tabuľkou filtruje načítané riadky podľa príkazu, stroja alebo repozitára.

## Zoznam spustení

Riadky sú zoradené od najnovších, po 25, 50 alebo 100 na stránku, a listuje sa tlačidlami **Predchádzajúca** a **Ďalej**. Celkový počet sa nezobrazuje, pretože spočítanie všetkých spustení organizácie by stálo viac, než koľko taký údaj prinesie. Aktuálna stránka sa každých pár sekúnd načíta znova, takže riadok bežiaceho spustenia drží krok s vykonávačom bez obnovenia stránky.

Každý riadok zobrazuje:

- **Príkaz**, cestu príkazu, napríklad spustenie `repo up`.
- **Stroj**, na ktorom príkaz bežal. Pri spustení bez uvedeného stroja je prázdny.
- **Stav** ako štítok: Beží, Odpojené, Úspešné, Upozornenia, Zlyhalo, Zrušené alebo Stratené. Stratené znamená, že vykonávač prestal o spustení hlásiť, preto je jeho výsledok neznámy.
- **Spustené**, relatívny čas.
- **Kroky**, skladaný pruh pri spustení, ktoré hlásilo kroky s časmi. Po otvorení vypíše kroky od najpomalšieho.
- **Podrobnosti spustenia**, odkaz na [vlastnú stránku spustenia](/sk/docs/portal-run-detail).

Keď filtru a textu nevyhovuje žiadne spustenie, tabuľka to oznámi namiesto riadkov. Spustenia sa uchovávajú 30 dní a potom sa vymažú, takže staršia história v zozname nie je.
