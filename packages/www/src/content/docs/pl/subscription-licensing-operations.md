---
title: "Czego wymaga każda operacja"
description: "Które operacje na repozytoriach wymagają ważnej licencji, co działa dalej po zakończeniu subskrypcji i jak usunąć błędy licencjonowania."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: pl
sourceHash: "2aae94fb62c6febe"
---

# Czego wymaga każda operacja

Licencja repozytorium wiąże jedno repozytorium z jedną maszyną i jedną subskrypcją. Operacje są sprawdzane na jednym z czterech poziomów, a poziom decyduje o tym, co zatrzymuje wygasła licencja lub nieaktywna subskrypcja.

| Poziom | Operacje | Sprawdzanie ważności |
|---|---|---|
| Tworzenie | `repo create`, `repo fork`, `repo commit` | Tak, a najpierw wydawana jest licencja |
| Pełny | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, zaplanowane kopie zapasowe | Tak |
| Działanie | `repo up`, `repo up --all`, `repo exec`, autostart po restarcie | Nie |
| Brak | `repo down`, `repo delete`, polecenia wyświetlające listy i tylko do odczytu | Licencja niepotrzebna |

Podpisy, powiązanie z maszyną i powiązanie z repozytorium są egzekwowane na każdym poziomie. Na poziomie działania złagodzone są tylko okna czasowe, więc wygasła licencja nigdy nie uniemożliwi uruchomienia ani zamknięcia repozytorium.

Maszyna ponad limit planu nie przyjmuje nowych zadań; to, co działa, działa dalej. Zobacz [Maszyny i klastry](/pl/docs/subscription-licensing-slots).

## Po zakończeniu subskrypcji

Działające repozytoria działają dalej. Do całej reszty stosują się dwie zasady:

- **Operacje wymagające serwera kont** zatrzymują się od razu, ponieważ serwer odmawia podpisu: `create`, `fork` oraz każde odświeżenie lub odnowienie.
- **Operacje, którym wystarcza ważna zainstalowana licencja**, działają do jej całkowitego wygaśnięcia: `resize`, `expand` i przesyłanie kopii zapasowych. Licencja repozytorium wygasa całkowicie 60 dni po dacie końca subskrypcji. Licencja forka jest ważna najwyżej 7 dni, więc maszyny z dużą liczbą forków polegają na [samodzielnym odnawianiu](/pl/docs/subscription-licensing-renewal).

Nieaktywna subskrypcja od razu zatrzymuje więc rozrastanie się floty, a po 60 dniach także powiększanie istniejących repozytoriów.

## Maszyny offline

Weryfikacja odbywa się na maszynie, więc uruchamianie poleceń nie wymaga połączenia z serwerem kont. Weryfikacji podpisu nie można wyłączyć. Wygasłą licencję trzeba wymienić przed `resize` lub `expand`, ze stacji roboczej albo przez samodzielne odnowienie na maszynie.

## Przenoszenie maszyny wirtualnej

Identyfikator maszyny pochodzi z identyfikatorów sprzętowych i zmienia się, gdy dostawca przenosi maszynę wirtualną. Licencja jest przyjmowana przez 40 dni od dnia jej wydania, także wtedy, gdy identyfikator maszyny już nie pasuje. Odświeżenie w tym czasie wiąże ją z nowym identyfikatorem. W planie udostępnionym bezpłatnie organizacji, która nigdy nie płaciła, ten okres wynosi 72 godziny. W tym czasie repozytoria działają dalej bez żadnych ręcznych kroków, a po odświeżeniu przeniesiona maszyna liczy się jako ta sama maszyna przy [liczbie maszyn](/pl/docs/subscription-licensing-slots). Sprawdź to poleceniem `rdc machine status <machine> --system --licenses`.

## Usuwanie błędów

| Wynik | Zachowanie |
|---|---|
| `missing` | `rdc` w razie potrzeby przeprowadza autoryzację, odświeża licencje i ponawia raz. To normalne przy pierwszym użyciu w świeżo sforkowanym magazynie danych |
| `expired` | `rdc` odświeża licencje i ponawia raz |
| `machine_mismatch` | Błąd; wydaj licencję ponownie z bieżącej maszyny |
| `repository_mismatch` | Błąd; odśwież licencje ręcznie poleceniem `rdc plan refresh` |
| `identity_mismatch` | Błąd; repozytorium nie pasuje do zainstalowanej licencji, na przykład plik skopiowano z innego magazynu danych |
| `invalid_signature`, `sequence_regression` | Błąd integralności |
| `cert_expired` | Każda operacja z poziomów Tworzenie i Pełny kończy się błędem, a `repo up` i autostart działają dalej. Odnów certyfikat delegacji |
| `cert_invalid` | Błąd; po usunięciu naruszenia limitu wydaj certyfikat ponownie |

Nieudane przypadki nie zużywają wywołań odświeżania ani wydawania licencji na koncie.

## Powiązane

- [Subskrypcja i licencjonowanie](/pl/docs/subscription-licensing)
- [Łańcuch licencji i delegowanie](/pl/docs/license-chain)
- [Repozytoria](/pl/docs/repositories)
