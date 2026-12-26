---
title: Konfiguracja Claude Code
description: Przewodnik krok po kroku, jak skonfigurować Claude Code do autonomicznego zarządzania infrastrukturą Rediacc.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: pl
sourceHash: "3202010b720b586d"
---

Claude Code pracuje z Rediacc za pomocą CLI `rdc`. Plik projektu jednorazowo przekazuje mu polecenia i zasady, a CLI rozpoznaje Claude Code jako agenta i stosuje [zabezpieczenia dla agentów](/pl/docs/ai-agents-safety): wrażliwe zmiany wymagają `--current`, `rdc config edit` jest odrzucane, a repozytoria nadrzędne pozostają zamknięte, dopóki człowiek nie wyrazi na to zgody.

## Konfiguracja

1. Zainstaluj CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Skopiuj [szablon AGENTS.md](/pl/docs/agents-md-template) do katalogu głównego projektu jako `CLAUDE.md`.
3. Uruchom Claude Code w katalogu projektu. Przy starcie odczytuje `CLAUDE.md` i zachowuje go jako kontekst.

W minimalnym `CLAUDE.md` wystarczą typowe operacje i trzy zasady:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Zezwól z góry na polecenia tylko do odczytu

Claude Code pyta o zgodę przed uruchomieniem `rdc`. Aby nie pytał przy sprawdzeniach tylko do odczytu, zezwól na te wzorce w ustawieniach Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Nie dodawaj do listy `rdc repo up` ani `rdc repo delete`, aby Claude Code pytał o nie za każdym razem.

## Przykładowe zadania

Sprawdzenie maszyny: poproś o stan `prod-1`. Claude Code uruchamia `rdc machine status prod-1 -o json` i odczytuje maszynę, repozytoria, kontenery i usługi.

Wdrożenie repozytorium:

1. Poproś o wdrożenie `mail` na `prod-1`.
2. Claude Code wyświetla podgląd poleceniem `rdc repo up mail@prod-1 --dry-run -o json`.
3. Po zatwierdzeniu uruchamia `rdc repo up mail@prod-1 --yes`.

Diagnoza niesprawnego kontenera:

1. Claude Code wypisuje stany kontenerów poleceniem `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Odczytuje ostatnie logi poleceniem `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Synchronizacja plików: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` pokazuje podgląd, a to samo polecenie bez `--dry-run` przesyła pliki.

## Wskazówki

- Claude Code działa bez terminala, więc wynik jest już w formacie JSON i `-o json` jest opcjonalne.
- `rdc --help-all` pozwala Claude Code poznać wszystkie polecenia.
- `--fields` ogranicza zużycie kontekstu, gdy liczą się tylko niektóre klucze.
- Gdy warunek wstępny nie jest spełniony, Claude Code przekazuje użytkownikowi polecenie, które błąd podaje w polu `next.options[].run`.

## Powiązane

- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
- [Konfiguracja serwera MCP](/pl/docs/ai-agents-mcp)
- [Dokumentacja wyjścia JSON](/pl/docs/ai-agents-json-output)
