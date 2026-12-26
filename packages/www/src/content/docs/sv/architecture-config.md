---
title: Konfigurationens struktur
description: CLI:ts konfigurationsfil, vad varje avsnitt innehåller och hur du redigerar den säkert
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: sv
sourceHash: "498de775a1d24bed"
---

# Konfigurationens struktur

Varje konfiguration är en JSON-fil i `~/.config/rediacc/`. Standardfilen är `rediacc.json`, och en namngiven konfiguration använder sitt namn som filnamn (`production.json`). Fälten är grupperade efter syfte, och `schemaVersion` på översta nivån (för närvarande `3`) gör att CLI:t kan avvisa filer som det inte förstår.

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

## Avsnitt

| Avsnitt | Innehåll |
|---|---|
| `id`, `version` | Ett fast UUID och en räknare som ökar vid varje ändring och används för att upptäcka samtidiga ändringar i konfigurationslagret |
| `defaults` | Standardvärden som inte är känsliga, till exempel `machine`, `language` och `universalUser` |
| `credentials` | SSH-nyckelparet och kända värdar samt API-token för DNS |
| `resources.machines` | Uppgifter för SSH-anslutningen per maskin |
| `resources.repositories` | GUID och disknyckel för varje repository |
| `resources.backupStrategies` | Schema, läge, lagringstid och mål |
| `infra` | Inställningar för certifikat och DNS |
| `encryption.mode` | `plaintext` (standard) eller `master-password` |
| `remote` | Finns bara när konfigurationen synkroniseras till det [krypterade konfigurationslagret](/sv/docs/config-storage) |

Med `master-password` krypteras varje hemlighet för sig, och du tillfrågas bara när ett kommando läser en hemlighet, så `rdc machine list` frågar aldrig.

## Redigera säkert

Använd hellre CLI:t än en textredigerare.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` ändrar ett värde. Känsliga fält kräver `--current`, som visar att du känner till det gamla värdet.
- En hemlighet skrivs aldrig på kommandoraden. `-` läser den från stdin, vilket håller den borta från skalhistoriken och processlistan. Ett anrop läser ett enda värde. Därför tar `config field unset` bort det gamla värdet först, och `--current null` anger sedan att det inte finns något värde. Ett värde som inte är hemligt, till exempel en port, kan stå kvar på kommandoraden.
- `config edit` öppnar en redigerare med maskerade värden för människor. `--dump` skriver ut en skrivskyddad kopia som är säker för skript och agenter.
- `config audit` listar varje ändring, nekande och visning.

Filen innehåller SSH-nycklar, disknycklar och tokens, så den skrivs med behörigheterna `0600`. Dela den aldrig och checka aldrig in den. Känsliga fält är [maskerade som standard](/sv/docs/ai-agents-safety) och visas i klartext bara med `--reveal` i en interaktiv terminal.

## Synkroniserade konfigurationer

En synkroniserad konfiguration skickar bara krypterat innehåll, och servern nekar en skrivning som försöker ändra ett känsligt värde utan att bevisa att det gamla är känt, eller som tar bort ett skyddat fält. Se [Säkerhet för konfigurationslagringen](/sv/docs/config-storage-security) och [Säkerhetsmodellen](/sv/docs/security-model).

## Relaterat

- [Arkitektur](/sv/docs/architecture)
- [Konfigurationslagring](/sv/docs/config-storage)
- [Registrering och synkronisering](/sv/docs/config-storage-sync)
