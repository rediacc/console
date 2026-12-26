---
title: "Cursorin käyttöönotto"
description: "Määritä Cursor IDE toimimaan Rediaccin infrastruktuurin kanssa .cursorrules-tiedoston ja päätteen avulla."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: fi
sourceHash: "edd35d6dee0db98a"
---

Lyhyesti: `.cursorrules` lataa Rediaccin kontekstin Cursorin tekoälylle, ja päätteen kautta se voi ajaa `rdc`-komentoja oikeilla koneillasi.

## Pikakäyttöönotto

1. Asenna CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Kopioi [AGENTS.md-malli](/fi/docs/agents-md-template) projektin juureen nimellä `.cursorrules`
3. Avaa projekti Cursorissa

Cursor lukee tiedoston `.cursorrules` käynnistyessään. Huomaa, että kontekstin koko on rajallinen, joten kuvaa tiedostossa omat todelliset koneesi ja säilösi äläkä täytä sitä yleisellä vakiotekstillä.

## .cursorrules-tiedoston määritys

Luo projektin juureen `.cursorrules`, joka sisältää Rediaccin infrastruktuurin kontekstin. Täydellinen versio on sivulla [AGENTS.md-malli](/fi/docs/agents-md-template).

Tärkeimmät mukaan otettavat osat:

- CLI-työkalun nimi (`rdc`) ja asennus
- Yleiset komennot valitsimella `--output json`
- Arkkitehtuurin yleiskuva (säilöjen eristys, Docker-daemonit)

## Päätteen käyttö

Cursor voi ajaa `rdc`-komentoja sisäänrakennetussa päätteessään. Yleisiä tapoja:

### Tilan tarkistaminen

Pyydä Cursorilta: *"Tarkista tuotantopalvelimeni tila"*

Cursor ajaa päätteessä:
```bash
rdc machine status prod-1 -o json
```

### Muutosten käyttöönotto

Pyydä Cursorilta: *"Ota päivitetty nextcloud-konfiguraatio käyttöön"*

Cursor ajaa päätteessä:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Lokien tarkastelu

Pyydä Cursorilta: *"Näytä mail-kontin viimeisimmät lokit"*

Cursor ajaa päätteessä:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Työtilan asetukset

Tiimiprojekteissa lisää Rediaccia koskevat Cursorin asetukset tiedostoon `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Vinkkejä

- Cursorin Composer-tila sopii hyvin monivaiheisiin infrastruktuuritehtäviin
- Viittaa Cursorin keskustelussa päätteen viimeisimpään tulosteeseen merkinnällä `@terminal`
- Komento `rdc --help-all` antaa Cursorille täydellisen komentoviitteen
- Yhdistä `.cursorrules` ja `CLAUDE.md`-tiedosto, niin yhteensopivuus eri tekoälytyökalujen välillä on paras mahdollinen
