---
title: Yleiskatsaus tekoälyagenttien integrointiin
description: "Miten Claude Code, Cursor ja Cline hallitsevat Rediacc-infrastruktuuria rdc:n avulla: JSON-tuloste, agentin tunnistaminen ja suojakaiteet."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: fi
sourceHash: "4c3c7484defc7ea3"
---

Suoraan sanottuna `rdc` on suunniteltu alusta asti agentit huomioiden. Claude Code, Cursor, Cline: jokainen tekoälyavustaja, joka kutsuu `rdc`-komentoa alikuoressa, saa jäsennellyn JSON-tulosteen, koneluettavat virheet ja ne suojakaiteet, joita itsenäiseen Rediacc-infrastruktuurin hallintaan haluaa. Näin integraatio toimii.

## Miksi itse ylläpidettävä ohjelmisto sopii tekoälyagenteille

Rediaccin arkkitehtuuri sopii hyvin agenteille:

- **CLI ensin**: jokainen toiminto on `rdc`-komento, graafista käyttöliittymää ei tarvita
- **SSH-pohjainen**: protokolla, jonka agentit tuntevat parhaiten koulutusaineistostaan
- **JSON-tuloste**: kaikki komennot tukevat valitsinta `--output json`, ja tuloste on aina samanlaisessa JSON-kuoressa
- **Docker-eristys**: jokainen säilö saa oman daemonin ja verkon nimiavaruuden
- **Skriptattava**: `--yes` ohittaa vahvistukset, `--dry-run` näyttää tuhoavat toiminnot etukäteen

## Integrointitavat

### 1. AGENTS.md- tai CLAUDE.md-malli

Nopein tapa päästä alkuun. Kopioi [AGENTS.md-malli](/fi/docs/agents-md-template) projektisi juureen:

- `CLAUDE.md` Claude Codelle
- `.cursorrules` Cursorille
- `.windsurfrules` Windsurfille

Lisää tiedosto, niin agentilla on täydellinen komentoviite, arkkitehtuurin tausta ja käytännöt, joiden avulla se voi työskennellä arvailematta.

### 2. JSON-tulosteen putki

Kun agentit kutsuvat `rdc`-komentoa alikuoressa, tuloste vaihtuu automaattisesti JSON-muotoon (TTY:n puuttumisen tunnistus). Jokaisessa JSON-vastauksessa on sama kuori:

```json
{
  "success": true,
  "command": "machine query",
  "data": { ... },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 42 }
}
```

Virhevastauksissa on kentät `retryable` ja `guidance`:

```json
{
  "success": false,
  "errors": [{
    "code": "NOT_FOUND",
    "message": "Machine \"prod-2\" not found",
    "retryable": false,
    "guidance": "Verify the resource name with \"rdc machine status\" or \"rdc repo list\""
  }]
}
```

## Tärkeimmät valitsimet agenteille

| Valitsin | Tarkoitus |
|------|---------|
| `--output json` / `-o json` | Koneluettava JSON-tuloste |
| `--yes` / `-y` | Ohita vuorovaikutteiset vahvistukset |
| `--quiet` / `-q` | Piilota tiedottava stderr-tuloste |
| `--fields name,status` | Rajaa tuloste tiettyihin kenttiin |
| `--dry-run` | Näytä tuhoavat toiminnot etukäteen suorittamatta niitä |

## Turvallisuus ja suojakaiteet

CLI ei kohtele agentteja samoin kuin päätteellä istuvaa ihmistä. Arkaluonteiset toiminnot vaativat todisteen nykyisestä tilasta (valitsin `--current`), koko konfiguraation muokkaukset hylätään ilman ohitusmahdollisuutta, ja jokainen hylkäys kirjataan auditointilokiin. Viite [Tekoälyagenttien turvallisuus ja suojakaiteet](/fi/docs/ai-agents-safety) kattaa koko sääntötaulukon, nykyisen arvon tuntemiseen perustuvan portin, säännön, jonka mukaan tarvitaan sekä ihmisen lupa että käytännön yläraja, sekä tiivisteillä ketjutetun auditointilokin.

## Seuraavat vaiheet

- [Tekoälyagenttien turvallisuus ja suojakaiteet](/fi/docs/ai-agents-safety): mitä agentit voivat ja eivät voi tehdä, nykyisen arvon portti ja auditointiloki
- [Claude Coden käyttöönotto](/fi/docs/ai-agents-claude-code): Claude Coden määritys vaihe vaiheelta
- [Cursorin käyttöönotto](/fi/docs/ai-agents-cursor): Cursor IDE -integraatio
- [JSON-tulosteen viite](/fi/docs/ai-agents-json-output): JSON-tulosteen täydellinen dokumentaatio
- [AGENTS.md-malli](/fi/docs/agents-md-template): valmiiksi kopioitava agentin konfiguraatiomalli
