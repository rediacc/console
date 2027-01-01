---
title: "Pravidlá migrácie za behu"
description: "Pamäť kontajnerov sa v tejto verzii neukladá: čo robí --checkpoint a čo to znamená pre aplikáciu."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: sk
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Pravidlá migrácie za behu

> Pamäť bežiacich kontajnerov sa v tejto verzii neukladá ani neobnovuje. Každá aplikácia sa spustí zo svojho disku.

| Príkaz | Účinok |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | V tejto verzii sa odmieta. Aplikácia sa spustí zo svojho disku. |
| `rdc repo push <repo> --to <machine> --checkpoint` | V tejto verzii sa odmieta. Aplikácia sa spustí zo svojho disku. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | V tejto verzii sa odmieta. Aplikácia sa spustí zo svojho disku. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | V tejto verzii sa odmieta. Aplikácia sa spustí zo svojho disku. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | V tejto verzii sa odmieta. Aplikácia sa spustí zo svojho disku. |
| `rdc repo up <repo> --skip-checkpoint` | V tejto verzii nemá žiadny účinok: aplikácia sa vždy spustí zo svojho disku. |
| `renet hub start --checkpoint` a štítok `rediacc.hub.checkpoint` | V tejto verzii nemá žiadny účinok: nečinný kontajner sa odstráni a jeho pracovný priestor zostáva. |
| Štítok `rediacc.checkpoint=true` | V tejto verzii nemá žiadny účinok: nič neukladá a nedáva kontajneru žiadne ďalšie práva. Spustenie aplikácie to oznámi. |

## Čo to znamená pre aplikáciu

- **Pamäť sa končí zastavením.** Čo kontajner drží len v pamäti, je po zastavení, presune alebo spustení na inom stroji preč a fork to nedostane. Čo musí prežiť, ukladajte do zväzku.
- **Končia sa aj spojenia.** Každé trvalé spojenie (pooly databázových spojení, websockety, fronty) sa musí samo znova pripojiť. Používajte knižnice, ktoré to robia.
- **Kópia bežiacej aplikácie** obsahuje to, čo je v tej chvíli na disku, ako po výpadku prúdu. Ak má kópia obsahovať všetko, aplikáciu najprv zastavte.
- **Práva.** Služba, ktorá sama pre seba potrebuje capability ako `NET_ADMIN`, ju uvedie vo svojom súbore compose pomocou `cap_add`. Ktoré sa prijímajú, opisujú [Štítky pre capabilities](/sk/docs/services-privileges#capability-labels).
- **Pravidlá reštartu** sa spravujú automaticky. Nemeňte ich.
- **Adresy.** K iným službám sa pripájajte cez názov služby, nie cez názvy DNS Dockera.

## Pamäť uložená staršou verziou

Aplikácia môže mať stále pamäť, ktorú uložila staršia verzia. Ďalšie spustenie ju nepoužije: odloží ju nabok vo zväzku a aplikácia sa spustí zo svojho disku. Pri spustení sa vypíše príkaz, ktorý ju vymaže.

## Súvisiace

- [Pravidlá Rediacc](/sk/docs/rules-of-rediacc)
- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Repozitáre](/sk/docs/repositories)
- [Tutoriál o migrácii za behu](/sk/docs/tutorial-live-migration)
