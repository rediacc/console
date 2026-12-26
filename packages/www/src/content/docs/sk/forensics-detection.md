---
title: "Forenzika: detekcia"
description: "Ako forenzika označí neobvyklú prevádzku, prepne repozitár na úplné zachytávanie a upozorní vlastníkov a správcov."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: sk
sourceHash: "1863590d94209bbb"
---

# Forenzika: detekcia

Samotné zachytávanie ukáže, čo sa stalo, až keď sa niekto pozrie. Detekcia sleduje záznamy priebežne, takže repozitár, ktorý začne odosielať údaje von, sa označí ešte počas toho. Každý repozitár sa porovnáva s vlastnou históriou, nikdy s pevným prahom pre všetky. V účtoch hosťovaných v Rediacc je detekcia plánovaná a zatiaľ nie je dostupná.

## Spúšťač pri špičke

Na každej úrovni zachytávania spúšťač sleduje odchádzajúce bajty za minútu. Keď jedna minúta presiahne desaťnásobok kĺzavého priemeru repozitára a zároveň 50 MiB, repozitár sa na 24 hodín prepne na zachytávanie `full`. Spúšťač najprv potrebuje 24 hodín pozorovania. Minúta, ktorá ho spustila, sa do priemeru nezapočíta, takže jeden únik údajov nemôže zvýšiť základnú hodnotu, ktorá má zachytiť ten ďalší.

Spúšťač beží na stroji, takže reaguje okamžite, aj bez pripojenia.

## Detektory na strane servera

Server účtov spúšťa nad prichádzajúcimi záznamami vlastné detektory, takže detekcia prežije aj napadnutý stroj. Jednotlivé záznamy nečíta žiadny jazykový model.

| Detektor | Čo hľadá |
|---|---|
| Základné hodnoty podľa hodiny v týždni | Bajty, spojenia, ciele, názvy DNS a procesy mimo obvyklého rytmu repozitára v danej hodine |
| Nový tok | Tok, ktorý sa nepodobá na doterajšie toky |
| Odľahlé dávky | Dávku tokov vyhodnotenú ako odľahlú, s vlastnosťami, ktoré skóre spôsobili |
| Prvý výskyt | Proces, ktorý otvára citlivý súbor, aký predtým neotvoril |

Každý nález uvádza dôvody, ktoré ho vyvolali, a jeho vysvetlenie sa skladá z týchto dôvodov.

## Upozornenia

Z nálezu vznikne upozornenie v portáli a e-mail vlastníkom, správcom a bezpečnostnému kontaktu. Nález na stroji bez pripojenia prepne repozitár tohto stroja na `full` a doručí sa po obnovení spojenia s pôvodným časom detekcie.

## Aktualizácie detektorov

Parametre detektorov sa dodávajú ako podpísané balíky súborov a nepodpísaný alebo starší balík sa odmietne. Inštalácie izolované od internetu dostanú rovnaký podpísaný balík cez `rdc server bundle`, ak nezadáte `--no-models`.

## Ďalšie kroky

1. Otvorte vyšetrovanie repozitára a pozrite si označené toky na časovej osi.
2. Vyhláste incident, aby sa dôkazy zmrazili ([Reakcia na incidenty](/sk/docs/incident-response)).

## Súvisiace

- [Forenzika](/sk/docs/forensics)
- [Reakcia na incidenty](/sk/docs/incident-response)
