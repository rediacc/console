---
title: Zadania, bilety i odpytywanie
description: Jak polecenia płaszczyzny maszyn działają jako zadania, jak klienci łączą się ponownie i co dzieje się z dalszymi krokami
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: pl
sourceHash: "5d54f2b562339fb8"
---

# Zadania, bilety i odpytywanie

Każde polecenie płaszczyzny maszyn działa na maszynie jako zadanie. Zerwane połączenie nigdy nie zatrzymuje pracy, a każdy klient może wrócić do zadania po jego identyfikatorze. Model wykonywania opisuje strona [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor).

## Okno dołączenia

Moduł wykonawczy przesyła zdarzenia zadania przez maksymalnie 20 sekund, a w czasie ciszy wysyła sygnał życia co 10 sekund.

- Zadanie, które kończy się w tym oknie, zwraca wynik w tym samym żądaniu.
- Dłuższe zadanie zwraca `state: running` z identyfikatorem zadania, a przed nim wiersz z nazwą maszyny i nakładającymi się zadaniami.

Klient odpytuje potem o zdarzenia po ostatnim odebranym wierszu, wydłużając odstępy po pustych odpowiedziach, i może anulować zadanie. Obie operacje stosują te same zasady co polecenie, które uruchomiło zadanie.

## Zarządzanie zadaniami z CLI

Każde wywołanie zapisuje bilet w katalogu konfiguracyjnym CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` kończy się z kodem wyjścia zadania. Gdy zadanie się powiodło, ale któryś z dalszych kroków się nie powiódł lub nadal oczekuje, polecenie kończy się z kodem 1. Ctrl-C podczas śledzenia odłącza klienta, ale nie anuluje zadania.

## Dalsze kroki

Praca wykonywana po zadaniu, na przykład zapisanie wyniku w konfiguracji lub wyświetlenie listy, to **krok** zapisany na bilecie i na maszynie. Krok wykonuje się raz, tam, gdzie zakończenie zadania zostanie zauważone najpierw: przez samo polecenie, `rdc job wait`, powiadomienie wyświetlane przez następne polecenie albo odpytywanie modułu wykonawczego.

- Krok po sukcesie wykonuje się tylko wtedy, gdy zadanie się powiodło. Krok po niepowodzeniu, na przykład wycofanie zmian, wykonuje się tylko wtedy, gdy zadanie się nie powiodło lub zostało anulowane.
- Zadanie, które kończy się w oknie dołączenia, wykonuje swoje kroki nawet wtedy, gdy klient się rozłączył.
- Kroki wykonują się tylko dla konfiguracji, która uruchomiła zadanie. Każda inna konfiguracja pokazuje `N steps pending for config <name>`.
- Powiadomienie następnego polecenia wykonuje oczekujące kroki przez maksymalnie 20 sekund, tylko w interaktywnych uruchomieniach z wyjściem tekstowym. Przy `-o json`, `-q` lub MCP niczego nie wykonuje i wypisuje `steps pending: rdc job wait <id>` na stderr.
- Krok wykonywany po zakończeniu swojego polecenia nie robi nic, jeśli to, czego miał dotyczyć, od tego czasu się zmieniło. Zanim coś bezpowrotnie usunie, pyta człowieka przy terminalu; gdy żaden człowiek nie może odpowiedzieć, tego nie usuwa i podaje polecenie, które należy uruchomić.
- Dopóki kroki czekają, usługa działa dalej, ale opóźniają się: nazwy DNS, synchronizacja certyfikatów, lista URL po `repo up`, harmonogramy kopii forka, migracji lub przywrócenia oraz zapis bazowy dla następnego push. `rdc job list` pokazuje `steps pending`.

## Nakładające się zadania

Uruchomienie, które nakłada się na trwające zadanie na tym samym repozytorium lub maszynie, wyświetla ostrzeżenie z poleceniem, które się do niego dołącza. Gdy zasady nakładania odmawiają uruchomienia, polecenie kończy się kodem 15 (`BUSY`), a odmowa wymienia nakładające się zadania.

## Polecenia, które nie są zadaniami

Polecenia interaktywne (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), przesyłanie po stronie klienta (`repo sync upload`, `download` i `status`, `backup upload` i `download`), polecenia `job`, `serve`, `cluster kubeconfig` i `machine access push` nie działają jako zadania. Lokalne etapy OpenTofu w `machine provision` i `deprovision` wykonują się po stronie klienta. Każde inne polecenie płaszczyzny maszyn jest zadaniem.

## Przechowywanie

| Zadanie | Przechowywane przez |
|---|---|
| Zakończone zadanie tylko do odczytu | 1 godzinę |
| Każde inne zakończone zadanie | 7 dni |
| Zadanie z nieodebranym krokiem | 7 dni |
| Trwające zadanie | Nigdy nie jest usuwane |

Bufor mieści najwyżej 2000 zakończonych zadań i 256 MiB. Po przekroczeniu limitu usuwane są najpierw najstarsze zadania, z pominięciem tych z nieodebranymi krokami. Porządkowanie uruchamia się przy starcie zadania, najwyżej raz na godzinę.

## Powiązane

- [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor)
- [Konsola internetowa](/pl/docs/web-console)
- [Dostęp i przepustki do maszyn](/pl/docs/proxy-and-executor-access)
