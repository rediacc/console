---
title: "Cursor iestatīšanas ceļvedis"
description: "Konfigurējiet Cursor IDE darbam ar Rediacc infrastruktūru, izmantojot .cursorrules un termināļa integrāciju."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: lv
sourceHash: "edd35d6dee0db98a"
---

Īsumā: `.cursorrules` ielādē Rediacc kontekstu Cursor MI, bet terminālis ļauj tam izpildīt `rdc` komandas jūsu īstajās ierīcēs.

## Ātrā iestatīšana

1. Instalējiet CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Nokopējiet [AGENTS.md veidni](/lv/docs/agents-md-template) projekta saknes mapē ar nosaukumu `.cursorrules`
3. Atveriet projektu programmā Cursor

Cursor nolasa `.cursorrules` startēšanas laikā. Jāņem vērā, ka konteksta loga apjoms ir ierobežots, tāpēc failā aprakstiet savas īstās ierīces un repozitorijus, nevis vispārīgu šablona tekstu.

## .cursorrules konfigurācija

Projekta saknes mapē izveidojiet `.cursorrules` ar Rediacc infrastruktūras kontekstu. Pilnu variantu skatiet [AGENTS.md veidnē](/lv/docs/agents-md-template).

Galvenās sadaļas, ko iekļaut:

- CLI rīka nosaukums (`rdc`) un instalēšana
- Biežāk lietotās komandas ar karodziņu `--output json`
- Arhitektūras pārskats (repozitoriju izolācija, Docker dēmoni)

## Termināļa integrācija

Cursor var izpildīt `rdc` komandas savā iebūvētajā terminālī. Biežāk lietotie piemēri:

### Statusa pārbaude

Jautājiet Cursor: *"Check the status of my production server"* (pārbaudīt produkcijas vides servera statusu)

Cursor terminālī izpilda:
```bash
rdc machine status prod-1 -o json
```

### Izmaiņu izvietošana

Jautājiet Cursor: *"Deploy the updated nextcloud config"* (izvietot atjaunināto nextcloud konfigurāciju)

Cursor terminālī izpilda:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Žurnālu skatīšana

Jautājiet Cursor: *"Show me the recent mail container logs"* (parādīt jaunākos pasta konteinera žurnālus)

Cursor terminālī izpilda:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Darbvietas iestatījumi

Komandas projektos pievienojiet failam `.cursor/settings.json` Rediacc paredzētos Cursor iestatījumus:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Padomi

- Cursor režīms Composer labi der vairāku soļu infrastruktūras uzdevumiem
- Cursor tērzēšanā lietojiet `@terminal`, lai atsauktos uz nesenu termināļa izvadi
- Komanda `rdc --help-all` sniedz Cursor pilnu komandu uzziņu
- Lai saderība ar dažādiem MI rīkiem būtu pēc iespējas lielāka, apvienojiet `.cursorrules` ar failu `CLAUDE.md`
