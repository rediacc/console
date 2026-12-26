---
title: DI agentų integracijos apžvalga
description: "Kaip Claude Code, Cursor ir Cline valdo Rediacc infrastruktūrą per rdc: JSON išvestis, agentų introspekcija ir apsaugos priemonės."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: lt
sourceHash: "4c3c7484defc7ea3"
---

Atvirai kalbant, `rdc` nuo pat pradžių sukurta taip, kad atpažintų agentus. Claude Code, Cursor, Cline: bet kuris DI asistentas, iškviečiantis `rdc` antriniame komandų apvalkale, gauna struktūrizuotą JSON išvestį, programiškai nuskaitomas klaidas ir apsaugos priemones, kurių norėtumėte savarankiškam Rediacc infrastruktūros valdymui. Štai kaip veikia ši integracija.

## Kodėl savi serveriai ir DI agentai

Rediacc architektūra gerai tinka agentams:

- **Pirmiausia CLI**: kiekviena operacija yra `rdc` komanda, grafinės sąsajos nereikia
- **Remiasi SSH**: protokolas, kurį agentai geriausiai pažįsta iš mokymo duomenų
- **JSON išvestis**: visos komandos palaiko `--output json` su vienoda struktūra (envelope)
- **Docker izoliacija**: kiekviena saugykla gauna savo Docker demoną ir tinklo vardų sritį
- **Tinka scenarijams**: `--yes` praleidžia patvirtinimus, `--dry-run` parodo, ką padarytų ardančios operacijos

## Integravimo būdai

### 1. AGENTS.md / CLAUDE.md šablonas

Greičiausias būdas pradėti. Nukopijuokite mūsų [AGENTS.md šabloną](/lt/docs/agents-md-template) į projekto šakninį katalogą:

- `CLAUDE.md`, skirtas Claude Code
- `.cursorrules`, skirtas Cursor
- `.windsurfrules`, skirtas Windsurf

Įdėkite jį, ir agentas turės visą komandų žinyną, architektūros kontekstą ir susitarimus, kurių reikia dirbti nespėliojant.

### 2. JSON išvesties grandinė

Kai agentai iškviečia `rdc` antriniame komandų apvalkale, išvestis automatiškai perjungiama į JSON (aptinkama, kad tai ne TTY). Kiekvienas JSON atsakymas yra vienodos struktūros:

```json
{
  "success": true,
  "command": "machine query",
  "data": { ... },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 42 }
}
```

Klaidų atsakymuose yra laukai `retryable` ir `guidance`:

```json
{
  "success": false,
  "errors": [{
    "code": "NOT_FOUND",
    "message": "Machine \"prod-2\" not found",
    "retryable": false,
    "guidance": "Verify the resource name with \"rdc machine status\" or \"rdc repo list\""
  }]
}
```

## Svarbiausios agentams skirtos parinktys

| Parinktis | Paskirtis |
|------|---------|
| `--output json` / `-o json` | Programiškai nuskaitoma JSON išvestis |
| `--yes` / `-y` | Praleisti interaktyvius patvirtinimus |
| `--quiet` / `-q` | Nerodyti informacinės stderr išvesties |
| `--fields name,status` | Rodyti tik nurodytus laukus |
| `--dry-run` | Parodyti, ką padarytų ardančios operacijos, jų nevykdant |

## Saugumas ir apsaugos priemonės

CLI su agentais elgiasi kitaip nei su žmogumi prie terminalo. Jautrioms operacijoms reikia įrodyti, kad žinoma dabartinė būsena (parinktis `--current`), visos konfigūracijos redagavimas atmetamas be galimybės apeiti, o kiekvienas atmetimas įrašomas į audito žurnalą. Žinyne [DI agentų saugumas ir apsaugos priemonės](/lt/docs/ai-agents-safety) aprašyta visa apsaugos taisyklių lentelė, žinojimo patikros modelis, taisyklė „žmogaus sutikimas IR politikos viršutinė riba“ bei maišų grandine susietas audito žurnalas.

## Tolesni žingsniai

- [DI agentų saugumas ir apsaugos priemonės](/lt/docs/ai-agents-safety): ką agentai gali ir ko negali, žinojimo patikra, audito žurnalas
- [Claude Code sąrankos vadovas](/lt/docs/ai-agents-claude-code): Claude Code konfigūravimas žingsnis po žingsnio
- [Cursor sąrankos vadovas](/lt/docs/ai-agents-cursor): Cursor IDE integracija
- [JSON išvesties žinynas](/lt/docs/ai-agents-json-output): visa JSON išvesties dokumentacija
- [AGENTS.md šablonas](/lt/docs/agents-md-template): nukopijuojamas agento konfigūracijos šablonas
