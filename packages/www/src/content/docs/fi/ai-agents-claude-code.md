---
title: Claude Coden käyttöönotto
description: Vaiheittainen opas Claude Coden määrittämiseen Rediacc-infrastruktuurin itsenäistä hallintaa varten.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: fi
sourceHash: "3202010b720b586d"
---

Claude Code toimii Rediaccin kanssa `rdc`-CLI:n kautta. Projektitiedosto antaa sille komennot ja säännöt kerralla, ja CLI tunnistaa Claude Coden agentiksi ja soveltaa [agenttien suojakaiteita](/fi/docs/ai-agents-safety): arkaluonteiset muutokset vaativat valitsimen `--current`, `rdc config edit` hylätään, ja alkuperäiset säilöt (grand) pysyvät suljettuina, ellei ihminen erikseen salli niitä.

## Käyttöönotto

1. Asenna CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Kopioi [AGENTS.md-malli](/fi/docs/agents-md-template) projektin juureen nimellä `CLAUDE.md`.
3. Käynnistä Claude Code projektihakemistossa. Se lukee `CLAUDE.md`-tiedoston käynnistyessään ja pitää sen kontekstinaan.

Suppea `CLAUDE.md` tarvitsee yleisimmät toiminnot ja kolme sääntöä:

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

## Salli vain lukevat komennot etukäteen

Claude Code pyytää lupaa ennen `rdc`-komennon ajamista. Jos haluat ohittaa kyselyn vain lukevissa tarkistuksissa, salli nämä komentomallit Claude Coden asetuksissa:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Jätä `rdc repo up` ja `rdc repo delete` pois luettelosta, jotta Claude Code kysyy joka kerta.

## Esimerkkitehtäviä

Tarkista kone: pyydä koneen `prod-1` tilaa. Claude Code ajaa komennon `rdc machine status prod-1 -o json` ja lukee koneen, säilöt, kontit ja palvelut.

Ota säilö käyttöön:

1. Pyydä ottamaan `mail` käyttöön koneella `prod-1`.
2. Claude Code esikatselee komennolla `rdc repo up mail@prod-1 --dry-run -o json`.
3. Hyväksynnän jälkeen se ajaa komennon `rdc repo up mail@prod-1 --yes`.

Selvitä viallisen kontin ongelma:

1. Claude Code luettelee konttien tilat komennolla `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Se lukee viimeisimmät lokit komennolla `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Synkronoi tiedostot: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` näyttää esikatselun, ja sama komento ilman `--dry-run`-valitsinta siirtää tiedostot.

## Vinkkejä

- Claude Code toimii ilman päätettä, joten tuloste on jo JSON-muodossa eikä `-o json` ole pakollinen.
- Komennolla `rdc --help-all` Claude Code löytää kaikki komennot.
- `--fields` pitää kontekstin käytön pienenä, kun vain jotkin avaimet ovat tarpeen.
- Kun ennakkoehto ei täyty, Claude Code välittää käyttäjälle komennon, joka on virheen kentässä `next.options[].run`.

## Aiheeseen liittyvää

- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
- [MCP-palvelimen käyttöönotto](/fi/docs/ai-agents-mcp)
- [JSON-tulosteen viite](/fi/docs/ai-agents-json-output)
