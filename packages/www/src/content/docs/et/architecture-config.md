---
title: Seadistuse struktuur
description: CLI seadistusfail, mida iga jaotis sisaldab ja kuidas seda ohutult muuta
category: Concepts
tags:
  - cli
  - configuration
subcategory: architecture
order: 0.2
language: et
sourceHash: "bd1035f5e4167cbf"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Seadistuse struktuur

Iga seadistus on üks JSON-fail kaustas `~/.config/rediacc/`. Vaikeseadistus on `rediacc.json` ja nimega seadistus kasutab failinimena oma nime (`production.json`). Väljad on rühmitatud otstarbe järgi ning ülemise taseme `schemaVersion` (praegu `3`) laseb CLI-l tagasi lükata faile, millest see aru ei saa.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "...", "networkId": 2816 } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Jaotised

| Jaotis | Sisu |
|---|---|
| `id`, `version` | Fikseeritud UUID ja loendur, mis kasvab iga muudatusega ning mida kasutatakse konfiguratsioonisalve samaaegsete muudatuste tuvastamiseks |
| `defaults` | Mittetundlikud vaikeväärtused, näiteks `machine`, `language` ja `universalUser` |
| `credentials` | SSH võtmepaar ja teadaolevad hostid ning DNS API token |
| `resources.machines` | SSH ühenduse andmed masina kohta |
| `resources.repositories` | Iga hoidla GUID, krüptimismandaat ja võrgu ID |
| `resources.backupStrategies` | Ajakava, režiim, säilitus ja sihtkohad |
| `infra` | Sertifikaadi ja DNS-i seaded |
| `encryption.mode` | `plaintext` (vaikimisi) või `master-password` |
| `remote` | Olemas ainult siis, kui seadistus sünkroonitakse [konfiguratsioonisalvega](/et/docs/config-storage) |

Režiimiga `master-password` krüptitakse iga saladus eraldi ja küsimus ilmub ainult siis, kui käsk loeb saladust, nii et `rdc machine list` ei küsi kunagi.

## Ohutu muutmine

Eelista CLI-d tekstiredaktorile.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
rdc config field set --pointer /credentials/cfDnsApiToken --current "$OLD" --new "$NEW"
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` muudab ühte väärtust. Tundlikud väljad vajavad lippu `--current`, mis tõestab, et vana väärtus on teada.
- `config edit` avab inimestele varjatud redaktori. `--dump` prindib kirjutuskaitstud koopia, mis on skriptidele ja agentidele ohutu.
- `config audit` loetleb iga muudatuse, keeldumise ja paljastamise.

Fail sisaldab SSH-võtmeid, hoidlamandaate ja tokeneid, seega kirjutatakse see õigustega `0600`. Ära jaga seda ega sissekanna seda. Tundlikud väljad on [vaikimisi varjatud](/et/docs/ai-agents-safety) ja ilmuvad avatekstina ainult lipuga `--reveal` interaktiivses terminalis.

## Sünkroonitud seadistused

Sünkroonitud seadistus saadab ainult krüptitud sisu ning server lükkab tagasi kirjutuse, mis püüab muuta tundlikku väärtust vana väärtust tõestamata või eemaldab kaitstud välja. Vaata [Konfiguratsioonisalve turvalisus](/et/docs/config-storage-security) ja [Turvamudel](/et/docs/security-model).

## Seotud

- [Arhitektuur](/et/docs/architecture)
- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Registreerimine ja sünkroonimine](/et/docs/config-storage-sync)
