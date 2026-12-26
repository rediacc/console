---
title: "Repositorygeheimen"
description: "Geef inloggegevens bij een deployment aan containers door zonder ze in de image van de repository te schrijven, en houd ze uit forks."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: nl
sourceHash: "e76a68871a2026e5"
---

# Repositorygeheimen

Geheimen per repository zijn inloggegevens voor het moment van deployment, die aan containers worden geleverd zonder in de versleutelde image van de repository te worden geschreven. Ze staan los van de gegevens van de repository, dus een fork erft ze nooit. Een fork begint met een lege lijst geheimen en kan niet als de productie-identiteit tegenover externe diensten optreden.

Geheimen zijn alleen schrijfbaar. `get` geeft een SHA-256-digest terug, nooit de waarde, zowel aan mensen als aan agents. Een vergeten waarde zoekt u op in een wachtwoordmanager en roteert u.

Voor een begeleide doorloop van instellen, deployen, verifiëren en roteren, zie de [tutorial Geheimen beheren](/nl/docs/tutorial-managing-secrets).

## Geheimen beheren

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Stel** een nieuwe sleutel **in** met `--current ""`.
2. **Verwijder** een bestaande sleutel met `--current -` en de huidige waarde via stdin, als bewijs dat u die kent. Wilt u een sleutel **overschrijven**, verwijder hem dan eerst en stel daarna de nieuwe waarde in.
3. **Roteer** zonder de vorige waarde te kennen door in plaats daarvan `--rotate-secret` op te geven. Dit komt als rotatie in het auditlogboek. `--current` en `--rotate-secret` sluiten elkaar uit.

`-` leest een waarde van stdin, zodat die niet in de shellgeschiedenis en de processenlijst terechtkomt. Eén aanroep leest één waarde. Daarom zijn voor overschrijven twee opdrachten nodig. Een geheim staat nooit op de opdrachtregel. `DB_HOST` hierboven is een adres en geen geheim, dus de waarde ervan mag daar staan.

## Manieren van levering

| Modus | Levering | Gebruiken voor |
|---|---|---|
| `env` | Geëxporteerd als `REDIACC_SECRET_<KEY>`, in compose aangeroepen als `${REDIACC_SECRET_<KEY>}` | Verbindingsreeksen die de applicatie al uit de omgeving leest |
| `file` | Geschreven naar een bestand in het geheugen op de host, aangekoppeld via `secrets:` in compose, gelezen op `/run/secrets/<name>` | Alles wat gevoelig is. De waarde verschijnt niet in `docker inspect` of in de omgeving van het proces |

Een compose-bestand dat beide gebruikt:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

De naam in kleine letters (`stripe_live_key`) is de bestandsnaam in de container. Het laatste deel van het hostpad in hoofdletters komt overeen met de `--key` die u aan `secret set` heeft gegeven. `renet compose` vult `${REDIACC_NETWORK_ID}` in.

## Regels voor isolatie

- Een pad bij `secrets:`, `configs:` of `env_file:` in compose dat naar de map met geheimen van een andere repository wijst, wordt geweigerd, en `--unsafe` heft dat niet op.
- De sandbox van de Rediaccfile kan alleen de geheimen van de eigen repository lezen.
- `rdc repo fork` kopieert geen geheimen. Voer `rdc repo secret set` op de fork uit om de fork eigen geheimen te geven.

## Agents

`repo secret list` en `repo secret get` zijn als MCP-tools beschikbaar voor AI-agents en geven alleen namen en digests terug. `set` en `unset` blijven in de CLI, waar agents dezelfde controle met `--current` krijgen als mensen. Als die controle weigert, bevat de JSON-fout opdrachten in `errors[].next.options[].run`, die een agent woordelijk aan de gebruiker doorgeeft. Zie [Veiligheid van AI-agents](/nl/docs/ai-agents-safety).

## Gerelateerd

- [Repository's](/nl/docs/repositories)
- [Diensten](/nl/docs/services)
- [Spiekbrief met opdrachten](/nl/docs/rdc-cheat-sheet#per-repo-secrets)
