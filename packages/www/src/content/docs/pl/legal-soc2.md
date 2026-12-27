---
title: "Zgodność z SOC 2"
description: "Jak dziennik audytu, proces zmian i kontrola dostępu Rediacc wspierają dowody dla kryteriów SOC 2 Trust Services Criteria."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: pl
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 to ramy atestacji AICPA. Audytor sprawdza, czy mechanizmy kontrolne organizacji działają w odniesieniu do pięciu kryteriów Trust Services Criteria: bezpieczeństwa, dostępności, integralności przetwarzania, poufności i prywatności. Źródło: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc nie ma raportu SOC 2 dla narzędzi działających na serwerach klienta i nie może sprawić, że organizacja będzie zgodna. Dostarcza mechanizmy techniczne i dowody, które audytor może sprawdzić na próbie.

## Przyporządkowanie kryteriów

| Kryterium | Możliwość Rediacc |
|----------|--------------------|
| Bezpieczeństwo (CC6) | Szyfrowanie każdego repozytorium w spoczynku, dostęp do maszyn kluczem SSH, jeden demon Docker i jedna sieć na repozytorium. Dane uwierzytelniające są przechowywane w konfiguracji klienta. |
| Dostępność (A1) | Zaszyfrowane kopie zapasowe przez `rdc repo push` i `rdc repo pull` oraz forki do wycofywania zmian. Zobacz [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations). |
| Integralność przetwarzania (PI1) | Haki `up` i `down` w Rediaccfile sprawiają, że wdrożenia są powtarzalne. `rdc repo admin validate` sprawdza integralność repozytorium. |
| Poufność (C1) | Szyfrowanie i izolacja każdego repozytorium. Magazyn konfiguracji jest szyfrowany po stronie klienta, a serwer przechowuje tylko szyfrogram. |
| Prywatność (P1-P8) | Dane repozytoriów pozostają na maszynach klienta, z wyjątkiem hostowanych kopii zapasowych, które są zaszyfrowane, oraz tego, co odczytują [hostowana usługa poleceń](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i czat AI. Dane uwierzytelniające do szyfrowania są przechowywane w konfiguracji klienta. |

## Ścieżka audytu

Dziennik audytu zapisuje:

- **Uwierzytelnianie.** Logowanie, wylogowanie, zmiany hasła, zmiany uwierzytelniania dwuskładnikowego i unieważnianie sesji.
- **Autoryzacja.** Tworzenie i unieważnianie tokenów API, zmiany ról i członkostwo w zespołach.
- **Konfiguracja.** Wysyłanie do magazynu konfiguracji i pobieranie z niego, zarządzanie członkami i nieudane próby dostępu.
- **Licencjonowanie.** Wydawanie licencji i zmiany subskrypcji.
- **Operacje na maszynach.** Tworzenie, uruchamianie, zatrzymywanie i usuwanie repozytoriów, fork, wysyłanie i pobieranie kopii zapasowych, synchronizacja plików i sesje terminala.

Administratorzy organizacji filtrują wpisy według typu i daty na stronie Aktywność w portalu i eksportują JSON do własnych narzędzi. Zobacz [Bezpieczeństwo konta](/pl/docs/account-security).

## Zarządzanie zmianami

Fork daje ścieżkę zmian ze stanu produkcyjnego, którą można przejrzeć.

1. Utwórz fork repozytorium produkcyjnego poleceniem `rdc repo fork`.
2. Zastosuj i przetestuj zmianę na forku.
3. Promuj fork poleceniem `rdc repo promote`.

Operacje na maszynach są zapisywane w dzienniku audytu ze znacznikiem czasu i tożsamością wykonującego. Kroki zatwierdzania i przeglądu to proces samej organizacji, bo dziennik pokazuje, co zrobiono, a nie to, czy zostało zatwierdzone.

## Kontrola dostępu

- **Maszyny.** Uwierzytelnianie kluczem SSH.
- **Tokeny API.** Ograniczone uprawnienia i opcjonalne przypisanie do IP. Tokeny są unieważniane, gdy członek opuszcza zespół.
- **Repozytoria.** Dostęp do jednego repozytorium nie daje dostępu do innego na tej samej maszynie.
- **Magazyn konfiguracji.** Rotacja tokenów i natychmiastowe odebranie dostępu członkowi. Zobacz [Magazyn konfiguracji](/pl/docs/config-storage).

## Ustawienia bezpieczeństwa organizacji
<!-- proof: settings-controls -->

Właściciele i administratorzy ustawiają te mechanizmy dla całej organizacji na stronie Bezpieczeństwo organizacji w portalu. Eksport zgodności na tej stronie wymienia każde ustawienie z jego bieżącą wartością, wartością na każdym poziomie bezpieczeństwa i poniższymi kryteriami, więc audytor może porównać próbkę eksportu z tą tabelą. Zobacz [Bezpieczeństwo organizacji](/pl/docs/organization-security).

| Ustawienie | Klucz w eksporcie | Kryteria SOC 2 |
|---|---|---|
| Wymagaj 2FA | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Okres karencji 2FA (dni) | `identity.twoFactorGraceDays` | CC6.1 |
| Limit bezczynności sesji (minuty) | `session.idleMinutes` | CC6.1 |
| Czas trwania sesji (godziny) | `session.absoluteHours` | CC6.1 |
| Maksymalna ważność tokenu API (dni) | `token.apiMaxDays` | CC6.1, CC6.2 |
| Tokeny API muszą wygasać | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Maksymalny czas dostępu agenta (dni) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Połączone AI nie mogą prosić o usunięcie oryginałów | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Maksymalne okno pracy bez nadzoru (godziny) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Obowiązkowe maile o bezpieczeństwie | `notice.mandatorySecurityMails` | CC7.2 |
| Domeny zaproszeń | `membership.inviteDomains` | CC6.2 |
| Maksymalny czas do blokady bezczynnego magazynu (minuty) | `config.maxIdleLockMinutes` | CC6.1 |
| Maksymalne okno zatwierdzania (minuty) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Niebezpieczne zezwolenie | `config.dangerousAllow` | CC6.3, CC8.1 |
| Ponowne zaproszenie po zmianie klucza | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minimalna metoda dodatkowego potwierdzenia | `config.stepupMinimum` | CC6.1 |
| Wyłączone tryby AI | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Horyzont przepustki SSH (dni) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Przejęcie repozytorium przez inną organizację | `repository.takeover` | CC6.2, CC6.3 |
| Najbardziej otwarty start kopii aplikacji | `exposure.copiesStart` | CC6.1, CC6.6 |
| Samoczynne zamykanie każdej aplikacji przy krytycznej luce | `exposure.autoClose` | CC6.6, CC7.3 |
| Najbardziej otwarty stan aplikacji (jeszcze nieoferowane) | `exposure.appState` | CC6.6 |
| Wymagaj klucza dostępu do odblokowania | `config.requirePasskey` | CC6.1 |
| Osobny klucz zatwierdzający | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Izolacja zespołów | `config.teamIsolation` | CC6.1, CC6.3 |
| Kontakt ds. bezpieczeństwa | `notice.securityContact` | CC7.3 |

## Powiązane

- [Przegląd zgodności](/pl/docs/legal-overview)
- [Model bezpieczeństwa](/pl/docs/security-model)
- [Repozytoria](/pl/docs/repositories)
