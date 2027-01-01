---
title: "Ghid de configurare Claude Code"
description: "Ghid pas cu pas pentru configurarea Claude Code pentru administrarea autonomă a infrastructurii Rediacc."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: ro
sourceHash: "3202010b720b586d"
---

Claude Code lucrează cu Rediacc prin CLI-ul `rdc`. Un fișier de proiect îi oferă o singură dată comenzile și regulile, iar CLI-ul recunoaște Claude Code ca agent și aplică [măsurile de protecție pentru agenți](/ro/docs/ai-agents-safety): modificările sensibile necesită `--current`, `rdc config edit` este refuzat, iar depozitele grand rămân închise dacă un om nu permite explicit accesul.

## Configurare

1. Instalați CLI-ul: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Copiați [șablonul AGENTS.md](/ro/docs/agents-md-template) în rădăcina proiectului, cu numele `CLAUDE.md`.
3. Porniți Claude Code în directorul proiectului. La pornire, citește `CLAUDE.md` și îl păstrează drept context.

Un `CLAUDE.md` minimal conține operațiunile uzuale și trei reguli:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Autorizați în prealabil comenzile care doar citesc

Claude Code cere permisiunea înainte de a rula `rdc`. Pentru a evita solicitarea la verificările care doar citesc, permiteți aceste modele în setările Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Lăsați `rdc repo up` și `rdc repo delete` în afara listei, astfel încât Claude Code să întrebe de fiecare dată.

## Exemple de sarcini

Verificarea unui sistem: cereți starea sistemului `prod-1`. Claude Code rulează `rdc machine status prod-1 -o json` și citește sistemul, depozitele, containerele și serviciile.

Implementarea unui depozit:

1. Cereți implementarea `mail` pe `prod-1`.
2. Claude Code face o previzualizare cu `rdc repo up mail@prod-1 --dry-run -o json`.
3. După aprobare, rulează `rdc repo up mail@prod-1 --yes`.

Diagnosticarea unui container cu probleme:

1. Claude Code listează stările containerelor cu `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Citește jurnalele recente cu `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Sincronizarea fișierelor: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` face o previzualizare, iar aceeași comandă fără `--dry-run` transferă fișierele.

## Sfaturi

- Claude Code rulează fără terminal, așa că ieșirea este deja JSON, iar `-o json` este opțional.
- `rdc --help-all` îi permite lui Claude Code să descopere toate comenzile.
- `--fields` reduce consumul de context când contează doar câteva chei.
- Când o precondiție nu este îndeplinită, Claude Code transmite utilizatorului comanda din câmpul `next.options[].run` al erorii.

## Pagini conexe

- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
- [Configurarea serverului MCP](/ro/docs/ai-agents-mcp)
- [Referința ieșirii JSON](/ro/docs/ai-agents-json-output)
