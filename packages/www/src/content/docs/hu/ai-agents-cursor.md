---
title: Cursor beállítási útmutató
description: A Cursor IDE beállítása a Rediacc infrastruktúrához a .cursorrules fájllal és a terminálintegrációval.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: hu
sourceHash: "edd35d6dee0db98a"
---

Röviden: a `.cursorrules` betölti a Rediacc környezetét a Cursor AI-jába; a terminálon keresztül pedig az AI `rdc` parancsokat futtathat az Ön valódi gépein.

## Gyors beállítás

1. Telepítse a CLI-t: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Másolja az [AGENTS.md sablont](/hu/docs/agents-md-template) a projekt gyökerébe `.cursorrules` néven
3. Nyissa meg a projektet a Cursorban

A Cursor indításkor olvassa be a `.cursorrules` fájlt. Fontos: a kontextusablak mérete korlátozott, ezért a fájl a valódi gépeiről és adattárairól szóljon, ne általános sablonszövegről.

## A .cursorrules beállítása

Hozzon létre `.cursorrules` fájlt a projekt gyökerében a Rediacc infrastruktúra leírásával. A teljes változat az [AGENTS.md sablonban](/hu/docs/agents-md-template) található.

A legfontosabb szakaszok:

- A CLI eszköz neve (`rdc`) és telepítése
- A gyakori parancsok az `--output json` kapcsolóval
- Az architektúra áttekintése (adattárak elkülönítése, Docker-démonok)

## Terminálintegráció

A Cursor a beépített terminálján keresztül futtathat `rdc` parancsokat. Gyakori minták:

### Állapot ellenőrzése

Kérje a Cursort: *„Ellenőrizze az éles kiszolgálóm állapotát”*

A Cursor ezt futtatja a terminálban:
```bash
rdc machine status prod-1 -o json
```

### Változások telepítése

Kérje a Cursort: *„Telepítse a módosított nextcloud konfigurációt”*

A Cursor ezt futtatja a terminálban:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Naplók megtekintése

Kérje a Cursort: *„Mutassa a levelezőkonténer friss naplóit”*

A Cursor ezt futtatja a terminálban:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Munkaterület-beállítások

Csapatprojektnél adja hozzá a Rediaccra vonatkozó Cursor-beállításokat a `.cursor/settings.json` fájlhoz:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Tippek

- A Cursor Composer módja jól használható többlépéses infrastrukturális feladatokhoz
- A Cursor csevegőjében a `@terminal` hivatkozással a terminál legutóbbi kimenetére utalhat
- Az `rdc --help-all` parancs teljes parancsreferenciát ad a Cursornak
- Használja a `.cursorrules` fájlt egy `CLAUDE.md` fájllal együtt, így a lehető legtöbb AI-eszközzel működik
