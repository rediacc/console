---
title: Claude Code iestatīšanas ceļvedis
description: Soli pa solim par to, kā iestatīt Claude Code autonomai Rediacc infrastruktūras pārvaldībai.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: lv
sourceHash: "3202010b720b586d"
---

Claude Code strādā ar Rediacc, izmantojot `rdc` CLI. Projekta fails tam vienreiz iedod komandas un noteikumus, un CLI atpazīst Claude Code kā aģentu un piemēro [aģentu aizsargmehānismus](/lv/docs/ai-agents-safety): sensitīvām izmaiņām vajadzīgs `--current`, `rdc config edit` tiek noraidīts, un pamatrepozitoriji paliek slēgti, ja vien cilvēks tos neatļauj.

## Iestatīšana

1. Instalējiet CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Nokopējiet [AGENTS.md veidni](/lv/docs/agents-md-template) projekta saknes mapē ar nosaukumu `CLAUDE.md`.
3. Palaidiet Claude Code projekta mapē. Startējot tas nolasa `CLAUDE.md` un patur to kā kontekstu.

Minimālā `CLAUDE.md` failā vajadzīgas biežākās darbības un trīs noteikumi:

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

## Atļaujiet lasīšanas komandas iepriekš

Claude Code pirms `rdc` palaišanas prasa atļauju. Lai šis jautājums neparādītos, kad tiek veiktas tikai lasīšanas pārbaudes, Claude Code iestatījumos atļaujiet šos šablonus:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

`rdc repo up` un `rdc repo delete` sarakstā neiekļaujiet, lai Claude Code jautātu katru reizi.

## Uzdevumu piemēri

Ierīces pārbaude: paprasiet `prod-1` stāvokli. Claude Code izpilda `rdc machine status prod-1 -o json` un nolasa ierīci, repozitorijus, konteinerus un pakalpojumus.

Repozitorija izvietošana:

1. Paprasiet izvietot `mail` ierīcē `prod-1`.
2. Claude Code vispirms parāda priekšskatījumu ar `rdc repo up mail@prod-1 --dry-run -o json`.
3. Pēc apstiprinājuma tas izpilda `rdc repo up mail@prod-1 --yes`.

Konteinera, kas nedarbojas pareizi, diagnostika:

1. Claude Code uzskaita konteineru stāvokļus ar `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Tas nolasa jaunākos žurnālus ar `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Failu sinhronizēšana: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` parāda priekšskatījumu, un tā pati komanda bez `--dry-run` pārsūta failus.

## Padomi

- Claude Code darbojas bez termināļa, tāpēc izvade jau ir JSON un `-o json` nav obligāts.
- `rdc --help-all` ļauj Claude Code atrast visas komandas.
- `--fields` ietaupa kontekstu, ja vajadzīgas tikai dažas atslēgas.
- Ja kāds priekšnosacījums neizpildās, Claude Code nodod lietotājam komandu no kļūdas lauka `next.options[].run`.

## Saistītās lapas

- [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety)
- [MCP servera iestatīšana](/lv/docs/ai-agents-mcp)
- [JSON izvades uzziņa](/lv/docs/ai-agents-json-output)
