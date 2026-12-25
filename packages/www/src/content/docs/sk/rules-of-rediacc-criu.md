---
title: "Pravidlá migrácie za behu"
description: "Označte kontajnery štítkom pre kontrolný bod a obnovenie a píšte aplikácie, ktoré obnovenie prežijú."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: sk
sourceHash: "2ad4f41271fe5115"
---

# Pravidlá migrácie za behu

Kontrolný bod a obnovenie (CRIU) uložia stav pamäte bežiacich kontajnerov, takže pokračujú tam, kde prestali, na tom istom alebo na inom stroji. Zapína sa pre každý kontajner zvlášť a aplikácie musia zniesť prerušenie spojení, ktoré obnovenie spôsobí.

## Zapnutie štítkom

Ku každému kontajneru, ktorého stav procesov chcete zachovať, pridajte `rediacc.checkpoint=true`. Kontajnery bez štítku, napríklad databázy a cache, sa spustia nanovo a zotavia sa vlastnými mechanizmami (write-ahead log alebo súbor, do ktorého sa iba pripisuje). CRIU nainštaluje `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Capabilities pre CRIU nenastavujte ručne. `renet compose` pridá kontajneru so štítkom nevyhnutné minimum: malú sadu ďalších capabilities, vypnuté obmedzenie AppArmor a používateľský menný priestor hostiteľa. Kontajnery bez štítku si ponechajú prísnejšie predvolené nastavenie. Predvolený seccomp profil Dockera zostáva v platnosti.

## Postupy s kontrolným bodom

| Príkaz | Účinok |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Pred zastavením uloží stav procesov. Ďalší `repo up` ho obnoví. Toto je hlavný postup na tom istom stroji. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Zachytí stav pamäte a disku kontajnerov so štítkom a prenesie zväzok. Obnovíte na cieli. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Naklonuje stav bežiaceho rodiča do forku. `repo up` vo forku ho obnoví, kým rodič beží ďalej. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Presunie repozitár aj so stavom procesov. |
| `rdc repo up <repo> --skip-checkpoint` | Ignoruje uložený stav a spustí všetko nanovo. |

`repo up` obnoví údaje kontrolného bodu automaticky, ak existujú. Obnovenie rešpektuje `depends_on` v compose: najprv sa spustia databázy a počká sa, kým budú v poriadku, potom sa obnovia aplikačné kontajnery so štítkom.

Obnovené procesy, ktoré si držia adresy rodiča, sa namiesto toho dostanú na vlastné služby forku, takže používajú údaje forku a nikdy nie údaje rodiča.

## Aplikácie, ktoré prežijú obnovenie

- **Spojenia TCP sú po obnovení neplatné.** Žiadny podporovaný postup nezachová nadviazané spojenia, preto musí každé trvalé spojenie (pooly databázových spojení, websockety, fronty) ošetriť `ECONNRESET` a znova sa pripojiť.
- Používajte knižnice s poolom spojení, ktoré sa znova pripájajú automaticky.
- Pridajte poistku pre chyby neplatných socketov vyvolané vnútri knižníc, napríklad obsluhu `uncaughtException` v Node.js.
- Pravidlá reštartu nemeňte. Spravujú sa automaticky.
- K iným službám sa pripájajte cez názov služby, nie cez názvy DNS Dockera.

[Šablóna heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) je referenčná implementácia.

## Súvisiace

- [Pravidlá Rediacc](/sk/docs/rules-of-rediacc)
- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Repozitáre](/sk/docs/repositories)
- [Tutoriál o migrácii za behu](/sk/docs/tutorial-live-migration)
