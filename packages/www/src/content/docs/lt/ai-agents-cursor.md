---
title: Cursor sąrankos vadovas
description: Sukonfigūruokite Cursor IDE darbui su Rediacc infrastruktūra, naudodami .cursorrules ir terminalo integraciją.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: lt
sourceHash: "edd35d6dee0db98a"
---

Trumpai: `.cursorrules` įkelia Rediacc kontekstą į Cursor DI, o per terminalą jis gali vykdyti `rdc` komandas jūsų tikruose įrenginiuose.

## Greita sąranka

1. Įdiekite CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Nukopijuokite [AGENTS.md šabloną](/lt/docs/agents-md-template) į projekto šakninį aplanką pavadinimu `.cursorrules`
3. Atverkite projektą programoje Cursor

Cursor nuskaito `.cursorrules` paleidimo metu. Atminkite, kad konteksto langas ribotas, todėl faile aprašykite savo tikrus įrenginius ir saugyklas, o ne bendrus šablonus.

## .cursorrules konfigūracija

Projekto šakniniame aplanke sukurkite `.cursorrules` su Rediacc infrastruktūros kontekstu. Visą variantą rasite [AGENTS.md šablone](/lt/docs/agents-md-template).

Svarbiausi skyriai, kuriuos verta įtraukti:

- CLI įrankio pavadinimas (`rdc`) ir diegimas
- Dažnos komandos su parinktimi `--output json`
- Architektūros apžvalga (saugyklų izoliacija, Docker demonai)

## Terminalo integracija

Cursor gali vykdyti `rdc` komandas per integruotą terminalą. Dažni atvejai:

### Būsenos tikrinimas

Paprašykite Cursor: *"Check the status of my production server"*

Cursor terminale vykdo:
```bash
rdc machine status prod-1 -o json
```

### Pakeitimų diegimas

Paprašykite Cursor: *"Deploy the updated nextcloud config"*

Cursor terminale vykdo:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Žurnalų peržiūra

Paprašykite Cursor: *"Show me the recent mail container logs"*

Cursor terminale vykdo:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Darbo srities nustatymai

Komandiniams projektams į `.cursor/settings.json` pridėkite Rediacc skirtus Cursor nustatymus:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Patarimai

- Cursor Composer režimas gerai tinka kelių žingsnių infrastruktūros užduotims
- Cursor pokalbyje naudokite `@terminal`, kad nurodytumėte naujausią terminalo išvestį
- Komanda `rdc --help-all` pateikia Cursor visą komandų žinyną
- Derinkite `.cursorrules` su `CLAUDE.md` failu, kad veiktų su kuo daugiau DI įrankių
