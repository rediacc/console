---
title: "Overvågning: reparation"
description: "Anvend de sikre rettelser på fund om maskinens og repositoryernes tilstand, sæt et vedligeholdelsesvindue, og ret kollisioner i ACME-udfordringer."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: da
sourceHash: "c839e2225723c3cc"
---

# Overvågning: reparation

`rdc machine health` rapporterer kun. `rdc machine repair` handler på fund, der har en sikker rettelse, og kontrollerer derefter maskinen igen. Hver rettelse bekræfter først, at dens fund stadig findes, så en ny kørsel melder, at der intet er at gøre.

## Kør en reparation

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Kør med `--dry-run` for at se, hvad der ville blive kørt.
2. Kør uden det for at anvende de rettelser, der er tilladt som standard.
3. Læs den nye kontrol til sidst. Exit-koden er `0`, når der intet er tilbage, `1`, når der er advarsler eller punkter, kun operatøren kan klare, og `2`, når der stadig er en fejl eller et kritisk fund, eller når en rettelse er mislykket. Kommandoen afslutter aldrig med `3`.

Hver handling skrives til maskinens journal under mærket `rediacc-repair` og vises i listen `actions` i `--output json`.

## Klasser af rettelser

| Klasse | Adfærd |
|---|---|
| `auto-safe` | Kører som standard |
| `auto-with-backup` | Kører kun med `--with-backup` efter et vellykket snapshot; et mislykket snapshot annullerer rettelsen |
| `operator-only` | Kører aldrig. Kommandoen udskriver, hvad du selv skal køre |

Alt, der sletter navngivne data eller koster penge, er `operator-only`.

| Fund | Rettelse |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, og ryd derefter stoppede containere, løsrevne volumener og ubrugte images op |
| `container.unhealthy`, `container.restart-loop` | Genstart containeren |
| En Rediacc-tjeneste kører stadig en udskiftet version (koden ender på `.binary.replaced`) | Genstart de berørte tjenester i repositoryet (kun i vedligeholdelsesvinduet) |
| `cert.expiry.near` | Genstart proxyen, så den forsøger fornyelsen igen |
| `acme.challenge.cname-shared` | Tilføj en ACME-ankerpost (se nedenfor) |
| `repo.health.warning`, `repo.health.error` | Kør repositoryets `repair()` |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Udskrives som en kommando, du kan køre |

Fund uden rettelse, for eksempel SMART-fejl, temperatur, hukommelse og en mislykket verificering af en sikkerhedskopi, rapporteres kun. Oprydningen rører aldrig hjemmemapper for Hub-brugere.

## Vedligeholdelsesvindue

Nogle rettelser kører kun inden for maskinens vedligeholdelsesvindue, skrevet som `HH:MM-HH:MM` i UTC (det kan gå hen over midnat). En maskine uden et vindue kører dem aldrig af sig selv.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` kører manuelt de rettelser, der kun må køre i vinduet.

## Reparation af repositories

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Kommandoen kører de `repair()`-funktioner, som en Rediaccfile erklærer ([Tjenester](/da/docs/services)), med de samme klasser. En `repair()` uden erklæring er `operator-only` og kører kun, når du har bekræftet det, eller med `--yes`. Tilstanden kontrolleres igen bagefter, og exit-koden følger det endelige niveau: `0` ok eller ingen kontrol, `1` advarsel, `2` fejl eller en mislykket reparation.

## Kollisioner i ACME-udfordringer

En wildcard-DNS-post, der er en CNAME, får alle `_acme-challenge.<host>`-navne til at følge den, så fornyelser af certifikater kolliderer. Rettelsen tilføjer en TXT-post med værdien `rediacc-acme-anchor` ved hvert navn, der kolliderer, med proxyens Cloudflare-token og genstarter derefter proxyen. Eksisterende poster ændres aldrig. Det sker også under `rdc machine infra push`.

Ved en bevidst delegering, for eksempel når `_acme-challenge.mail.example.com` peger på en anden zone, skal du angive certifikatnavnet i `ACME_DELEGATED_NAMES` i proxyens `config.env`. Navne på listen får aldrig et anker og rapporteres ikke. Uden et brugbart Cloudflare-token efterlader en delegering fundet som `operator-only`. Når kontrollen ikke kan slå et navn op, rapporterer den `acme.challenge.unknown` som en advarsel.

## Relateret

- [Overvågning](/da/docs/monitoring)
- [Tjenester](/da/docs/services)
- [Repositories](/da/docs/repositories)
