---
title: Claude Code'i ülesseadmise juhend
description: Samm-sammuline juhend Claude Code'i seadistamiseks iseseisvaks Rediacci infrastruktuuri haldamiseks.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: et
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Claude Code töötab Rediacciga `rdc` CLI kaudu. Projektifail annab sellele käsud ja reeglid üks kord ning CLI tunneb Claude Code'i ära agendina ja rakendab [agendi kaitsemeetmeid](/et/docs/ai-agents-safety): tundlikud muudatused vajavad `--current`, `rdc config edit` lükatakse tagasi ja grand-hoidlad jäävad suletuks, kui inimene seda ei luba.

## Seadistamine

1. Paigalda CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Kopeeri [AGENTS.md mall](/et/docs/agents-md-template) projekti juurkataloogi kui `CLAUDE.md`.
3. Käivita Claude Code projekti kataloogis. See loeb `CLAUDE.md` käivitamisel ja hoiab selle kontekstina.

Minimaalne `CLAUDE.md` vajab levinud toiminguid ja kolme reeglit:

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

## Kirjutuskaitstud käskude eelnev lubamine

Claude Code küsib enne `rdc` käivitamist luba. Et jätta viip kirjutuskaitstud kontrollide puhul vahele, luba Claude Code'i seadetes need mustrid:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Jäta `rdc repo up` ja `rdc repo delete` loetlemata, et Claude Code küsiks iga kord.

## Näidisülesanded

Masina kontroll: küsi masina `prod-1` olekut. Claude Code käivitab `rdc machine status prod-1 -o json` ja loeb masina, hoidlad, konteinerid ja teenused.

Hoidla juurutamine:

1. Palu juurutada `mail` masinasse `prod-1`.
2. Claude Code teeb eelvaate käsuga `rdc repo up mail@prod-1 --dry-run -o json`.
3. Pärast heakskiitu käivitab see `rdc repo up mail@prod-1 --yes`.

Halva tervisega konteineri diagnoosimine:

1. Claude Code loetleb konteinerite olekud käsuga `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. See loeb hiljutisi logisid käsuga `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Failide sünkroonimine: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` teeb eelvaate ja sama käsk ilma `--dry-run` kannab üle.

## Näpunäited

- Claude Code töötab ilma terminalita, seega on väljund juba JSON ja `-o json` on valikuline.
- `rdc --help-all` laseb Claude Code'il avastada iga käsu.
- `--fields` hoiab kontekstikasutuse väikese, kui vaja on ainult mõnda võtit.
- Kui eeltingimus ebaõnnestub, edastab Claude Code käsu vea väljalt `next.options[].run` kasutajale.

## Seotud

- [AI agendi ohutus](/et/docs/ai-agents-safety)
- [MCP serveri seadistus](/et/docs/ai-agents-mcp)
- [JSON-väljundi viide](/et/docs/ai-agents-json-output)
