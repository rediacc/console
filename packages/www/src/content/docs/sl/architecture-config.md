---
title: Zgradba konfiguracije
description: Konfiguracijska datoteka CLI, kaj vsebuje vsak razdelek in kako jo varno urejati
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: sl
sourceHash: "498de775a1d24bed"
---

# Zgradba konfiguracije

Vsaka konfiguracija je ena datoteka JSON v `~/.config/rediacc/`. Privzeta je `rediacc.json`, poimenovana konfiguracija pa uporabi svoje ime kot ime datoteke (`production.json`). Polja so združena po namenu, na najvišji ravni pa `schemaVersion` (trenutno `3`) omogoča, da CLI zavrne datoteke, ki jih ne razume.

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

## Razdelki

| Razdelek | Vsebina |
|---|---|
| `id`, `version` | Stalen UUID in števec, ki se poveča ob vsaki spremembi in odkriva sočasna urejanja v shrambi konfiguracij |
| `defaults` | Neobčutljive privzete vrednosti, kot so `machine`, `language` in `universalUser` |
| `credentials` | Par ključev SSH, znani gostitelji in žeton API za DNS |
| `resources.machines` | Podatki za povezavo SSH za vsak stroj |
| `resources.repositories` | GUID in ključ diska vsakega repozitorija |
| `resources.backupStrategies` | Urnik, način, hramba in cilji |
| `infra` | Nastavitve potrdil in DNS |
| `encryption.mode` | `plaintext` (privzeto) ali `master-password` |
| `remote` | Obstaja samo, ko se konfiguracija sinhronizira s [šifrirano shrambo konfiguracij](/sl/docs/config-storage) |

Z `master-password` je vsaka skrivnost šifrirana posebej, poziv pa se prikaže samo, ko ukaz bere skrivnost, zato `rdc machine list` nikoli ne sprašuje.

## Varno urejanje

Raje uporabite CLI kot urejevalnik besedil.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` spremeni eno vrednost. Občutljiva polja zahtevajo `--current`, ki dokaže, da staro vrednost poznate.
- Skrivnost nikoli ne stoji v ukazni vrstici. `-` jo prebere iz stdin, zato je ni v zgodovini lupine in na seznamu procesov. En klic prebere eno vrednost, zato `config field unset` najprej odstrani staro, `--current null` pa nato pove, da vrednosti ni. Vrednost, ki ni skrivnost, na primer vrata, lahko ostane v ukazni vrstici.
- `config edit` odpre urejevalnik za ljudi z zakritimi vrednostmi. `--dump` izpiše kopijo samo za branje, ki je varna za skripte in agente.
- `config audit` navaja vsako spremembo, zavrnitev in razkritje.

Datoteka vsebuje ključe SSH, ključe diskov in žetone, zato se zapiše z dovoljenji `0600`. Nikoli je ne delite in je ne dodajte v Git. Občutljiva polja so [privzeto zakrita](/sl/docs/ai-agents-safety) in se v berljivi obliki prikažejo samo z `--reveal` v interaktivnem terminalu.

## Sinhronizirane konfiguracije

Sinhronizirana konfiguracija pošlje samo šifrirano vsebino, strežnik pa zavrne zapis, ki poskuša spremeniti občutljivo vrednost brez dokaza o stari ali izpusti zaščiteno polje. Glejte [Varnost shrambe konfiguracij](/sl/docs/config-storage-security) in [Varnostni model](/sl/docs/security-model).

## Povezane strani

- [Arhitektura](/sl/docs/architecture)
- [Shramba konfiguracij](/sl/docs/config-storage)
- [Vpis in sinhronizacija](/sl/docs/config-storage-sync)
