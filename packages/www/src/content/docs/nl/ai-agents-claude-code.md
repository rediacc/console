---
title: Claude Code instellen
description: Stap voor stap Claude Code configureren voor het zelfstandig beheren van Rediacc-infrastructuur.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: nl
sourceHash: "3202010b720b586d"
---

Claude Code werkt met Rediacc via de `rdc`-CLI. Een projectbestand geeft Claude Code eenmalig de opdrachten en regels, en de CLI herkent Claude Code als agent en past de [vangrails voor agents](/nl/docs/ai-agents-safety) toe: voor gevoelige wijzigingen is `--current` nodig, `rdc config edit` wordt geweigerd en grand-repository's blijven gesloten tenzij een mens ze uitdrukkelijk vrijgeeft.

## Instellen

1. Installeer de CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Kopieer het [AGENTS.md-sjabloon](/nl/docs/agents-md-template) als `CLAUDE.md` naar de hoofdmap van het project.
3. Start Claude Code in de projectmap. Claude Code leest `CLAUDE.md` bij het starten en houdt het als context.

Een minimale `CLAUDE.md` heeft de gangbare bewerkingen en drie regels nodig:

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

## Alleen-lezen-opdrachten vooraf toestaan

Claude Code vraagt toestemming voordat het `rdc` uitvoert. Sta deze patronen toe in de instellingen van Claude Code om die vraag bij controles die alleen lezen over te slaan:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Zet `rdc repo up` en `rdc repo delete` niet in de lijst, zodat Claude Code elke keer toestemming vraagt.

## Voorbeeldtaken

Een machine controleren: vraag naar de status van `prod-1`. Claude Code voert `rdc machine status prod-1 -o json` uit en leest de machine, repository's, containers en diensten.

Een repository deployen:

1. Vraag om `mail` naar `prod-1` te deployen.
2. Claude Code toont een voorbeeld met `rdc repo up mail@prod-1 --dry-run -o json`.
3. Na goedkeuring voert het `rdc repo up mail@prod-1 --yes` uit.

Een ongezonde container onderzoeken:

1. Claude Code toont de status van de containers met `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Het leest recente logs met `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Bestanden synchroniseren: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` toont een voorbeeld, en dezelfde opdracht zonder `--dry-run` zet de bestanden over.

## Tips

- Claude Code draait zonder terminal, dus de uitvoer is al JSON en `-o json` is optioneel.
- Met `rdc --help-all` kan Claude Code elke opdracht ontdekken.
- `--fields` houdt het contextgebruik laag als alleen enkele sleutels van belang zijn.
- Als een voorwaarde niet is vervuld, geeft Claude Code de opdracht uit het veld `next.options[].run` van de fout door aan de gebruiker.

## Gerelateerd

- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
- [MCP-server instellen](/nl/docs/ai-agents-mcp)
- [Referentie voor JSON-uitvoer](/nl/docs/ai-agents-json-output)
