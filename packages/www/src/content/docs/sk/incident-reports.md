---
title: "Správy o incidentoch: po etapách, podpísané a overiteľné"
description: "Vytvorte včasné varovanie, oznámenie a záverečnú správu o incidente ako JSON, STIX 2.1 alebo PDF, podpísané a overiteľné, s poľami priradenými k NIS2 a GDPR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: sk
sourceHash: "e5e95424f08100dd"
---

# Správy o incidentoch

K vyhlásenému incidentu ([Reakcia na incidenty](/sk/docs/incident-response)) vznikajú tri správy po etapách, ktoré sa podávajú regulačnému orgánu. Tieto správy sú plánované a v účtoch hosťovaných v Rediacc zatiaľ nie sú dostupné. Rediacc tieto dokumenty vytvorí z dôkazov. Či je incident závažný alebo či podlieha oznámeniu, posudzuje zákazník a každá správa to uvádza. Rediacc v mene zákazníka nič nepodáva.

## Etapy

Každá etapa preberá oddiely predchádzajúcej.

| Etapa | Lehota | Pridáva |
|---|---|---|
| Včasné varovanie | 24 hodín od zistenia | Záhlavie, časovú os, indikátory kompromitácie, podozrenie na úmyselný útok a cezhraničný dosah |
| Oznámenie | 72 hodín od zistenia | Prvotné posúdenie, vplyv na údaje a techniky ATT&CK |
| Záverečná správa | Jeden kalendárny mesiac po oznámení | Základnú príčinu a opatrenia na zmiernenie |

Záverečná správa nadväzuje na oznámenie, preto najprv vytvorte oznámenie. Pri každej skutočnosti je uvedené, odkiaľ je známa: zistená v dôkazoch, zadaná zákazníkom alebo odvodená. Odvodená skutočnosť má uvedenú mieru istoty a dôvod. Posúdenie, kategórie údajov, členské štáty, predpokladaná príčina, prijaté opatrenia, kontaktné miesto a techniky sa zadávajú na stránke incidentu pred vytvorením správy.

## Vytvorenie správy

Tam, kde sú správy dostupné, sa vytvárajú takto:

1. Otvorte stránku incidentu a vyplňte vstupy zákazníka pre danú etapu.
2. Stiahnite etapu v potrebnom formáte alebo spustite:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` sa uplatní iba spolu s `--stage` a predvolená hodnota je `json`. Súbor sa pomenuje podľa ID správy.

| Formát | Použitie |
|---|---|
| JSON | Základná, overiteľná podoba |
| STIX 2.1 | Balík indikátorov pre nástroje spravodajstva o hrozbách |
| PDF | Čitateľný dokument s vyhlásením o obmedzeniach, QR kódom a hashom správy v každej päte |

Správy vo formáte PDF sú k dispozícii vo všetkých jazykoch webovej stránky.

## Overenie správy

Každá správa je podpísaná, takže sa odhalí akákoľvek zmena po podpísaní. Existujú tri kontroly:

- **Overovacia stránka.** QR kód v PDF otvorí `/account/verify/report/<id>`. Kontrola prebieha v prehliadači a nič sa nenahráva. Súbor JSON sa skontroluje celý. PDF sa dá porovnať iba s hashom správy, preto overte JSON, z ktorého vzniklo.
- **CLI.** Pre správu vo formáte JSON:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Ak nesedí obsah alebo podpis, príkaz skončí s kódom `1`.
- **Pečiatka dôkazov.** V každej správe je výsledok akcie **Overiť dôkazy** pre dané časové okno.

## Priradenie polí

Polia správy zodpovedajú článku 23 ods. 4 NIS2 a článku 33 ods. 3 GDPR, takže obsah prenesiete bez prepisovania. Šablóna pre závažné incidenty podľa DORA (vykonávacie nariadenie (EÚ) 2025/302, príloha I) je samostatná sada správ s vlastnými číslovanými poľami a z etáp NIS2 sa neodvodzuje. Napríklad čas zistenia zodpovedá článku 23 ods. 4 písm. a) NIS2 a článku 33 ods. 1 GDPR a chronológia článku 23 ods. 4 písm. d) a článku 33 ods. 3 písm. a). Pole, ktoré v niektorom predpise nemá náprotivok, uvádza dôvod.

## Čo správa netvrdí

- Záznamy o sieťových tokoch dokazujú objem a cieľ, nie obsah.
- Či je incident závažný alebo či podlieha oznámeniu, posudzuje zákazník.

## Súvisiace

- [Reakcia na incidenty](/sk/docs/incident-response)
- [Forenzika](/sk/docs/forensics)
- [Reakcia na bezpečnostné incidenty](/sk/docs/security-incident-response)
