---
title: "Vodnik za nastavitev Claude Code"
description: "Vodnik po korakih za nastavitev Claude Code za samostojno upravljanje infrastrukture Rediacc."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: sl
sourceHash: "3202010b720b586d"
---

Claude Code uporablja Rediacc prek CLI `rdc`. Projektna datoteka mu enkrat poda ukaze in pravila, CLI pa Claude Code prepozna kot agenta in uporabi [varovala za agente](/sl/docs/ai-agents-safety): občutljive spremembe zahtevajo `--current`, ukaz `rdc config edit` je zavrnjen, glavni repozitoriji pa ostanejo zaprti, razen če to dovoli človek.

## Nastavitev

1. Namestite CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Kopirajte [predlogo AGENTS.md](/sl/docs/agents-md-template) v korensko mapo projekta kot `CLAUDE.md`.
3. Zaženite Claude Code v mapi projekta. Ob zagonu prebere `CLAUDE.md` in ga ohrani kot kontekst.

Minimalna datoteka `CLAUDE.md` naj vsebuje pogoste operacije in tri pravila:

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

## Vnaprej dovolite ukaze, ki samo berejo

Claude Code pred zagonom `rdc` prosi za dovoljenje. Če želite pri preverjanjih, ki samo berejo, ta korak preskočiti, v nastavitvah Claude Code dovolite te vzorce:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Ukazov `rdc repo up` in `rdc repo delete` ne navedite, da bo Claude Code vsakič vprašal.

## Primeri nalog

Preverjanje stroja: prosite za stanje stroja `prod-1`. Claude Code zažene `rdc machine status prod-1 -o json` in prebere podatke o stroju, repozitorijih, vsebnikih in storitvah.

Uvedba repozitorija:

1. Prosite za uvedbo `mail` na `prod-1`.
2. Claude Code pripravi predogled z `rdc repo up mail@prod-1 --dry-run -o json`.
3. Po odobritvi zažene `rdc repo up mail@prod-1 --yes`.

Diagnostika vsebnika, ki ni zdrav:

1. Claude Code izpiše stanja vsebnikov z `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Nedavne dnevnike prebere z `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Sinhronizacija datotek: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` pokaže predogled, isti ukaz brez `--dry-run` pa prenese datoteke.

## Nasveti

- Claude Code teče brez terminala, zato je izhod že v obliki JSON in je `-o json` neobvezen.
- `rdc --help-all` omogoča, da Claude Code odkrije vse ukaze.
- `--fields` ohranja porabo konteksta nizko, kadar so pomembni le nekateri ključi.
- Če predpogoj ni izpolnjen, Claude Code uporabniku posreduje ukaz iz polja `next.options[].run` v napaki.

## Povezane strani

- [Varnost agentov UI](/sl/docs/ai-agents-safety)
- [Nastavitev strežnika MCP](/sl/docs/ai-agents-mcp)
- [Referenca izhoda JSON](/sl/docs/ai-agents-json-output)
