---
title: "Pravidlá migrácie za behu"
description: "Čo robí rdc s --checkpoint a --skip-checkpoint v tejto verzii a čo tento prepínač doteraz vyžadoval."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: sk
sourceHash: "9bf150bef905c00f"
---

# Pravidlá migrácie za behu

> `--checkpoint` sa v tejto verzii neprijíma. Aplikácia sa spustí zo svojho disku. Táto stránka opisuje, čo sa v niektorej neskoršej verzii môže vrátiť.

| Príkaz | Účinok |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | V tejto verzii sa odmieta. Aplikácia sa spustí zo svojho disku. |
| `rdc repo push <repo> --to <machine> --checkpoint` | V tejto verzii sa odmieta. Aplikácia sa spustí zo svojho disku. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | V tejto verzii sa odmieta. Aplikácia sa spustí zo svojho disku. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | V tejto verzii sa odmieta. Aplikácia sa spustí zo svojho disku. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | V tejto verzii sa odmieta. Aplikácia sa spustí zo svojho disku. |
| `rdc repo up <repo> --skip-checkpoint` | V tejto verzii nemá žiadny účinok: aplikácia sa vždy spustí zo svojho disku. |

## V neskoršej verzii

Prepínač sa v niektorej neskoršej verzii môže vrátiť. Doteraz vyžadoval toto.

Kontrolný bod a obnovenie (CRIU) uložia stav pamäte bežiacich kontajnerov, takže pokračujú tam, kde prestali, na tom istom alebo na inom stroji. Zapína sa pre každý kontajner zvlášť a aplikácie musia zniesť prerušenie spojení, ktoré obnovenie spôsobí.

### Zapnutie štítkom

Ku každému kontajneru, ktorého stav procesov chcete zachovať, pridajte `rediacc.checkpoint=true`. Kontajnery bez štítku, napríklad databázy a cache, sa spustia nanovo a zotavia sa vlastnými mechanizmami (write-ahead log alebo súbor, do ktorého sa iba pripisuje). CRIU nainštaluje `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Capabilities pre CRIU nenastavujte ručne. `renet compose` pridá kontajneru so štítkom nevyhnutné minimum: malú sadu ďalších capabilities, vypnuté obmedzenie AppArmor a používateľský menný priestor hostiteľa. Kontajnery bez štítku si ponechajú prísnejšie predvolené nastavenie. Predvolený seccomp profil Dockera zostáva v platnosti.

### Postupy s kontrolným bodom

`repo up` obnoví údaje kontrolného bodu automaticky, ak existujú. Obraz pamäte sa obnoví len vtedy, keď na disku od jeho vytvorenia nič nebežalo. Inak sa aplikácia spustí zo svojho disku a rdc to oznámi. Obnovenie rešpektuje `depends_on` v compose: najprv sa spustia databázy a počká sa, kým budú v poriadku, potom sa obnovia aplikačné kontajnery so štítkom.

Obnovené procesy, ktoré si držia adresy rodiča, sa namiesto toho dostanú na vlastné služby forku, takže používajú údaje forku a nikdy nie údaje rodiča.

### Aplikácie, ktoré prežijú obnovenie

- **Spojenia TCP sú po obnovení neplatné.** Žiadny podporovaný postup nezachová nadviazané spojenia, preto musí každé trvalé spojenie (pooly databázových spojení, websockety, fronty) ošetriť `ECONNRESET` a znova sa pripojiť.
- Používajte knižnice s poolom spojení, ktoré sa znova pripájajú automaticky.
- Pridajte poistku pre chyby neplatných socketov vyvolané vnútri knižníc, napríklad obsluhu `uncaughtException` v Node.js.
- Pravidlá reštartu nemeňte. Spravujú sa automaticky.
- K iným službám sa pripájajte cez názov služby, nie cez názvy DNS Dockera.

[Šablóna heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) je referenčná implementácia.

### Obmedzenia vytvárania a obnovenia kontrolných bodov

Kontrolné body majú tieto obmedzenia:

- **Jadro.** Linux 6.1 alebo novší na oboch strojoch.
- **Sieť hostiteľa.** Pre kontajnery s vlastnou konfiguráciou siete sa kontrolný bod vytvoriť nedá.
- **Pamäť.** Kontrolný bod je taký veľký ako rezidentná pamäť procesu. Proces, ktorý má v cache 4 GB, vytvorí kontrolný bod s veľkosťou 4 GB.
- **Fork za behu na tom istom stroji.** `rdc repo fork <name> --tag <tag> --checkpoint` a následne `rdc repo up` funguje, kým rodič beží. Obnovené procesy sa presmerujú z adries rodiča na vlastné adresy forku, ale prvé opätovné použitie obnoveného spojenia TCP aj tak zlyhá.

## Súvisiace

- [Pravidlá Rediacc](/sk/docs/rules-of-rediacc)
- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Repozitáre](/sk/docs/repositories)
- [Tutoriál o migrácii za behu](/sk/docs/tutorial-live-migration)
