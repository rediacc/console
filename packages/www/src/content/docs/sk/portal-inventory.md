---
title: "Inventár v portáli"
description: "Na prvý pohľad vidíte, či je každý server v poriadku: stavová karta pre každý stroj a využitie úložiska záloh, strojov a AI kreditov."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: sk
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Inventár v portáli

Inventár je domovská stránka portálu na **/account/dashboard**. Na prvý pohľad odpovedá na dve otázky: koľko z balíka sa využíva a či je každý stroj v poriadku.

## Pás využitia

Pás nad kartami obsahuje tri dlaždice v tomto poradí:

- **Úložisko záloh** ukazuje, koľko hosťovaného priestoru na zálohy z kvóty balíka je využitého. Keď stroje za posledných 24 hodín hlásia neúspešné zálohy, dlaždica doplní ich počet a počet strojov, ktoré odpovedali.
- **Stroje** ukazuje, koľko strojov sa počíta z počtu, ktorý balík pokrýva, a koľko z nich je nových. Nový stroj sa začne počítať po 7 dňoch.
- **AI kredity** ukazuje zostávajúce kredity alebo `Používa sa váš vlastný poskytovateľ`, keď organizácia používa vlastného poskytovateľa modelov.

Každá dlaždica sa vyplní, keď príde jej vlastná odpoveď, takže pomalá odpoveď nikdy neblokuje ostatné.

## Karty strojov

Pod pásom má každý stroj z odomknutej konfigurácie jednu kartu. Karta stroja, ktorý je online, zobrazuje:

- Ukazovatele **Dátové úložisko**, **Pamäť** a **Kontajnery**.
- Operačný systém, počet vCPU a čas behu.
- Repozitáre zoskupené podľa stavu: bežiace, pripojené alebo zastavené.
- **Zálohy**: počet zálohovaných a overených repozitárov, vek posledného behu a varovanie, keď bežiaci repozitár nemá zálohu.
- Štítky s certifikátmi a dátumom, keď najbližší vyprší, s poslednou kontrolou úložiska (scrub) a s platnými licenciami.

Stroj, ktorý neodpovedá, má kartu Offline s radou skontrolovať, či je zapnutý a dostupný. Tlačidlo obnovenia na karte znova načíta iba tento stroj. **Zobraziť stroj** otvorí vlastnú stránku stroja.

Karty potrebujú odomknutú konfiguráciu. Kým je zamknutá, stránka namiesto nich zobrazí upozornenie o zamknutí. Keď balík neobsahuje webovú konzolu, stránka zobrazí odkaz na balík, a keď odomknutá konfigurácia neobsahuje žiadny stroj, stránka to uvedie.

## Stránka stroja alebo repozitára

Obe stránky sa začínajú tým, v akom stave veci sú. Čísla pochádzajú priamo zo stroja, niekoľko sekúnd po otvorení stránky.

Nižšie sú veci, ktoré ľudia robia najčastejšie, napríklad kópia, záloha s testom alebo pohľad do logu. Tento stroj alebo repozitár je už vyplnený. Potom stránka stroja uvádza jeho repozitáre a stránka repozitára ukazuje jeho posledné spustenia. Úplný zoznam príkazov sa otvorí z riadka ešte nižšie.

**Názvy bez aplikácie** uvádza repozitáre, ktoré nastavenia uvádzajú pre stroj a ktoré stroj nemá. **Odstrániť názov** stroj ešte raz skontroluje a pred akoukoľvek zmenou si vyžiada potvrdenie.

## Požiadanie o viac

Každá dlaždica využitia má pre správcov organizácie tlačidlo **Požiadať o viac**. Otvorí dialóg, ktorý sa opýta na požadované množstvo a voliteľnú poznámku. Odoslaním sa žiadosť podá a dlaždica potom namiesto tlačidla zobrazuje čakajúce množstvo. Pre každý druh môže byť naraz otvorená iba jedna žiadosť.
