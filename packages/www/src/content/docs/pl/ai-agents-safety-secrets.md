---
title: "Sekrety, ukrywanie danych i forki a agenci AI"
description: "Jak warunek --current, zastępniki zamiast sekretów i sekrety repozytorium chronią dane uwierzytelniające przed agentem AI i co fork nadal dziedziczy."
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: pl
sourceHash: "3b6944cdcea76b02"
---

Zmiany wrażliwych danych działają według zasady `passwd(1)`: aby zmienić sekret, trzeba udowodnić, że zna się obecną wartość. Ludzie i agenci przechodzą przez tę samą bramkę i nie da się jej obejść z klawiatury. Sekrety są też ukrywane przy odczycie, więc agent może śledzić wartość, nie widząc jej.

## Warunek `--current`

1. Wywołujący przekazuje obecną wartość jawnym tekstem w `--current -`, przez standardowe wejście.
2. CLI haszuje ją i porównuje skrót ze skrótem zapisanej wartości.
3. Zgodność zapisuje zmianę. Niezgodność zostaje odrzucona i zapisana w dzienniku audytu.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` odczytuje wartość ze standardowego wejścia, więc nie trafia ona do historii powłoki ani na listę procesów. Jedno wywołanie odczytuje jedną wartość, dlatego najpierw usuwa się starą, a potem `--current null` oznacza, że żadnej wartości nie ma. W przypadku sekretu przypisanego do repozytorium te dwa polecenia to `rdc repo secret unset <repo> --key <KEY> --current -` i `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Agent, który nigdy nie miał starej wartości, nie przejdzie przez bramkę. Blokuje ona ciche rotacje, blokuje zgadywanie jawnej wartości (odpowiedź ze skrótem jej nie zawiera) i wychwytuje ustawienie wartości testowej z powłoki produkcyjnej.

Aby wymienić wartość bez starej, człowiek przy interaktywnym terminalu uruchamia `rdc config field rotate --pointer <pointer> --new -` albo przekazuje `--rotate-secret` do `rdc repo secret set`. Agenci i skrypty bez terminala nadal potrzebują `--current`.

Aby wypisać pola, które wywołujący musi traktować jako wrażliwe, uruchom `rdc config field list --sensitive --output json`. Zwraca każdy szablon wskaźnika i jego rodzaj (`secret`, `credential`, `pii` lub `identifier`).

### Podpowiedzi następnych kroków

Niespełniony warunek zwraca obiekt `errors[].next` w kopercie JSON. Agent przekazuje człowiekowi dosłownie `next.options[].run`, zamiast wymyślać polecenie. Opcja rotacji jest przeznaczona dla człowieka, agent dostaje odmowę. Układ pól opisuje strona [Dokumentacja wyjścia JSON](/pl/docs/ai-agents-json-output#structured-next-action-hints).

## Ukrywanie danych

Odczyty takie jak `config show`, `config field get` i `config edit --dump --redacted` zwracają zastępniki w polach z sekretami:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

8-znakowy przyrostek to krótki skrót. Pozwala odróżnić dwie wartości i nie da się go odwrócić. `--reveal` działa tylko dla człowieka przy interaktywnym terminalu. Agent dostaje odmowę, a każda zgoda i każda odmowa trafia do dziennika audytu.

[Czat w portalu](/pl/docs/ai-console) także maskuje sekrety w wynikach narzędzi, zanim model je przeczyta. Mechanizm ukrywania zna dokładne wartości sekretów, które otworzyła rozmowa (pola konfiguracji rodzaju `secret` lub `credential` oraz zarejestrowane sekrety repozytoriów), w ich typowych zapisach, a także maskuje wartości pasujące do znanych wzorców sekretów, takich jak pary klucz-wartość, opcje wiersza poleceń i dane uwierzytelniające w adresach URL. Model widzi w miejscu każdej wartości zastępnik.

Druga kontrola przeszukuje cały wychodzący prompt pod kątem znanych wartości. Wartość, która przemknęła przez pierwszą maskę, zostaje tam zastąpiona, a zdarzenie jest liczone jako `secret_redacted_late`.

Osoba czytająca czat nadal widzi prawdziwe wyniki. Każda zamaskowana wartość jest pokazana jako etykietka z napisem „Ukryte przed AI: ” i nazwą sekretu. Kliknięcie etykietki pokazuje wartość w tym miejscu. Wartość pochodzi z kopii wyników, którą strona już ma, i nie jest wysyłane żadne żądanie, aby ją pobrać.

Sam czat podaje to ograniczenie: znane sekrety są ukrywane przed AI, ale nie jest to obietnica, że ukryty będzie każdy sekret. Sekret, dla którego mechanizm nie ma wartości ani wzorca, dociera do modelu jako zwykły tekst, dlatego w miarę możliwości trzymaj dane uwierzytelniające poza plikami i wynikami poleceń ([sekrety repozytorium](/pl/docs/repositories-secrets)). Sekrety mające mniej niż sześć znaków nie zawsze są maskowane.

## Czego Rediacc nie izoluje

Fork zaczyna jako dokładna kopia oryginału. Kod, dane i pliki `.env` są w forku identyczne. Dane uwierzytelniające o długiej ważności do usługi zewnętrznej (klucz płatności, klucz dostępu do chmury) zapisane w repozytorium może więc odczytać agent pracujący w forku, a usługa zewnętrzna nie odróżni forka od produkcji.

| Obszar | Kto odpowiada |
|---|---|
| Dane repozytorium, zakres dostępu, zabezpieczenia agenta, dziennik audytu, wstrzykiwanie sekretów przy wdrożeniu | Rediacc |
| Kod aplikacji korzystający z sekretów i dane uwierzytelniające wbudowane w obraz | Programista repozytorium |

Wbudowanym zabezpieczeniem są [sekrety repozytorium](/pl/docs/repositories-secrets). Są przechowywane poza dyskiem repozytorium i nie są kopiowane do forka, więc fork startuje z pustą listą sekretów. Chroni je ta sama bramka `--current`. Plik compose w jednym repozytorium nie może odwoływać się do sekretów innego repozytorium.

Pozostałe luki zamykają dwie praktyki:

1. Trzymaj produkcyjne dane uwierzytelniające poza plikami repozytorium. Plik `.env` zapisany w obrazie albo dane wpisane na wolumin podczas `up()` są kopiowane do każdego forka. Przenieś istniejące do sekretów repozytorium.
2. Ogranicz ruch wychodzący forka tam, gdzie aplikacja na to pozwala. Nowy fork dostaje zasady `registry`: sam fork nie łączy się z niczym na zewnątrz, a tylko jego demon Docker pobiera obrazy. Sam fork nadal może rozwiązywać nazwy przez serwery nazw swojej maszyny, a `none` wyłącza także to. `rdc repo policy set <fork> --egress` zawęża je do `none` lub rozszerza do listy hostów ([Ruch wychodzący forka](/pl/docs/repositories-limits#fork-egress)).

## Powiązane

- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
- [Dziennik audytu](/pl/docs/ai-agents-safety-audit)
- [Magazyn konfiguracji](/pl/docs/config-storage)
