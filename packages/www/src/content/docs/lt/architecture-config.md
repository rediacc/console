---
title: Konfigūracijos sandara
description: CLI konfigūracijos failas, kas yra kiekvienoje jo dalyje ir kaip jį saugiai redaguoti
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: lt
sourceHash: "498de775a1d24bed"
---

# Konfigūracijos sandara

Kiekviena konfigūracija yra vienas JSON failas kataloge `~/.config/rediacc/`. Numatytasis failas yra `rediacc.json`, o pavadintos konfigūracijos failo vardas sutampa su jos pavadinimu (`production.json`). Laukai sugrupuoti pagal paskirtį, o aukščiausio lygio `schemaVersion` (šiuo metu `3`) leidžia CLI atmesti failus, kurių ji nesupranta.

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

## Dalys

| Dalis | Turinys |
|---|---|
| `id`, `version` | Pastovus UUID ir skaitiklis, didėjantis su kiekvienu pakeitimu, pagal kurį aptinkami vienalaikiai pakeitimai konfigūracijų duomenų saugykloje |
| `defaults` | Nejautrios numatytosios reikšmės, pavyzdžiui, `machine`, `language` ir `universalUser` |
| `credentials` | SSH raktų pora ir žinomi serveriai (known hosts) bei DNS API žetonas |
| `resources.machines` | Kiekvieno įrenginio SSH prisijungimo duomenys |
| `resources.repositories` | Kiekvienos saugyklos GUID ir disko raktas |
| `resources.backupStrategies` | Tvarkaraštis, režimas, saugojimo trukmė ir paskirties vietos |
| `infra` | Sertifikatų ir DNS nustatymai |
| `encryption.mode` | `plaintext` (numatytasis) arba `master-password` |
| `remote` | Yra tik tada, kai konfigūracija sinchronizuojama su [šifruota konfigūracijų duomenų saugykla](/lt/docs/config-storage) |

Pasirinkus `master-password`, kiekviena paslaptis šifruojama atskirai, o slaptažodžio prašoma tik tada, kai komanda skaito paslaptį, todėl `rdc machine list` niekada neklausia.

## Saugus redagavimas

Geriau naudokite CLI, o ne teksto redaktorių.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` pakeičia vieną reikšmę. Jautriems laukams reikia `--current`, kuris įrodo, kad žinoma senoji reikšmė.
- Paslaptis niekada nerašoma komandų eilutėje. `-` ją nuskaito iš stdin, todėl ji nepatenka į komandų apvalkalo istoriją ir procesų sąrašą. Vienas iškvietimas nuskaito vieną reikšmę, todėl `config field unset` pirmiausia pašalina senąją, o `--current null` tada nurodo, kad reikšmės nėra. Reikšmė, kuri nėra paslaptis, pavyzdžiui, prievadas, gali likti komandų eilutėje.
- `config edit` atveria žmonėms skirtą redaktorių su paslėptomis paslaptimis. `--dump` išveda tik skaitomą kopiją, saugią scenarijams ir agentams.
- `config audit` rodo kiekvieną pakeitimą, atmetimą ir atskleidimą.

Faile yra SSH raktai, disko raktai ir žetonai, todėl jis įrašomas su `0600` teisėmis. Niekada jo niekam neduokite ir neįtraukite į versijų saugyklą (commit). Jautrūs laukai [pagal numatytuosius nustatymus paslėpti](/lt/docs/ai-agents-safety) ir atviru tekstu rodomi tik nurodžius `--reveal` interaktyviame terminale.

## Sinchronizuojamos konfigūracijos

Sinchronizuojama konfigūracija siunčia tik šifruotą turinį, o serveris atmeta įrašymą, kuriuo bandoma pakeisti jautrią reikšmę neįrodžius senosios arba pašalinti apsaugotą lauką. Žr. [Konfigūracijų duomenų saugyklos saugumas](/lt/docs/config-storage-security) ir [Saugumo modelis](/lt/docs/security-model).

## Susiję puslapiai

- [Architektūra](/lt/docs/architecture)
- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
- [Registravimas ir sinchronizavimas](/lt/docs/config-storage-sync)
