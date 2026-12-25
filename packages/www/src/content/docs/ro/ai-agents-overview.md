---
title: Prezentare generală a integrării agenților AI
description: "Cum administrează Claude Code, Cursor și Cline infrastructura Rediacc prin rdc: ieșire JSON, introspecție pentru agenți și măsuri de siguranță."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: ro
sourceHash: "4c3c7484defc7ea3"
---

Sincer, `rdc` este conceput să țină cont de agenți. Claude Code, Cursor, Cline: orice asistent AI care apelează `rdc` într-un subshell primește ieșire JSON structurată, erori pe care le poate citi un program și măsurile de protecție pe care le doriți pentru administrarea autonomă a infrastructurii Rediacc. Iată cum funcționează integrarea.

## De ce găzduire proprie și agenți AI

Arhitectura Rediacc se potrivește bine agenților:

- **CLI pe primul loc**: fiecare operațiune este o comandă `rdc`, fără interfață grafică obligatorie
- **Bazat pe SSH**: protocolul pe care agenții îl cunosc cel mai bine din datele de antrenare
- **Ieșire JSON**: toate comenzile acceptă `--output json` cu un plic uniform
- **Izolare Docker**: fiecare depozit primește propriul daemon și propriul spațiu de nume de rețea
- **Scriptabil**: `--yes` sare peste confirmări, `--dry-run` previzualizează operațiunile distructive

## Moduri de integrare

### 1. Șablonul AGENTS.md / CLAUDE.md

Cea mai rapidă cale de a începe. Copiați [șablonul nostru AGENTS.md](/ro/docs/agents-md-template) în rădăcina proiectului:

- `CLAUDE.md` pentru Claude Code
- `.cursorrules` pentru Cursor
- `.windsurfrules` pentru Windsurf

Puneți fișierul acolo și agentul are referința completă a comenzilor, contextul arhitecturii și convențiile de care are nevoie pentru a lucra fără să ghicească.

### 2. Fluxul de ieșire JSON

Când agenții apelează `rdc` într-un subshell, ieșirea trece automat la JSON (detectare non-TTY). Fiecare răspuns JSON folosește un plic uniform:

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

Răspunsurile de eroare includ câmpurile `retryable` și `guidance`:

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

## Opțiuni importante pentru agenți

| Opțiune | Scop |
|------|---------|
| `--output json` / `-o json` | Ieșire JSON, citibilă de un program |
| `--yes` / `-y` | Sare peste confirmările interactive |
| `--quiet` / `-q` | Suprimă mesajele informative pe stderr |
| `--fields name,status` | Limitează ieșirea la anumite câmpuri |
| `--dry-run` | Previzualizează operațiunile distructive fără a le executa |

## Siguranță și măsuri de protecție

CLI-ul nu tratează agenții la fel ca pe un om la terminal. Operațiunile sensibile cer o dovadă a stării curente (opțiunea `--current`), editările întregii configurații sunt refuzate fără posibilitate de ocolire, iar fiecare refuz este înregistrat în jurnalul de audit. Pagina [Siguranța agenților AI și măsuri de protecție](/ro/docs/ai-agents-safety) prezintă tabelul complet al firewallului, modelul de control prin cunoașterea valorii actuale, regula de consimțământ explicit ȘI plafon de politică și jurnalul de audit înlănțuit prin hash.

## Pașii următori

- [Siguranța agenților AI și măsuri de protecție](/ro/docs/ai-agents-safety): ce pot și ce nu pot face agenții, controlul prin cunoașterea valorii actuale, jurnalul de audit
- [Ghid de configurare Claude Code](/ro/docs/ai-agents-claude-code): configurarea Claude Code pas cu pas
- [Ghid de configurare Cursor](/ro/docs/ai-agents-cursor): integrarea cu IDE-ul Cursor
- [Referința ieșirii JSON](/ro/docs/ai-agents-json-output): documentația completă a ieșirii JSON
- [Șablonul AGENTS.md](/ro/docs/agents-md-template): șablon de configurare pentru agenți, gata de copiat
