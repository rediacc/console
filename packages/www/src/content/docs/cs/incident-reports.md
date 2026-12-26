---
title: "Zprávy o incidentu: po fázích, podepsané a ověřitelné"
description: "Vytvořte včasné varování, oznámení a závěrečnou zprávu o incidentu jako JSON, STIX 2.1 nebo PDF, podepsané a ověřitelné, s poli namapovanými na NIS2 a GDPR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: cs
sourceHash: "e5e95424f08100dd"
---

# Zprávy o incidentu

Vyhlášený incident ([Reakce na incident](/cs/docs/incident-response)) vede ke třem postupným zprávám, které se podávají regulačnímu úřadu. Tyto zprávy jsou plánované a na účtech, které hostuje Rediacc, zatím nejsou dostupné. Rediacc vytváří dokumenty z důkazů. Zda je incident významný nebo podléhá hlášení, posuzuje nadále zákazník, a každá zpráva to uvádí. Rediacc za zákazníka nic nepodává.

## Fáze

Každá fáze přebírá oddíly té předchozí.

| Fáze | Lhůta | Přidává |
|---|---|---|
| Včasné varování | 24 hodin od zjištění | Záhlaví, časovou osu, indikátory kompromitace, podezření na úmyslné zavinění a přeshraniční dopad |
| Oznámení | 72 hodin od zjištění | Počáteční posouzení, dopad na data a techniky ATT&CK |
| Závěrečná | Jeden kalendářní měsíc po oznámení | Hlavní příčinu a zmírňující kroky |

Závěrečná zpráva navazuje na oznámení, proto nejprve vytvořte oznámení. Každé zjištění uvádí, odkud je známé: pozorováno v důkazech, zadáno zákazníkem, nebo odvozeno. Odvozené zjištění nese míru jistoty a zdůvodnění. Posouzení, kategorie údajů, členské státy, předpokládaná příčina, přijatá opatření, kontaktní místo a techniky se před vytvořením zadávají na stránce incidentu.

## Vytvoření zprávy

Tam, kde jsou zprávy dostupné, se vytvářejí takto:

1. Otevřete stránku incidentu a vyplňte údaje zákazníka pro danou fázi.
2. Stáhněte fázi v potřebném formátu, nebo spusťte:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` se uplatní jen s `--stage` a výchozí hodnota je `json`. Soubor se jmenuje podle identifikátoru zprávy.

| Formát | Použití |
|---|---|
| JSON | Kanonická, ověřitelná podoba |
| STIX 2.1 | Balíček indikátorů pro nástroje zpracovávající informace o hrozbách |
| PDF | Čitelný dokument s upozorněním, QR kódem a hashem zprávy v zápatí každé stránky |

Zprávy v PDF jsou k dispozici ve všech jazycích webu.

## Ověření zprávy

Každá zpráva je podepsaná, takže se pozná jakákoli změna po podpisu. Existují tři kontroly:

- **Ověřovací stránka.** QR kód v PDF otevře `/account/verify/report/<id>`. Kontrola běží v prohlížeči a nic se nenahrává. Soubor JSON se kontroluje celý. U PDF lze porovnat jen hash zprávy, proto ověřte JSON, ze kterého vzniklo.
- **CLI.** Pro zprávu v JSON:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Příkaz skončí s kódem `1`, když obsah nebo podpis nesouhlasí.
- **Razítko důkazů.** Uvnitř každé zprávy je výsledek akce **Ověřit důkazy** pro dané období.

## Mapování polí

Pole zpráv odpovídají čl. 23 odst. 4 NIS2 a čl. 33 odst. 3 GDPR, takže se obsah přenáší bez přepisování. Šablona DORA pro závažný incident (prováděcí nařízení (EU) 2025/302, příloha I) je samostatná sada zpráv s vlastními číslovanými poli a z fází NIS2 se nemapuje. Například okamžik zjištění odpovídá čl. 23 odst. 4 písm. a) NIS2 a čl. 33 odst. 1 GDPR a chronologie čl. 23 odst. 4 písm. d) a čl. 33 odst. 3 písm. a). Pole, které v některém z předpisů nemá protějšek, uvádí proč.

## Co zpráva netvrdí

- Záznamy o tocích dokazují objem a cíl, nikoli obsah.
- Zda je incident významný nebo podléhá hlášení, posuzuje zákazník.

## Související

- [Reakce na incident](/cs/docs/incident-response)
- [Forenzní analýza](/cs/docs/forensics)
- [Reakce na bezpečnostní incident](/cs/docs/security-incident-response)
