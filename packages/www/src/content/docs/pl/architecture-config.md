---
title: "Struktura konfiguracji"
description: "Plik konfiguracji CLI, zawartość poszczególnych sekcji i bezpieczne sposoby edycji"
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: pl
sourceHash: "498de775a1d24bed"
---

# Struktura konfiguracji

Każda konfiguracja to jeden plik JSON w `~/.config/rediacc/`. Domyślny nazywa się `rediacc.json`, a konfiguracja nazwana używa swojej nazwy jako nazwy pliku (`production.json`). Pola są pogrupowane według przeznaczenia, a `schemaVersion` na najwyższym poziomie (obecnie `3`) pozwala CLI odrzucać pliki, których nie rozumie.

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

## Sekcje

| Sekcja | Zawartość |
|---|---|
| `id`, `version` | Stały identyfikator UUID i licznik rosnący przy każdej zmianie, służący do wykrywania równoczesnych edycji w magazynie konfiguracji |
| `defaults` | Niewrażliwe wartości domyślne, takie jak `machine`, `language` i `universalUser` |
| `credentials` | Para kluczy SSH i znane hosty oraz token API DNS |
| `resources.machines` | Dane połączenia SSH dla każdej maszyny |
| `resources.repositories` | GUID i klucz dysku każdego repozytorium |
| `resources.backupStrategies` | Harmonogram, tryb, retencja i miejsca docelowe |
| `infra` | Ustawienia certyfikatów i DNS |
| `encryption.mode` | `plaintext` (domyślnie) albo `master-password` |
| `remote` | Występuje tylko wtedy, gdy konfiguracja synchronizuje się z [zaszyfrowanym magazynem konfiguracji](/pl/docs/config-storage) |

Przy `master-password` każdy sekret jest szyfrowany osobno, a pytanie o hasło pojawia się tylko wtedy, gdy polecenie odczytuje sekret, więc `rdc machine list` nigdy o nie nie pyta.

## Bezpieczna edycja

Lepiej używać CLI niż edytora tekstu.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` zmienia jedną wartość. Pola wrażliwe wymagają opcji `--current`, która dowodzi, że znasz starą wartość.
- Sekretu nigdy nie wpisuje się w wierszu poleceń. `-` odczytuje go ze standardowego wejścia, więc nie trafia on do historii powłoki ani na listę procesów. Jedno wywołanie odczytuje jedną wartość, dlatego `config field unset` najpierw usuwa starą, a potem `--current null` oznacza, że żadnej wartości nie ma. Wartość, która nie jest sekretem, na przykład numer portu, może pozostać w wierszu poleceń.
- `config edit` otwiera dla ludzi edytor z ukrytymi wartościami wrażliwymi. `--dump` wypisuje kopię tylko do odczytu, bezpieczną dla skryptów i agentów.
- `config audit` wyświetla wszystkie zmiany, odmowy i ujawnienia.

Plik zawiera klucze SSH, klucze dysków i tokeny, dlatego jest zapisywany z uprawnieniami `0600`. Nigdy go nie udostępniaj ani nie dodawaj do repozytorium kodu. Pola wrażliwe są [domyślnie ukryte](/pl/docs/ai-agents-safety) i pojawiają się jawnym tekstem tylko z `--reveal` w interaktywnym terminalu.

## Synchronizowane konfiguracje

Synchronizowana konfiguracja wysyła tylko zaszyfrowaną treść, a serwer odrzuca zapis, który próbuje zmienić wartość wrażliwą bez podania dowodu znajomości starej albo usuwa pole chronione. Zobacz [Bezpieczeństwo magazynu konfiguracji](/pl/docs/config-storage-security) i [Model bezpieczeństwa](/pl/docs/security-model).

## Powiązane

- [Architektura](/pl/docs/architecture)
- [Magazyn konfiguracji](/pl/docs/config-storage)
- [Rejestracja i synchronizacja](/pl/docs/config-storage-sync)
