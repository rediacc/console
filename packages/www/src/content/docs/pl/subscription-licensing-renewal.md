---
title: "Odnawianie licencji na maszynach"
description: "Jak maszyny same odnawiają licencje na potrzeby kopii zapasowych bez nadzoru i jak odczytać zablokowaną kopię zapasową."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: pl
sourceHash: "eae778938efb6be3"
---

# Odnawianie licencji na maszynach

Zaplanowane kopie zapasowe działają bez nadzoru i wymagają licencji, która nie wygasła. Licencja forka jest ważna najwyżej 7 dni, a maszyny nie przechowują danych logowania do konta. Samodzielne odnawianie wypełnia tę lukę: maszyna odnawia licencję na podstawie własnej zainstalowanej licencji, bez tokenu i bez logowania.

## Jak działa odnawianie

Każda licencja zapisuje adres serwera kont, który ją podpisał. Maszyna przedstawia zainstalowaną licencję temu serwerowi, który weryfikuje własny podpis i zwraca nową licencję z nowym okresem ważności. Maszyna instaluje ją i weryfikuje ponownie. Maszyna obsługująca dwa serwery kont odnawia licencje u każdego z nich. Odnowienie ponownie wiąże też licencję z maszyną po migracji maszyny wirtualnej.

Każda zaplanowana kopia zapasowa najpierw próbuje odnowienia. Próba odbywa się w miarę możliwości, więc odmowa, problem z siecią lub starszy agent Rediacc nigdy nie blokują samej kopii. Licencje można też odświeżyć ręcznie ze stacji roboczej:

```bash
rdc plan refresh -m <machine>
```

Po zalogowaniu polecenie ponownie pobiera z konta licencje maszyny. Bez zalogowania maszyna odnawia własne licencje, którym przypada termin, tak jak przed kopią zapasową.

Jedno repozytorium z wygasłą licencją nie blokuje pozostałych na tej samej maszynie.

## Dlaczego odnowienie zostaje odrzucone

| Przyczyna | Rozwiązanie |
|---|---|
| Subskrypcja wygasła, jest zawieszona lub minął jej okres karencji | Rozliczenia. Odnawianie zostaje wznowione, gdy subskrypcja znów jest aktywna |
| Certyfikat delegacji wygasł lub został unieważniony | Odnów certyfikat na serwerze on-premise |
| Maszyna już nie pasuje, a 40-dniowy okres minął | Wydaj licencję ponownie z bieżącej maszyny |

Odnowienie nigdy nie jest odrzucane z powodu liczby maszyn ani dlatego, że maszyna została usunięta.

Odrzucone odnowienie nie rusza zainstalowanej licencji, a maszyna działa na niej dalej aż do jej całkowitego wygaśnięcia.

## Odczytaj zablokowaną kopię zapasową

Gdy licencjonowanie odrzuca kopię zapasową, maszyna to zapisuje. Sprawdź to poleceniem:

```bash
rdc machine status <machine> --licenses
```

W kolumnie `backups` widnieje `BLOCKED` z powodem, a ten sam tekst jest wypisywany pod tabelą jako błąd. Kolumna `renewed` pokazuje wynik ostatniego odnowienia bez nadzoru, w tym kod odmowy serwera, który pozwala odróżnić problem z rozliczeniami od problemu z certyfikatem. Udane odnowienie lub kopia zapasowa, która przejdzie sprawdzenie, usuwa ten znacznik. Niczego nie trzeba potwierdzać.

## Powiązane

- [Czego wymaga każda operacja](/pl/docs/subscription-licensing-operations)
- [Maszyny i klastry](/pl/docs/subscription-licensing-slots)
- [Łańcuch licencji i delegowanie](/pl/docs/license-chain)
