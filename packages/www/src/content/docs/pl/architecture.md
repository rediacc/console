---
title: Architektura
description: Co Rediacc daje każdemu repozytorium, czyli CLI i agent na serwerze, odizolowany demon Docker i szyfrowanie dla każdego repozytorium, oraz gdzie znajduje się konfiguracja
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: pl
sourceHash: "0044f3aacab2aaa9"
---

# Architektura

Rediacc składa się z dwóch części, które komunikują się przez SSH: CLI `rdc` na stacji roboczej operatora i agenta Rediacc na każdym serwerze. Ta strona opisuje, jak dzielą się pracą, jaką izolację ma każde repozytorium i gdzie znajduje się konfiguracja.

## Cały stos

Ruch płynie z internetu przez reverse proxy do repozytoriów na serwerze. Każde repozytorium to osobna, odizolowana jednostka:

- **Własny demon Docker.** Kontenery, obrazy, sieci i woluminy należą do jednego repozytorium.
- **Własny prywatny zakres adresów sieciowych.** Każda usługa dostaje własny adres, a kontenery różnych repozytoriów nie mogą się ze sobą łączyć.
- **Własny klucz szyfrowania.** Repozytorium jest szyfrowane w spoczynku, a klucz jest przechowywany w konfiguracji klienta.

Reverse proxy (Traefik) wykrywa działające kontenery we wszystkich repozytoriach i kieruje do nich ruch publiczny bez ręcznej konfiguracji proxy. Zobacz [Sieć](/pl/docs/networking).

## Dwa narzędzia

- **rdc** działa w systemach macOS, Linux i Windows. Czyta lokalną konfigurację, łączy się z serwerami przez SSH i steruje agentem Rediacc.
- **Agent Rediacc** działa na serwerze z uprawnieniami root. Zarządza zaszyfrowanymi repozytoriami, ich demonami Docker, orkiestracją usług i reverse proxy. `rdc` instaluje go i utrzymuje w aktualnej wersji.

Każde polecenie `rdc` wykonuje pracę przez SSH, więc nie trzeba logować się na serwer ręcznie. Kiedy używać której z tych dwóch części, wyjaśnia strona [CLI i agent na serwerze](/pl/docs/cli-and-server-agent). Lokalny klaster testowy opisuje strona [Eksperymentalne maszyny wirtualne](/pl/docs/experimental-vms).

## Użytkownik rediacc

`rdc machine setup` tworzy użytkownika systemowego `rediacc`, który jest właścicielem plików repozytoriów i uruchamia funkcje Rediaccfile. Nikt się na niego nie loguje. `rdc` łączy się jako skonfigurowany użytkownik SSH (na przykład `deploy`), a operacje w repozytorium działają jako `rediacc`.

1. Użytkownik SSH potrzebuje uprawnień `sudo`.
2. Właścicielem wszystkich danych repozytoriów jest `rediacc`, niezależnie od tego, który użytkownik SSH nimi zarządza.
3. `up()` i `down()` w Rediaccfile działają jako `rediacc`.

## Izolacja Docker

Gdy repozytorium się uruchamia, dostaje dedykowany demon Docker:

- Kontenery różnych repozytoriów nie widzą się nawzajem.
- Każde repozytorium ma własną pamięć podręczną obrazów, sieci i woluminy.
- Demon Docker samego hosta, jeśli istnieje, pozostaje oddzielny.

Funkcje Rediaccfile i powłoki repozytorium trafiają do właściwego demona automatycznie, bo `DOCKER_HOST` jest już ustawiony. Dane demona znajdują się wewnątrz zaszyfrowanego repozytorium, więc są odizolowane od hosta i innych repozytoriów.

Agent AI, który wchodzi do repozytorium poleceniem `rdc term connect <repo>`, ma taką samą izolację: nieuprzywilejowaną sesję `rediacc` ograniczoną do tego repozytorium i jego jednego demona. Praca zaczyna się od forka: każde zadanie dostaje własny, więc agent nigdy nie dotyka repozytorium nadrzędnego (produkcyjnego). Zobacz [Bezpieczeństwo i zabezpieczenia agentów AI](/pl/docs/ai-agents-safety).

## Struktura konfiguracji

Cały stan CLI to jeden plik JSON w `~/.config/rediacc/`, na przykład `rediacc.json`. Domyślna konfiguracja powstaje przy pierwszym użyciu, a `rdc config init <name>` tworzy konfigurację o podanej nazwie. Bezpośrednie SSH nie wymaga żadnej usługi zewnętrznej. Opcjonalna [zaszyfrowana synchronizacja konfiguracji](/pl/docs/config-storage) przechowuje ten sam plik osobno dla każdego zespołu. Jego sekcje i bezpieczną edycję opisuje strona [Struktura konfiguracji](/pl/docs/architecture-config).

## Więcej szczegółów

- [Pamięć masowa i szyfrowanie](/pl/docs/architecture-storage): zaszyfrowane repozytoria, rodzaje pamięci masowej i repozytoria Kubernetes
- [Struktura konfiguracji](/pl/docs/architecture-config): plik konfiguracji i jego edycja

## Powiązane

- [CLI i agent na serwerze](/pl/docs/cli-and-server-agent)
- [Dokumentacja serwera](/pl/docs/server-reference)
- [Model bezpieczeństwa](/pl/docs/security-model)
