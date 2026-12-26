---
title: Opbouw van de configuratie
description: Het configuratiebestand van de CLI, wat elke sectie bevat en hoe u het veilig bewerkt
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: nl
sourceHash: "498de775a1d24bed"
---

# Opbouw van de configuratie

Elke configuratie is één JSON-bestand in `~/.config/rediacc/`. De standaard is `rediacc.json`, en een configuratie met een naam gebruikt die naam als bestandsnaam (`production.json`). De velden zijn gegroepeerd naar doel, en dankzij `schemaVersion` op het hoogste niveau (nu `3`) kan de CLI bestanden weigeren die ze niet begrijpt.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Secties

| Sectie | Inhoud |
|---|---|
| `id`, `version` | Een vaste UUID en een teller die bij elke wijziging oploopt, om gelijktijdige bewerkingen in de configuratieopslag te herkennen |
| `defaults` | Niet-gevoelige standaardwaarden zoals `machine`, `language` en `universalUser` |
| `credentials` | Het SSH-sleutelpaar en de bekende hosts, en het DNS-API-token |
| `resources.machines` | SSH-verbindingsgegevens per machine |
| `resources.repositories` | De GUID en de schijfsleutel van elke repository |
| `resources.backupStrategies` | Planning, modus, bewaartermijn en bestemmingen |
| `infra` | Certificaat- en DNS-instellingen |
| `encryption.mode` | `plaintext` (standaard) of `master-password` |
| `remote` | Alleen aanwezig als de configuratie synchroniseert met de [versleutelde configuratieopslag](/nl/docs/config-storage) |

Met `master-password` wordt elk geheim afzonderlijk versleuteld. De vraag om het wachtwoord verschijnt alleen wanneer een opdracht een geheim leest, dus `rdc machine list` vraagt er nooit om.

## Veilig bewerken

Gebruik liever de CLI dan een teksteditor.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` wijzigt één waarde. Bij gevoelige velden is `--current` nodig, waarmee u bewijst dat u de oude waarde kent.
- Een geheim staat nooit op de opdrachtregel. `-` leest het van stdin, zodat het niet in de shellgeschiedenis en de processenlijst terechtkomt. Eén aanroep leest één waarde. Daarom verwijdert `config field unset` eerst de oude waarde, en `--current null` geeft daarna aan dat er geen waarde is. Een waarde die niet geheim is, zoals een poort, mag op de opdrachtregel blijven staan.
- `config edit` opent voor mensen een editor met afgeschermde waarden. `--dump` toont een alleen-lezenkopie die veilig is voor scripts en agents.
- `config audit` toont elke wijziging, weigering en onthulling.

Het bestand bevat SSH-sleutels, schijfsleutels van repository's en tokens, en wordt daarom met `0600`-rechten geschreven. Deel het nooit en commit het niet. Gevoelige velden zijn [standaard afgeschermd](/nl/docs/ai-agents-safety) en verschijnen alleen leesbaar met `--reveal` op een interactieve terminal.

## Gesynchroniseerde configuraties

Een gesynchroniseerde configuratie verstuurt alleen versleutelde inhoud. De server weigert een schrijfactie die een gevoelige waarde probeert te wijzigen zonder bewijs dat de oude bekend is, of die een beschermd veld weglaat. Zie [Beveiliging van de configuratieopslag](/nl/docs/config-storage-security) en het [Beveiligingsmodel](/nl/docs/security-model).

## Gerelateerd

- [Architectuur](/nl/docs/architecture)
- [Configuratieopslag](/nl/docs/config-storage)
- [Aanmelden en synchroniseren](/nl/docs/config-storage-sync)
