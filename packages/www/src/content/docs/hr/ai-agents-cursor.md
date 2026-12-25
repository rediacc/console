---
title: Vodič za postavljanje alata Cursor
description: Konfigurirajte Cursor IDE za rad s infrastrukturom Rediacc pomoću datoteke .cursorrules i integracije s terminalom.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: hr
sourceHash: "edd35d6dee0db98a"
---

Ukratko: `.cursorrules` učitava kontekst sustava Rediacc u AI alata Cursor, a terminal mu omogućuje da izvršava naredbe `rdc` na vašim stvarnim strojevima.

## Brzo postavljanje

1. Instalirajte CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Kopirajte [predložak AGENTS.md](/hr/docs/agents-md-template) u korijen svog projekta kao `.cursorrules`
3. Otvorite projekt u alatu Cursor

Cursor čita `.cursorrules` pri pokretanju. Imajte na umu da je kontekstni prozor ograničen, zato neka datoteka govori o vašim stvarnim strojevima i repozitorijima, a ne o općenitim uputama.

## Konfiguracija datoteke .cursorrules

U korijenu projekta stvorite `.cursorrules` s kontekstom infrastrukture Rediacc. Potpunu verziju pogledajte na stranici [Predložak AGENTS.md](/hr/docs/agents-md-template).

Najvažniji dijelovi koje treba uključiti:

- Naziv CLI-ja (`rdc`) i instalacija
- Česte naredbe sa zastavicom `--output json`
- Pregled arhitekture (izolacija repozitorija, Docker daemoni)

## Integracija s terminalom

Cursor može izvršavati naredbe `rdc` u svom ugrađenom terminalu. Česti obrasci:

### Provjera stanja

Upitajte Cursor: *"Check the status of my production server"*

Cursor u terminalu izvršava:
```bash
rdc machine status prod-1 -o json
```

### Postavljanje izmjena

Upitajte Cursor: *"Deploy the updated nextcloud config"*

Cursor u terminalu izvršava:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Pregled dnevnika

Upitajte Cursor: *"Show me the recent mail container logs"*

Cursor u terminalu izvršava:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Postavke radnog prostora

Za timske projekte dodajte postavke alata Cursor za Rediacc u `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Savjeti

- Način rada Composer u alatu Cursor dobro radi za infrastrukturne zadatke s više koraka
- U razgovoru u alatu Cursor upotrijebite `@terminal` kako biste se pozvali na nedavni ispis terminala
- Naredba `rdc --help-all` daje alatu Cursor potpun popis naredbi
- Kombinirajte `.cursorrules` s datotekom `CLAUDE.md` za najbolju kompatibilnost među AI alatima
