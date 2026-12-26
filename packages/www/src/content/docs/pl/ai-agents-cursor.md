---
title: Konfiguracja Cursora
description: Skonfiguruj IDE Cursor do pracy z infrastrukturą Rediacc za pomocą .cursorrules i integracji z terminalem.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: pl
sourceHash: "edd35d6dee0db98a"
---

W skrócie: `.cursorrules` wczytuje kontekst Rediacc do AI w Cursorze, a terminal pozwala jej uruchamiać polecenia `rdc` na twoich rzeczywistych maszynach.

## Szybka konfiguracja

1. Zainstaluj CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Skopiuj [szablon AGENTS.md](/pl/docs/agents-md-template) do katalogu głównego projektu jako `.cursorrules`
3. Otwórz projekt w Cursorze

Cursor odczytuje `.cursorrules` przy uruchomieniu. Ważne: obowiązują limity okna kontekstu, więc plik powinien dotyczyć twoich rzeczywistych maszyn i repozytoriów, a nie ogólnych formułek.

## Konfiguracja .cursorrules

Utwórz `.cursorrules` w katalogu głównym projektu z kontekstem infrastruktury Rediacc. Pełną wersję znajdziesz w [szablonie AGENTS.md](/pl/docs/agents-md-template).

Najważniejsze sekcje do uwzględnienia:

- Nazwa narzędzia CLI (`rdc`) i instalacja
- Częste polecenia z opcją `--output json`
- Przegląd architektury (izolacja repozytoriów, demony Docker)

## Integracja z terminalem

Cursor może wykonywać polecenia `rdc` w zintegrowanym terminalu. Typowe przypadki:

### Sprawdzanie stanu

Poproś Cursora: *„Sprawdź stan mojego serwera produkcyjnego”*

Cursor uruchamia w terminalu:
```bash
rdc machine status prod-1 -o json
```

### Wdrażanie zmian

Poproś Cursora: *„Wdróż zaktualizowaną konfigurację nextcloud”*

Cursor uruchamia w terminalu:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Przeglądanie logów

Poproś Cursora: *„Pokaż najnowsze logi kontenera poczty”*

Cursor uruchamia w terminalu:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Ustawienia obszaru roboczego

W projektach zespołowych dodaj ustawienia Cursora dla Rediacc do `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Wskazówki

- Tryb Composer w Cursorze dobrze sprawdza się przy wieloetapowych zadaniach związanych z infrastrukturą
- Użyj `@terminal` w czacie Cursora, aby odwołać się do ostatnich wyników z terminala
- Polecenie `rdc --help-all` daje Cursorowi pełną dokumentację poleceń
- Połącz `.cursorrules` z plikiem `CLAUDE.md`, aby zapewnić jak najlepszą zgodność z różnymi narzędziami AI
