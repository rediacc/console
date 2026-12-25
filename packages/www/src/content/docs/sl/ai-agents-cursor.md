---
title: Vodnik za nastavitev urejevalnika Cursor
description: Nastavite razvojno okolje Cursor za delo z infrastrukturo Rediacc z datoteko .cursorrules in terminalom.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: sl
sourceHash: "edd35d6dee0db98a"
---

Na kratko: `.cursorrules` naloži kontekst Rediacc v UI urejevalnika Cursor, terminal pa ji omogoča, da poganja ukaze `rdc` na vaših dejanskih strojih.

## Hitra nastavitev

1. Namestite CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Kopirajte [predlogo AGENTS.md](/sl/docs/agents-md-template) v korensko mapo projekta kot `.cursorrules`
3. Odprite projekt v urejevalniku Cursor

Cursor ob zagonu prebere `.cursorrules`. Pomembno: velikost kontekstnega okna je omejena, zato naj se datoteka osredotoča na vaše dejanske stroje in repozitorije, ne na splošno vzorčno besedilo.

## Konfiguracija .cursorrules

V korenski mapi projekta ustvarite `.cursorrules` s kontekstom infrastrukture Rediacc. Celotno različico najdete v [predlogi AGENTS.md](/sl/docs/agents-md-template).

Datoteka naj vsebuje te ključne razdelke:

- Ime orodja CLI (`rdc`) in namestitev
- Pogosti ukazi z zastavico `--output json`
- Pregled arhitekture (izolacija repozitorijev, demoni Docker)

## Vključitev terminala

Cursor lahko ukaze `rdc` izvaja prek vgrajenega terminala. Pogosti primeri:

### Preverjanje stanja

Urejevalniku Cursor naročite: *"Preveri stanje mojega produkcijskega strežnika"*

Cursor v terminalu zažene:
```bash
rdc machine status prod-1 -o json
```

### Uvajanje sprememb

Urejevalniku Cursor naročite: *"Uvedi posodobljeno konfiguracijo nextcloud"*

Cursor v terminalu zažene:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Ogled dnevnikov

Urejevalniku Cursor naročite: *"Pokaži mi zadnje dnevnike vsebnika mail"*

Cursor v terminalu zažene:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Nastavitve delovnega prostora

Za ekipne projekte v `.cursor/settings.json` dodajte nastavitve urejevalnika Cursor za Rediacc:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Nasveti

- Način Composer v urejevalniku Cursor je primeren za infrastrukturne naloge z več koraki
- V klepetu urejevalnika Cursor uporabite `@terminal` za sklic na nedavni izpis terminala
- Ukaz `rdc --help-all` da urejevalniku Cursor popoln pregled ukazov
- Za čim boljšo združljivost med orodji UI združite `.cursorrules` z datoteko `CLAUDE.md`
