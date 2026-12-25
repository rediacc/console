---
title: Pregled integracije AI agenata
description: "Kako Claude Code, Cursor i Cline upravljaju infrastrukturom sustava Rediacc putem naredbe rdc: JSON izlaz, introspekcija za agente i zaštitne mjere."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: hr
sourceHash: "4c3c7484defc7ea3"
---

Iskreno, `rdc` je od samog početka zamišljen tako da prepoznaje agente. Claude Code, Cursor, Cline: svaki AI asistent koji poziva `rdc` u podljusci dobiva strukturirani JSON izlaz, strojno čitljive pogreške i zaštitne mjere kakve želite za autonomno upravljanje infrastrukturom sustava Rediacc. Evo kako integracija radi.

## Zašto vlastito hostiranje i AI agenti

Arhitektura sustava Rediacc dobro odgovara agentima:

- **CLI na prvom mjestu**: svaka je operacija naredba `rdc`, grafičko sučelje nije potrebno
- **Rad preko SSH-a**: protokol koji agenti najbolje poznaju iz podataka za učenje
- **JSON izlaz**: sve naredbe podržavaju `--output json` s dosljednom ovojnicom
- **Docker izolacija**: svaki repozitorij dobiva vlastiti daemon i mrežni imenski prostor
- **Skriptabilnost**: `--yes` preskače potvrde, `--dry-run` prikazuje pregled destruktivnih operacija

## Načini integracije

### 1. Predložak AGENTS.md / CLAUDE.md

Najbrži način za početak. Kopirajte naš [predložak AGENTS.md](/hr/docs/agents-md-template) u korijen projekta:

- `CLAUDE.md` za Claude Code
- `.cursorrules` za Cursor
- `.windsurfrules` za Windsurf

Dodajte ga i agent ima cijelu referencu naredbi, kontekst arhitekture i konvencije koje su mu potrebne da radi bez nagađanja.

### 2. Cjevovod s JSON izlazom

Kad agenti pozivaju `rdc` u podljusci, izlaz se automatski prebacuje na JSON (prepoznaje se da nema TTY-a). Svaki JSON odgovor koristi dosljednu ovojnicu:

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

Odgovori s pogreškom sadrže polja `retryable` i `guidance`:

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

## Najvažnije zastavice za agente

| Zastavica | Namjena |
|------|---------|
| `--output json` / `-o json` | Strojno čitljiv JSON izlaz |
| `--yes` / `-y` | Preskače interaktivne potvrde |
| `--quiet` / `-q` | Potiskuje informativne poruke na stderr |
| `--fields name,status` | Ograničava izlaz na određena polja |
| `--dry-run` | Prikazuje pregled destruktivnih operacija bez izvođenja |

## Sigurnost i zaštitne mjere

CLI ne postupa s agentima jednako kao s čovjekom za terminalom. Osjetljive operacije traže dokaz o trenutačnom stanju (zastavica `--current`), uređivanje cijele konfiguracije odbija se bez mogućnosti zaobilaženja, a svako se odbijanje bilježi u revizijski dnevnik. Referenca [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety) obuhvaća cijelu tablicu vatrozida, model provjere poznavanja stanja, pravilo koje zahtijeva i izričiti pristanak i gornju granicu pravila te revizijski dnevnik povezan lancem hasheva.

## Sljedeći koraci

- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety): što agenti smiju i ne smiju, provjera poznavanja stanja, revizijski dnevnik
- [Vodič za postavljanje alata Claude Code](/hr/docs/ai-agents-claude-code): konfiguracija alata Claude Code korak po korak
- [Vodič za postavljanje alata Cursor](/hr/docs/ai-agents-cursor): integracija s okruženjem Cursor IDE
- [Referenca za JSON izlaz](/hr/docs/ai-agents-json-output): potpuna dokumentacija JSON izlaza
- [Predložak AGENTS.md](/hr/docs/agents-md-template): predložak konfiguracije agenta za kopiranje i lijepljenje
