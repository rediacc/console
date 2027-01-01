---
title: Konfigurationens opbygning
description: CLI'ens konfigurationsfil, hvad hver sektion indeholder, og hvordan du redigerer den sikkert
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: da
sourceHash: "498de775a1d24bed"
---

# Konfigurationens opbygning

Hver konfiguration er én JSON-fil i `~/.config/rediacc/`. Standarden er `rediacc.json`, og en navngiven konfiguration bruger sit navn som filnavn (`production.json`). Felterne er grupperet efter formål, og feltet `schemaVersion` på øverste niveau (i øjeblikket `3`) lader CLI'en afvise filer, den ikke forstår.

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

## Sektioner

| Sektion | Indhold |
|---|---|
| `id`, `version` | Et fast UUID og en tæller, der stiger ved hver ændring og bruges til at opdage samtidige redigeringer i konfigurationslageret |
| `defaults` | Ikke-følsomme standardværdier som `machine`, `language` og `universalUser` |
| `credentials` | SSH-nøgleparret og kendte værter samt DNS-API-tokenet |
| `resources.machines` | SSH-forbindelsesoplysninger pr. maskine |
| `resources.repositories` | Hvert repositorys GUID og disknøgle |
| `resources.backupStrategies` | Tidsplan, tilstand, opbevaring og destinationer |
| `infra` | Indstillinger for certifikater og DNS |
| `encryption.mode` | `plaintext` (standard) eller `master-password` |
| `remote` | Findes kun, når konfigurationen synkroniseres med det [krypterede konfigurationslager](/da/docs/config-storage) |

Med `master-password` krypteres hver hemmelighed for sig, og du bliver kun bedt om adgangskoden, når en kommando læser en hemmelighed, så `rdc machine list` spørger aldrig.

## Rediger sikkert

Brug hellere CLI'en end en teksteditor.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` ændrer én værdi. Følsomme felter kræver `--current`, som beviser, at du kender den gamle værdi.
- En hemmelighed skrives aldrig på kommandolinjen. `-` læser den fra stdin, så den holdes ude af shellhistorikken og proceslisten. Ét kald læser én værdi. Derfor fjerner `config field unset` den gamle værdi først, og `--current null` angiver derefter, at der ikke er nogen værdi. En værdi, der ikke er hemmelig, for eksempel en port, kan blive stående på kommandolinjen.
- `config edit` åbner en editor med skjulte værdier til mennesker. `--dump` udskriver en skrivebeskyttet kopi, som er sikker for scripts og agenter.
- `config audit` viser alle ændringer, afvisninger og visninger af hemmeligheder.

Filen indeholder SSH-nøgler, disknøgler og tokens, så den skrives med tilladelserne `0600`. Del den aldrig, og commit den ikke. Følsomme felter er [skjult som standard](/da/docs/ai-agents-safety) og vises kun i klartekst med `--reveal` i en interaktiv terminal.

## Synkroniserede konfigurationer

En synkroniseret konfiguration sender kun krypteret indhold, og serveren afviser en skrivning, der forsøger at ændre en følsom værdi uden bevis for den gamle, eller som fjerner et beskyttet felt. Se [Sikkerheden i konfigurationslageret](/da/docs/config-storage-security) og [Sikkerhedsmodel](/da/docs/security-model).

## Relateret

- [Arkitektur](/da/docs/architecture)
- [Konfigurationslager](/da/docs/config-storage)
- [Tilmelding og synkronisering](/da/docs/config-storage-sync)
