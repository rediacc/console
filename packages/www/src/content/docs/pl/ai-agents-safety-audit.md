---
title: "Dziennik audytu działań agentów AI"
description: "Czytaj i weryfikuj lokalny dziennik audytu, który ujawnia manipulacje i zapisuje każdą zmianę konfiguracji, odmowę i ujawnienie dokonane przez rdc."
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: pl
sourceHash: "e4ad9668090b51c9"
---

Po każdej zmianie konfiguracji, odmowie i zgodzie na `--reveal` w `rdc` w lokalnym dzienniku audytu powstaje jeden wiersz. Każdy wiersz zawiera skrót poprzedniego, więc edycja lub usunięcie dowolnego wiersza przerywa łańcuch we wszystkich kolejnych. Dziennik nigdy nie zawiera wartości sekretów, więc można go bezpiecznie udostępnić osobie sprawdzającej bezpieczeństwo lub dołączyć do zgłoszenia błędu. Łańcuch ma swoją granicę: dziennik to plik na komputerze, na którym działa `rdc`, więc osoba, która ma kontrolę nad tym komputerem, mimo to może zastąpić cały plik.

## Co zapisuje wiersz

Każdy wiersz to JSON z czasem, sprawcą (`human` albo `agent` wraz z sygnałami, po których go rozpoznano), poleceniem, zmienionymi ścieżkami konfiguracji, wynikiem i skrótem poprzedniego wiersza. Wynikiem jest `ok`, `refused` (z powodem) albo `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Dziennik znajduje się w katalogu konfiguracji Rediacc użytkownika, może go odczytać tylko ten użytkownik, a po osiągnięciu 10 MB jest rotowany. W organizacjach korzystających z zaszyfrowanego magazynu konfiguracji serwer prowadzi drugi łańcuch dla każdej organizacji i każdego dnia.

## Jak czytać dziennik

1. Wyświetl ostatnie wpisy: `rdc config audit log --since 24h`.
2. Zawęź według ścieżki: `rdc config audit log --path '/credentials/*'`.
3. Pokaż tylko działania agentów: `rdc config audit log --actor agent`.
4. Śledź nowe wpisy na żywo: `rdc config audit tail` (Ctrl+C kończy śledzenie).

## Weryfikacja łańcucha

Uruchom `rdc config audit verify`. Polecenie informuje, że łańcuch jest nienaruszony dla N wpisów, albo wskazuje pierwszy wiersz, w którym plik edytowano lub uszkodzono.

## Czego dziennik nigdy nie zawiera

- Wartości sekretów jawnym tekstem, haseł szyfrujących, tokenów ani kluczy SSH.
- Starej i nowej wartości z nieudanego sprawdzenia `--current`. Pojawia się tylko 8-znakowy początek skrótu.

## Powiązane

- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
- [Sekrety, ukrywanie danych i forki](/pl/docs/ai-agents-safety-secrets)
- [Model bezpieczeństwa](/pl/docs/security-model)
