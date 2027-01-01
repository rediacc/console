---
title: Pregled integracije agentov UI
description: "Kako Claude Code, Cursor in Cline upravljajo infrastrukturo Rediacc prek rdc: izhod JSON, samopregled za agente in varnostne omejitve."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: sl
sourceHash: "4c3c7484defc7ea3"
---

Iskreno: `rdc` je že po zasnovi pripravljen na agente. Claude Code, Cursor, Cline: vsak pomočnik UI, ki v podlupini kliče `rdc`, dobi strukturiran izhod JSON, strojno berljive napake in omejitve, ki si jih želite pri samostojnem upravljanju infrastrukture Rediacc. Tako deluje integracija.

## Zakaj lastno gostovanje in agenti UI

Arhitektura Rediacc se za agente dobro obnese:

- **Najprej CLI**: vsaka operacija je ukaz `rdc`, grafični vmesnik ni potreben
- **Temelji na SSH**: protokol, ki ga agenti najbolje poznajo iz učnih podatkov
- **Izhod JSON**: vsi ukazi podpirajo `--output json` z enotno ovojnico
- **Izolacija z orodjem Docker**: vsak repozitorij ima svoj demon in omrežni imenski prostor
- **Primerno za skripte**: `--yes` preskoči potrditve, `--dry-run` prikaže predogled uničujočih operacij

## Načini integracije

### 1. Predloga AGENTS.md / CLAUDE.md

Najhitrejši začetek. Kopirajte našo [predlogo AGENTS.md](/sl/docs/agents-md-template) v koren svojega projekta:

- `CLAUDE.md` za Claude Code
- `.cursorrules` za Cursor
- `.windsurfrules` za Windsurf

Dodajte jo in agent ima celotno referenco ukazov, opis arhitekture in dogovore, ki jih potrebuje za delo brez ugibanja.

### 2. Cevovod z izhodom JSON

Ko agenti v podlupini kličejo `rdc`, se izhod samodejno preklopi na JSON (zaznavanje okolja brez TTY). Vsak odgovor JSON uporablja enotno ovojnico:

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

Odgovori z napako vsebujejo polji `retryable` in `guidance`:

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

## Glavne zastavice za agente

| Zastavica | Namen |
|------|---------|
| `--output json` / `-o json` | Strojno berljiv izhod JSON |
| `--yes` / `-y` | Preskoči interaktivne potrditve |
| `--quiet` / `-q` | Skrije informativni izpis na stderr |
| `--fields name,status` | Omeji izhod na določena polja |
| `--dry-run` | Predogled uničujočih operacij brez izvedbe |

## Varnost in omejitve

CLI z agenti ne ravna enako kot s človekom v terminalu. Občutljive operacije zahtevajo dokaz o trenutnem stanju (zastavica `--current`), urejanje celotne konfiguracije je zavrnjeno brez možnosti preglasitve, vsaka zavrnitev pa se zapiše v revizijski dnevnik. Referenca [Varnost in omejitve za agente UI](/sl/docs/ai-agents-safety) opisuje celotno tabelo pravil zaščite, preverjanje, ali klicatelj pozna trenutno vrednost, pravilo privolitve IN zgornje meje pravilnika ter revizijski dnevnik, povezan z zgoščenimi vrednostmi.

## Naslednji koraki

- [Varnost in omejitve za agente UI](/sl/docs/ai-agents-safety): kaj agenti smejo in česa ne, dokaz o poznavanju vrednosti, revizijski dnevnik
- [Vodnik za nastavitev Claude Code](/sl/docs/ai-agents-claude-code): nastavitev Claude Code po korakih
- [Vodnik za nastavitev urejevalnika Cursor](/sl/docs/ai-agents-cursor): integracija z okoljem Cursor IDE
- [Referenca izhoda JSON](/sl/docs/ai-agents-json-output): popolna dokumentacija izhoda JSON
- [Predloga AGENTS.md](/sl/docs/agents-md-template): predloga konfiguracije agenta za kopiranje
