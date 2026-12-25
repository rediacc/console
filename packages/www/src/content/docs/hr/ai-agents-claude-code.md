---
title: Vodič za postavljanje alata Claude Code
description: Konfiguriranje alata Claude Code za autonomno upravljanje infrastrukturom Rediacc, korak po korak.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: hr
sourceHash: "3202010b720b586d"
---

Claude Code radi sa sustavom Rediacc putem `rdc` CLI-ja. Projektna datoteka jednom mu daje naredbe i pravila, a CLI prepoznaje Claude Code kao agenta i primjenjuje [zaštitna pravila za agente](/hr/docs/ai-agents-safety): za osjetljive promjene potreban je `--current`, `rdc config edit` se odbija, a grand repozitoriji ostaju zatvoreni dok ih čovjek izričito ne dopusti.

## Postavljanje

1. Instalirajte CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Kopirajte [predložak AGENTS.md](/hr/docs/agents-md-template) u korijen projekta pod imenom `CLAUDE.md`.
3. Pokrenite Claude Code u direktoriju projekta. Pri pokretanju čita `CLAUDE.md` i zadržava ga kao kontekst.

Minimalnoj datoteci `CLAUDE.md` potrebne su uobičajene operacije i tri pravila:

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

## Unaprijed dopustite naredbe koje samo čitaju

Claude Code traži dopuštenje prije pokretanja naredbe `rdc`. Da biste preskočili upit za provjere koje samo čitaju, dopustite ove obrasce u postavkama alata Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Naredbe `rdc repo up` i `rdc repo delete` ne dodajte na popis, kako bi Claude Code svaki put pitao.

## Primjeri zadataka

Provjera stroja: zatražite status stroja `prod-1`. Claude Code pokreće `rdc machine status prod-1 -o json` i čita podatke o stroju, repozitorijima, spremnicima i uslugama.

Postavljanje repozitorija:

1. Zatražite da se `mail` postavi na `prod-1`.
2. Claude Code prikazuje pregled naredbom `rdc repo up mail@prod-1 --dry-run -o json`.
3. Nakon odobrenja pokreće `rdc repo up mail@prod-1 --yes`.

Dijagnostika neispravnog spremnika:

1. Claude Code ispisuje stanja spremnika naredbom `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Čita nedavne zapise dnevnika naredbom `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Sinkronizacija datoteka: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` prikazuje pregled, a ista naredba bez `--dry-run` prenosi datoteke.

## Savjeti

- Claude Code radi bez terminala, pa je izlaz već u formatu JSON, a `-o json` nije obavezan.
- `rdc --help-all` omogućuje alatu Claude Code da otkrije sve naredbe.
- `--fields` smanjuje potrošnju konteksta kada su važni samo neki ključevi.
- Kada preduvjet nije ispunjen, Claude Code prosljeđuje korisniku naredbu iz polja `next.options[].run` u pogrešci.

## Povezano

- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
- [Postavljanje MCP poslužitelja](/hr/docs/ai-agents-mcp)
- [Referenca za JSON izlaz](/hr/docs/ai-agents-json-output)
