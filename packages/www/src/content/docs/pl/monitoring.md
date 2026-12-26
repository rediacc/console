---
title: "Monitorowanie"
description: "Sprawdzaj stan maszyn, repozytoriów, kontenerów, usług i pamięci masowej oraz uruchamiaj diagnostykę z CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: pl
sourceHash: "3f198cf606092ff9"
---

# Monitorowanie

CLI pokazuje stan maszyny, jej repozytoriów, kontenerów i usług oraz środowiska lokalnego. Każde sprawdzenie tylko odczytuje i zwraca kod wyjścia, więc te same polecenia działają ręcznie i w CI.

## Stan maszyny

```bash
rdc machine health server-1
```

Raport obejmuje zasoby systemowe, kontenery, usługi systemd, stan dysków, montowania i wykorzystanie repozytoriów, kopie zapasowe, licencje, nieaktualne procesy agenta Rediacc, stan repozytoriów i certyfikaty proxy. Każdy wykryty problem ma kod, wagę (`info`, `warning`, `error` lub `critical`), przedmiot i szczegóły. Problemy z bezpieczną poprawką mają też `fix`.

| Kod wyjścia | Znaczenie |
|---|---|
| `0` | Brak problemów |
| `1` | Ostrzeżenie |
| `2` | Błąd |
| `3` | Stan krytyczny: uszkadzający się dysk albo kontener lub usługa w pętli restartów |

Dodaj `--output json`, aby otrzymać pełny raport z `findings` i jednym wpisem `repo_health` na repozytorium.

Certyfikaty, którym do wygaśnięcia zostało mniej niż 21 dni, zgłaszają `cert.expiry.near` (ostrzeżenie, poniżej 7 dni błąd). Proxy odnawia z 30-dniowym wyprzedzeniem, więc alarm oznacza, że odnawianie nie udaje się od kilku dni. `acme.challenge.cname-shared` wskazuje rekordy DNS, które powodują kolizje przy odnawianiu. Oba problemy rozwiązuje [naprawa](/pl/docs/monitoring-repair).

## Stan repozytorium

Rediaccfile może definiować funkcję `health()`: kod `0` to ok, `1` ostrzeżenie, a `2` błąd ([Usługi](/pl/docs/services)).

```bash
rdc repo health my-app@server-1
```

Repozytorium bez funkcji `health()` wyświetla **no check** i kończy się kodem `0`; nigdy nie jest zgłaszane jako zdrowe. Kontrola, która przekroczy limit czasu, zostanie przerwana lub nie może dotrzeć do maszyny, to błąd. `rdc machine health` uruchamia kontrolę każdego zamontowanego repozytorium i uwzględnia najgorszy poziom we własnym kodzie wyjścia.

## Kontenery, usługi i repozytoria

`rdc machine status` przyjmuje po jednej fladze na widok. Każdy widok przyjmuje `--output json`.

| Polecenie | Pokazuje |
|---|---|
| `rdc machine status server-1` | Przegląd hosta, pamięci, dysku, magazynu danych i każdego repozytorium |
| `rdc machine status server-1 --containers` | Stan kontenerów, wynik kontroli stanu, użycie procesora i pamięci oraz repozytorium, do którego należą |
| `rdc machine status server-1 --services` | Jednostki systemd, ich stan i liczbę restartów |
| `rdc machine status server-1 --repositories` | Rozmiar, stan montowania, demona Docker, kontenery i użycie dysku |

`--health-check` dodaje aktywne kontrole kontenerów. `--stability-check` oznacza nieudane jednostki i jednostki z więcej niż 3 restartami. `--search <text>` filtruje repozytoria według nazwy lub ścieżki montowania.

## Stan pamięci masowej

`rdc machine status server-1 --storage-health` pokazuje dla każdego repozytorium limit, przydział, dane unikalne i współdzielone oraz przestrzeń do odzyskania, a także podsumowanie puli. Zobacz [Stan pamięci masowej i scrub](/pl/docs/monitoring-storage).

## Naprawa

`rdc machine repair` stosuje bezpieczne poprawki do problemów wykrytych przez kontrolę stanu i sprawdza ponownie. Klasy, okna konserwacji, naprawę repozytorium i kotwicę ACME opisuje strona [Naprawa](/pl/docs/monitoring-repair).

## Diagnostyka

```bash
rdc doctor
```

`rdc doctor` sprawdza CLI, Node.js, agenta Rediacc, Dockera, aktywną konfigurację, klucz SSH i obsługę lokalnych maszyn wirtualnych. Każde sprawdzenie zgłasza OK, Warning lub Error, a kod wyjścia to odpowiednio `0`, `1` lub `2`. Uruchom go w pierwszej kolejności, gdy coś zawodzi.

## Gotowość usług podczas wdrożeń

Podczas `repo up` usługi, które Docker zgłasza jako zdrowe, są od razu uznawane za gotowe. Pozostałe usługi HTTP są sprawdzane przez TCP przez maksymalnie 15 sekund. [Kontrola stanu Dockera](https://docs.docker.com/reference/dockerfile/#healthcheck) w wolno startujących usługach daje wdrożeniom wyraźny sygnał gotowości.

## Powiązane

- [Monitorowanie: naprawa](/pl/docs/monitoring-repair)
- [Monitorowanie: stan pamięci masowej i scrub](/pl/docs/monitoring-storage)
- [Rozwiązywanie problemów](/pl/docs/troubleshooting)
- [Usługi](/pl/docs/services)
- [Integracja z SIEM](/pl/docs/siem-integration)
