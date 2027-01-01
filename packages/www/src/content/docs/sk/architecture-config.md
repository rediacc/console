---
title: Štruktúra konfigurácie
description: Konfiguračný súbor CLI, čo obsahujú jednotlivé sekcie a ako ho bezpečne upravovať
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: sk
sourceHash: "498de775a1d24bed"
---

# Štruktúra konfigurácie

Každá konfigurácia je jeden súbor JSON v `~/.config/rediacc/`. Predvolený je `rediacc.json` a pomenovaná konfigurácia používa svoj názov ako meno súboru (`production.json`). Polia sú zoskupené podľa účelu a `schemaVersion` na najvyššej úrovni (aktuálne `3`) umožňuje CLI odmietnuť súbory, ktorým nerozumie.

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

## Sekcie

| Sekcia | Obsah |
|---|---|
| `id`, `version` | Pevný identifikátor UUID a počítadlo, ktoré sa zvyšuje pri každej zmene a slúži na zistenie súbežných úprav v úložisku konfigurácií |
| `defaults` | Predvolené hodnoty, ktoré nie sú citlivé, napríklad `machine`, `language` a `universalUser` |
| `credentials` | Pár kľúčov SSH a známi hostitelia a token DNS API |
| `resources.machines` | Údaje o pripojení SSH pre každý stroj |
| `resources.repositories` | GUID a kľúč disku každého repozitára |
| `resources.backupStrategies` | Plán, režim, uchovávanie a ciele |
| `infra` | Nastavenia certifikátov a DNS |
| `encryption.mode` | `plaintext` (predvolené) alebo `master-password` |
| `remote` | Prítomné len vtedy, keď sa konfigurácia synchronizuje do [šifrovaného úložiska konfigurácií](/sk/docs/config-storage) |

S režimom `master-password` sa každé tajomstvo šifruje samostatne a výzva sa zobrazí len vtedy, keď príkaz číta tajomstvo, takže `rdc machine list` sa nikdy nepýta.

## Bezpečné úpravy

Uprednostnite CLI pred textovým editorom.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` zmení jednu hodnotu. Citlivé polia vyžadujú `--current`, čím preukážete, že poznáte starú hodnotu.
- Tajomstvo sa nikdy nepíše do príkazového riadka. `-` ho prečíta zo stdin, takže sa nedostane do histórie shellu ani do zoznamu procesov. Jedno volanie prečíta jednu hodnotu, preto `config field unset` najprv odstráni starú a `--current null` potom hovorí, že žiadna nie je. Hodnota, ktorá nie je tajomstvom, napríklad port, môže v príkaze zostať.
- `config edit` otvorí editor so zamaskovanými hodnotami pre ľudí. `--dump` vypíše kópiu len na čítanie, ktorá je bezpečná pre skripty a agentov.
- `config audit` vypíše každú zmenu, odmietnutie a odhalenie.

Súbor obsahuje kľúče SSH, kľúče diskov a tokeny, preto sa zapisuje s oprávneniami `0600`. Nikdy ho nezdieľajte ani necommitujte. Citlivé polia sú [predvolene zamaskované](/sk/docs/ai-agents-safety) a v čitateľnej podobe sa zobrazia len s `--reveal` v interaktívnom termináli.

## Synchronizované konfigurácie

Synchronizovaná konfigurácia odosiela len šifrovaný obsah a server odmietne zápis, ktorý sa pokúša zmeniť citlivú hodnotu bez preukázania starej alebo ktorý vypúšťa chránené pole. Pozrite si [Zabezpečenie úložiska konfigurácií](/sk/docs/config-storage-security) a [Bezpečnostný model](/sk/docs/security-model).

## Súvisiace

- [Architektúra](/sk/docs/architecture)
- [Úložisko konfigurácií](/sk/docs/config-storage)
- [Registrácia a synchronizácia úložiska konfigurácií](/sk/docs/config-storage-sync)
