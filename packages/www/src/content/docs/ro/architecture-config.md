---
title: Structura configurației
description: Fișierul de configurare al CLI-ului, ce conține fiecare secțiune și cum îl editați în siguranță
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: ro
sourceHash: "498de775a1d24bed"
---

# Structura configurației

Fiecare configurație este un fișier JSON în `~/.config/rediacc/`. Cea implicită este `rediacc.json`, iar o configurație cu nume folosește numele ca nume de fișier (`production.json`). Câmpurile sunt grupate după scop, iar `schemaVersion` de la primul nivel (în prezent `3`) îi permite CLI-ului să respingă fișierele pe care nu le înțelege.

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

## Secțiuni

| Secțiune | Conținut |
|---|---|
| `id`, `version` | Un UUID fix și un contor care crește la fiecare modificare, folosit pentru a detecta editările simultane din spațiul de configurații |
| `defaults` | Valori implicite nesensibile, cum sunt `machine`, `language` și `universalUser` |
| `credentials` | Perechea de chei SSH și gazdele cunoscute, precum și tokenul API pentru DNS |
| `resources.machines` | Datele de conectare SSH pentru fiecare sistem |
| `resources.repositories` | GUID-ul și cheia de disc a fiecărui depozit |
| `resources.backupStrategies` | Programare, mod, păstrare și destinații |
| `infra` | Setări pentru certificate și DNS |
| `encryption.mode` | `plaintext` (implicit) sau `master-password` |
| `remote` | Prezent numai când configurația se sincronizează cu [spațiul de configurații criptat](/ro/docs/config-storage) |

Cu `master-password`, fiecare secret este criptat separat, iar parola vi se cere numai când o comandă citește un secret, așa că `rdc machine list` nu o cere niciodată.

## Editare în siguranță

Folosiți CLI-ul în locul unui editor de text.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` schimbă o singură valoare. Câmpurile sensibile cer `--current`, care dovedește că știți valoarea veche.
- Un secret nu se scrie niciodată în linia de comandă. `-` îl citește de la stdin, astfel că el nu ajunge în istoricul shellului și nici în lista de procese. Un apel citește o singură valoare, așa că `config field unset` o elimină întâi pe cea veche, iar apoi `--current null` spune că nu există niciuna. O valoare care nu este secretă, cum ar fi un port, poate rămâne în comandă.
- `config edit` deschide pentru oameni un editor cu valorile mascate. `--dump` afișează o copie numai pentru citire, sigură pentru scripturi și agenți.
- `config audit` listează fiecare modificare, refuz și afișare de secrete.

Fișierul conține chei SSH, cheile de disc ale depozitelor și tokenuri, de aceea este scris cu permisiunile `0600`. Nu îl partajați și nu îl includeți în Git. Câmpurile sensibile sunt [mascate implicit](/ro/docs/ai-agents-safety) și apar în clar numai cu `--reveal` într-un terminal interactiv.

## Configurații sincronizate

O configurație sincronizată trimite numai conținut criptat, iar serverul refuză o scriere care încearcă să schimbe o valoare sensibilă fără a o dovedi pe cea veche sau care elimină un câmp protejat. Consultați [Securitatea stocării configurațiilor](/ro/docs/config-storage-security) și [Modelul de securitate](/ro/docs/security-model).

## Pagini conexe

- [Arhitectură](/ro/docs/architecture)
- [Stocarea configurațiilor](/ro/docs/config-storage)
- [Înregistrare și sincronizare](/ro/docs/config-storage-sync)
