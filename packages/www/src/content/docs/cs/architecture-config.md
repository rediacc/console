---
title: Struktura konfigurace
description: Konfigurační soubor CLI, co obsahují jeho sekce a jak ho bezpečně upravovat
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: cs
sourceHash: "498de775a1d24bed"
---

# Struktura konfigurace

Každá konfigurace je jeden soubor JSON v `~/.config/rediacc/`. Výchozí je `rediacc.json` a pojmenovaná konfigurace používá svůj název jako název souboru (`production.json`). Pole jsou seskupena podle účelu a díky `schemaVersion` na nejvyšší úrovni (aktuálně `3`) může CLI odmítnout soubory, kterým nerozumí.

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

## Sekce

| Sekce | Obsah |
|---|---|
| `id`, `version` | Neměnné UUID a počítadlo, které roste s každou změnou a slouží k odhalení souběžných úprav v úložišti konfigurací |
| `defaults` | Necitlivé výchozí hodnoty, například `machine`, `language` a `universalUser` |
| `credentials` | Pár klíčů SSH, známí hostitelé a API token pro DNS |
| `resources.machines` | Údaje pro připojení SSH ke každému stroji |
| `resources.repositories` | GUID a klíč disku každého repozitáře |
| `resources.backupStrategies` | Plán, režim, doba uchovávání a cíle |
| `infra` | Nastavení certifikátů a DNS |
| `encryption.mode` | `plaintext` (výchozí) nebo `master-password` |
| `remote` | Existuje jen tehdy, když se konfigurace synchronizuje s [šifrovaným úložištěm konfigurací](/cs/docs/config-storage) |

V režimu `master-password` je každý tajný údaj zašifrován samostatně a výzva se zobrazí, jen když příkaz tajný údaj čte, takže `rdc machine list` se nikdy neptá.

## Bezpečné úpravy

Dávejte přednost CLI před textovým editorem.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` změní jednu hodnotu. Citlivá pole vyžadují `--current`, čímž prokážete, že starou hodnotu znáte.
- Tajný údaj se nikdy nepíše do příkazového řádku. `-` ho přečte ze standardního vstupu, takže se nedostane do historie shellu ani do seznamu procesů. Jedno volání přečte jen jednu hodnotu, proto `config field unset` nejprve odstraní starou a `--current null` pak říká, že žádná není. Hodnota, která není tajná, například port, může v příkazu zůstat.
- `config edit` otevře pro člověka editor, ve kterém jsou citlivé hodnoty skryté. `--dump` vypíše kopii jen pro čtení, která je bezpečná pro skripty a agenty.
- `config audit` vypisuje všechny změny, odmítnutí a odhalení.

Soubor obsahuje klíče SSH, klíče disku repozitářů a tokeny, proto se zapisuje s oprávněními `0600`. Nikdy ho nesdílejte ani ho neukládejte do repozitáře Git. Citlivá pole jsou [ve výchozím nastavení skrytá](/cs/docs/ai-agents-safety) a v čitelné podobě se zobrazí jen s `--reveal` na interaktivním terminálu.

## Synchronizované konfigurace

Synchronizovaná konfigurace odesílá jen zašifrovaný obsah a server odmítne zápis, který se pokusí změnit citlivou hodnotu bez prokázání staré hodnoty nebo který vypustí chráněné pole. Viz [Zabezpečení úložiště konfigurací](/cs/docs/config-storage-security) a [Model zabezpečení](/cs/docs/security-model).

## Související

- [Architektura](/cs/docs/architecture)
- [Úložiště konfigurací](/cs/docs/config-storage)
- [Připojení a synchronizace](/cs/docs/config-storage-sync)
