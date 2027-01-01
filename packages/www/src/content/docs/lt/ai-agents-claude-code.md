---
title: "Claude Code sąrankos vadovas"
description: "Nuoseklus vadovas, kaip sukonfigūruoti Claude Code savarankiškam Rediacc infrastruktūros valdymui."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: lt
sourceHash: "3202010b720b586d"
---

Claude Code dirba su Rediacc per `rdc` CLI. Projekto failas jam vieną kartą perduoda komandas ir taisykles, o CLI atpažįsta Claude Code kaip agentą ir taiko [agentų apsaugos priemones](/lt/docs/ai-agents-safety): jautriems pakeitimams reikia `--current`, `rdc config edit` atmetama, o pagrindinės (grand) saugyklos lieka uždarytos, nebent žmogus tai leidžia.

## Sąranka

1. Įdiekite CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Nukopijuokite [AGENTS.md šabloną](/lt/docs/agents-md-template) į projekto šakninį aplanką pavadinimu `CLAUDE.md`.
3. Paleiskite Claude Code projekto aplanke. Paleidžiamas jis perskaito `CLAUDE.md` ir laiko jį kontekste.

Minimaliam `CLAUDE.md` reikia įprastų operacijų ir trijų taisyklių:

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

## Iš anksto leiskite tik skaitančias komandas

Prieš vykdydamas `rdc`, Claude Code paprašo leidimo. Kad tik skaitančios patikros vyktų be klausimo, Claude Code nustatymuose leiskite šiuos šablonus:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Komandų `rdc repo up` ir `rdc repo delete` į sąrašą neįtraukite, kad Claude Code klaustų kiekvieną kartą.

## Užduočių pavyzdžiai

Įrenginio patikra: paprašykite parodyti `prod-1` būseną. Claude Code įvykdo `rdc machine status prod-1 -o json` ir perskaito įrenginį, saugyklas, konteinerius ir paslaugas.

Saugyklos diegimas:

1. Paprašykite įdiegti `mail` į `prod-1`.
2. Claude Code parodo peržiūrą su `rdc repo up mail@prod-1 --dry-run -o json`.
3. Gavęs patvirtinimą, jis įvykdo `rdc repo up mail@prod-1 --yes`.

Konteinerio, kurio būsena „unhealthy“, diagnostika:

1. Claude Code išvardija konteinerių būsenas su `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Naujausius žurnalus jis perskaito su `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Failų sinchronizavimas: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` parodo peržiūrą, o ta pati komanda be `--dry-run` perkelia failus.

## Patarimai

- Claude Code veikia be terminalo, todėl išvestis jau yra JSON ir `-o json` nebūtina.
- `rdc --help-all` leidžia Claude Code rasti visas komandas.
- `--fields` taupo kontekstą, kai svarbūs tik keli raktai.
- Kai netenkinama išankstinė sąlyga, Claude Code perduoda naudotojui komandą iš klaidos lauko `next.options[].run`.

## Susiję puslapiai

- [DI agentų saugumas](/lt/docs/ai-agents-safety)
- [MCP serverio sąranka](/lt/docs/ai-agents-mcp)
- [JSON išvesties žinynas](/lt/docs/ai-agents-json-output)
