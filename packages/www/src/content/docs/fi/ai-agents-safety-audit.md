---
title: Tekoälyagenttien toimien auditointiloki
description: Lue ja todenna paikallinen, peukaloinnin paljastava auditointiloki, joka tallentaa jokaisen rdc:n kautta tehdyn konfiguraation muutoksen, eston ja paljastuksen.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: fi
sourceHash: "e4ad9668090b51c9"
---

Jokainen `rdc`:n kautta tehty konfiguraation muutos, esto ja `--reveal`-valtuutus kirjoittaa yhden rivin paikalliseen auditointilokiin. Jokaisella rivillä on edellisen rivin tiiviste, joten minkä tahansa rivin muokkaaminen tai poistaminen katkaisee ketjun kaikilta sen jälkeisiltä riveiltä. Lokissa ei koskaan ole salaisia arvoja, joten sen voi turvallisesti jakaa tietoturvatarkastajalle tai liittää vikailmoitukseen. Ketjulla on rajansa: loki on tiedosto tietokoneella, jolla `rdc`:tä ajetaan, joten tietokonetta hallitseva henkilö voisi silti vaihtaa koko tiedoston.

## Mitä rivi tallentaa

Jokainen rivi on JSON-muotoinen ja sisältää ajan, tekijän (`human` tai `agent` sekä signaalit, joista agentti tunnistettiin), komennon, konfiguraatiopolut, joihin komento koski, lopputuloksen ja edellisen rivin tiivisteen. Lopputulos on `ok`, `refused` (perusteluineen) tai `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Loki on käyttäjän Rediacc-konfiguraatiohakemistossa, vain kyseinen käyttäjä voi lukea sen, ja se kierrätetään, kun koko on 10 Mt. Salattua konfiguraatiovarastoa käyttävillä organisaatioilla palvelin ylläpitää toista ketjua organisaatiota ja päivää kohti.

## Lokin lukeminen

1. Listaa viimeisimmät merkinnät: `rdc config audit log --since 24h`.
2. Rajaa polun mukaan: `rdc config audit log --path '/credentials/*'`.
3. Näytä vain agentin toimet: `rdc config audit log --actor agent`.
4. Seuraa uusia merkintöjä reaaliajassa: `rdc config audit tail` (Ctrl+C lopettaa).

## Ketjun todentaminen

Suorita `rdc config audit verify`. Se ilmoittaa joko, että ketju on ehjä N merkinnän osalta, tai ensimmäisen rivin, jossa tiedostoa on muokattu tai se on vioittunut.

## Mitä loki ei koskaan sisällä

- Salaisia arvoja, salalauseita, tunnuksia tai SSH-avaimia selväkielisinä.
- Epäonnistuneen `--current`-tarkistuksen vanhaa ja uutta arvoa. Näkyviin tulee vain 8 merkin tiivisteen alku.

## Aiheeseen liittyvää

- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
- [Salaisuudet, peittäminen ja haaraumat](/fi/docs/ai-agents-safety-secrets)
- [Turvallisuusmalli](/fi/docs/security-model)
