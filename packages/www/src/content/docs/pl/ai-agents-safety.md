---
title: Bezpieczeństwo i zabezpieczenia agentów AI
description: >-
  Jak Rediacc nie pozwala asystentom programistycznym AI ujawniać sekretów,
  nadpisywać danych uwierzytelniających ani rozszerzać uprawnień: jedna decyzja
  dla każdego interfejsu, zgoda plus górna granica zasad i dziennik audytu z
  łańcuchem skrótów.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: pl
sourceHash: "deb45322557afc46"
---

Gdy Claude Code, Cursor, Gemini CLI, Copilot CLI lub podobny asystent steruje `rdc`, CLI to wykrywa i stosuje ostrzejsze reguły niż wobec człowieka przy klawiaturze. Zabezpieczenia działają także wtedy, gdy agent próbuje je obejść perswazją.

## Co agenci mogą, a czego nie mogą robić

- **Dozwolone:** odczyt konfiguracji z ukrytymi sekretami (`config show`, `config field get`) oraz `config field set`, gdy zmieniają się tylko pola publiczne albo gdy towarzyszy mu poprawne `--current`.
- **Odrzucane, z alternatywą dla człowieka:** każde `--reveal` (użyj `--digest`) oraz `term connect <machine>` bez repozytorium (utwórz fork repozytorium i połącz się z forkiem).
- **Odrzucane, bez możliwości obejścia:** `config edit` w dowolnej formie, `config field rotate`, przywracanie kopii zapasowej konfiguracji oraz `vault disable`. Odrzucana jest też zmiana zasad, serwera kont, połączenia z magazynem konfiguracji, adresu dostawcy AI, źródła modułu dostawcy chmury lub ścieżki do programu, który rdc instaluje na maszynach. Robi to człowiek w terminalu.
- **Odrzucane bez zgody (opt-in):** zmiana repozytorium nadrzędnego (produkcyjnego), zmiana tego, kto może logować się na maszynę (`config access`, `machine access`), oraz operacje cyklu życia klastra lub magazynu danych.

Każda odmowa jest zapisywana w [dzienniku audytu](/pl/docs/ai-agents-safety-audit). Agent nie ma żadnej drogi do edycji całego dokumentu konfiguracji, bo konfiguracja zawiera klucz dysku każdego repozytorium.

## Jak wykrywani są agenci

CLI traktuje proces jako agenta, gdy `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` lub `COPILOT_CLI` ma wartość `1` albo ustawiona jest zmienna `CURSOR_TRACE_ID`, we własnym środowisku lub, w systemie Linux, w środowisku dowolnego procesu nadrzędnego, więc agent, który wyczyści własne zmienne, nadal zostanie wykryty. Wykrywania nie da się wyłączyć, a zdalne wywołania MCP zawsze liczą się jako wywołania agenta.

## Jedna decyzja: zgoda i górna granica zasad

CLI, oba serwery MCP, `rdc --proxy` i konsola internetowa korzystają z jednej wspólnej decyzji, więc odrzucają i dopuszczają to samo. Agent działa tylko tam, gdzie spełnione są oba warunki.

1. **Górna granica zasad.** Zasady organizacji, zawężone przez zasady zespołu, decydują, z jakich poleceń, maszyn i repozytoriów wywołujący może korzystać oraz czy zmiany repozytoriów nadrzędnych i operacje na klastrach są w ogóle dozwolone. Bez zapisanych zasad właściciele i administratorzy mogą działać, a członkowie nie. Przez usługę poleceń zmiana oryginalnej aplikacji wymaga wtedy klucza dostępu człowieka do tego jednego kroku. Takiej zmiany nie wprowadza żadna podłączona AI ani żadne zadanie działające bez człowieka. Zasady organizacji dla przechowywanej konfiguracji zapisują tylko właściciele i administratorzy, administrator zespołu może też zapisać zasady tego zespołu, a lokalny plik konfiguracji może mieć własne zasady, które `rdc` pozwala zmieniać tylko człowiekowi ([Model bezpieczeństwa](/pl/docs/security-model#policy)).
2. **Zgoda człowieka (opt-in).** W tych granicach człowiek wskazuje repozytorium nadrzędne lub klaster, które agent może zmieniać.
   - **Agenci lokalni:** ustaw w terminalu `REDIACC_ALLOW_GRAND_REPO` (nazwy repozytoriów lub `*`) albo `REDIACC_ALLOW_CLUSTER_OPS` (nazwy klastrów lub `*`) poleceniem export, a potem uruchom agenta. Zmienna ustawiona przez agenta w trakcie sesji się nie liczy.
   - **Agenci zdalni:** zgody są częścią dostępu agenta ([Zdalny serwer MCP](/pl/docs/ai-agents-mcp-remote)).

Zgoda nigdy nie przesuwa górnej granicy. Forki nie wymagają zgody, a repozytorium, którego CLI nie potrafi zidentyfikować, liczy się jako nadrzędne.

W systemie Windows kontrola jest słabsza niż w systemach Linux i macOS. Jeśli CLI nie może zweryfikować zgody, odrzuca ją i informuje, że weryfikacja była niedostępna; pomaga ponowna instalacja `rdc`.

Zmiana niszcząca w repozytorium nadrzędnym, taka jak `repo delete`, nadal najpierw pyta o potwierdzenie: klient MCP wyświetla monit, a w CLI człowiek uruchamia polecenie ponownie z `--confirm-grand <repo>`.

Każda odmowa ma stały kod błędu, taki jak `POLICY_DENIED`, `GRAND_REPO_DENIED` lub `AGENT_OPT_IN_MISSING`, więc skrypt może reagować na kod ([Dokumentacja wyjścia JSON](/pl/docs/ai-agents-json-output)).

## Ograniczenia modelu behawioralnego

Zabezpieczenia są behawioralne, nie kryptograficzne. Agent działający jako ten sam użytkownik co plik konfiguracji może bezpośrednio odczytać i zmienić ten plik, łącznie z jego lokalnymi zasadami. Jeśli potrzebujesz egzekwowania kryptograficznego, użyj [zaszyfrowanego magazynu konfiguracji](/pl/docs/config-storage), gdzie serwer odrzuca zapis, którego warunek wstępny `--current` się nie zgadza.

## Czego Rediacc nie izoluje

Zabezpieczenia chronią zasoby samego Rediacc, a nie usługi zewnętrzne, których dane uwierzytelniające leżą w repozytorium. Fork kopiuje dysk oryginału, razem z plikami `.env`. Zobacz [Sekrety, ukrywanie danych i forki](/pl/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Powiązane

- [Sekrety, ukrywanie danych i forki](/pl/docs/ai-agents-safety-secrets)
- [Dziennik audytu](/pl/docs/ai-agents-safety-audit)
- [Konfiguracja serwera MCP](/pl/docs/ai-agents-mcp)
- [Model bezpieczeństwa](/pl/docs/security-model)
