---
title: Běhy v portálu
description: "Historie za posledních 30 dní: každý příkaz spuštěný na strojích, s filtry, výsledkem, kroky a odkazem na podrobnosti."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: cs
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Běhy v portálu

Běhy jsou historie příkazů na adrese **/account/console/runs**. Každý příkaz, který spustí vykonavatel organizace, po sobě nechá řádek, takže na stránce není potřeba zadávat stroj. Neúspěšný běh i běh, který skončil okamžitě, se zobrazují stejně jako ostatní.

## Filtry

Seznam zužují čtyři filtry. Aktivní je vždy právě jeden a jeho změnou se seznam načte znovu od nejnovějšího běhu:

- **Moje** zobrazuje běhy spuštěné přihlášeným uživatelem. Po otevření stránky je vybraný.
- **Tým** zobrazuje běhy týmu uživatele.
- **Běžící** zobrazuje běhy, které ještě probíhají.
- **Neúspěšné** zobrazuje běhy, které skončily selháním.

Textové pole nad tabulkou filtruje načtené řádky podle příkazu, stroje nebo repozitáře.

## Seznam běhů

Řádky jsou seřazené od nejnovějšího, po 25, 50 nebo 100 na stránku, a listuje se jimi tlačítky **Předchozí** a **Další**. Celkový počet stránka nezobrazuje, protože spočítání všech běhů organizace by se kvůli tomuto seznamu nevyplatilo. Aktuální stránka se každých několik sekund načítá znovu, takže běžící řádek drží krok s vykonavatelem bez obnovení stránky.

Každý řádek ukazuje:

- **Příkaz**, cestu příkazu, například běh `repo up`.
- **Stroj**, na kterém příkaz běžel. U běhu, který žádný nejmenoval, je pole prázdné.
- **Stav** jako štítek: Běží, Odpojeno, Úspěch, Varování, Selhání, Zrušeno nebo Ztraceno. Ztraceno znamená, že vykonavatel přestal běh hlásit, takže jeho výsledek není známý.
- **Začátek** jako relativní čas.
- **Kroky**, skládaný pruh u běhu, který nahlásil časované kroky. Po otevření se vypíšou od nejpomalejšího.
- **Podrobnosti běhu**, odkaz na [samostatnou stránku běhu](/cs/docs/portal-run-detail).

Když filtru a textu neodpovídá žádný běh, tabulka to místo řádků oznámí. Běhy se uchovávají 30 dní a pak se odstraní, takže starší historie v seznamu není.
