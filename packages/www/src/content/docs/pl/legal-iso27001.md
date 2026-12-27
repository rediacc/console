---
title: "Zgodność z ISO 27001"
description: "Jak Rediacc odnosi się do zabezpieczeń z załącznika A normy ISO 27001 w zakresie zarządzania aktywami, kryptografii, kopii zapasowych, rejestrowania i bezpieczeństwa sieci."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: pl
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 to międzynarodowa norma dotycząca systemów zarządzania bezpieczeństwem informacji (ISMS). Źródło: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc jest jednym z elementów zabezpieczeń technicznych w ISMS. Nie obejmuje wszystkich zabezpieczeń i nie certyfikuje organizacji. Tabela pokazuje zabezpieczenia, które wspiera.

## Mapowanie na załącznik A

Wydanie z 2022 r. dzieli załącznik A na zabezpieczenia organizacyjne, osobowe, fizyczne i technologiczne. Poniższe etykiety nazywają temat zabezpieczenia.

| Temat zabezpieczenia | Funkcje Rediacc |
|---------------|--------------------|
| Inwentaryzacja aktywów | Każde repozytorium ma unikalny GUID. `rdc machine status <machine> --repositories` wyświetla repozytoria na maszynie. |
| Kryptografia | Każde repozytorium jest szyfrowane w spoczynku własnym kluczem. Operacje zdalne odbywają się przez SSH. Magazyn konfiguracji jest szyfrowany po stronie klienta. |
| Kontrola dostępu | Klucze SSH, tokeny API z powiązaniem z adresem IP i zakresem zespołu, opcjonalne uwierzytelnianie dwuskładnikowe. |
| Kopie zapasowe | `rdc repo push` i `rdc repo pull` do zaszyfrowanych miejsc docelowych. `rdc repo admin validate` sprawdza integralność. Zobacz [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations). |
| Rejestrowanie i monitorowanie | Dziennik audytu rejestruje uwierzytelnianie, tokeny API, magazyn konfiguracji, licencjonowanie i operacje na maszynach. `rdc machine status` pokazuje stan maszyny. |
| Bezpieczeństwo sieci | Jeden demon Docker i jedna sieć na repozytorium, więc repozytoria nie komunikują się ze sobą. |
| Bezpieczne wytwarzanie | Forki dają środowiska testowe zgodne z produkcją. Fork nadal zawiera dane produkcyjne, chyba że zostaną oczyszczone. |

## Zarządzanie aktywami

Każde repozytorium jest odrębnym składnikiem aktywów:

- Ma GUID nadany przy utworzeniu.
- `rdc machine status <machine> --repositories` pokazuje repozytoria na każdej maszynie.
- Powiązania forków rejestrują, skąd pochodzi sklonowane środowisko.

## Zarządzanie zmianami

Praca z forkami pasuje do procesu zarządzania zmianami:

1. **Fork.** `rdc repo fork` kopiuje repozytorium produkcyjne.
2. **Test.** Wprowadź zmianę na forku i ją sprawdź.
3. **Promocja.** `rdc repo promote` przenosi fork na produkcję w miejsce dotychczasowego repozytorium.
4. **Audyt.** Dziennik audytu rejestruje każdą operację ze znacznikiem czasu i tożsamością wykonującego.

Dziennik audytu pokazuje, co zrobiono, a nie czy zmiana została zatwierdzona. Zatwierdzanie pozostaje w procesie samej organizacji.

## Monitorowanie

- Eksport dziennika audytu wspiera okresowe przeglądy bezpieczeństwa.
- `rdc machine status <machine> --system` pokazuje stan maszyny.
- `rdc repo admin validate` weryfikuje integralność repozytorium po nieoczekiwanym wyłączeniu lub po kopii zapasowej.

## Ustawienia bezpieczeństwa organizacji

Właściciele i administratorzy ustawiają te zabezpieczenia dla całej organizacji na stronie portalu Bezpieczeństwo organizacji. Eksport zgodności na tej stronie zawiera każde ustawienie z jego bieżącą wartością, wartością na każdym poziomie bezpieczeństwa i poniższymi zabezpieczeniami z załącznika A, więc audytor może wyrywkowo porównać eksport z tą tabelą. Zobacz [Bezpieczeństwo organizacji](/pl/docs/organization-security).

| Ustawienie | Klucz w eksporcie | Zabezpieczenia z załącznika A |
|---|---|---|
| Wymagaj 2FA | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Okres karencji 2FA (dni) | `identity.twoFactorGraceDays` | A.8.5 |
| Limit bezczynności sesji (minuty) | `session.idleMinutes` | A.8.5 |
| Czas trwania sesji (godziny) | `session.absoluteHours` | A.8.5 |
| Maksymalna ważność tokenu API (dni) | `token.apiMaxDays` | A.5.17, A.8.5 |
| Tokeny API muszą wygasać | `token.apiExpiryRequired` | A.5.18 |
| Maksymalny czas dostępu agenta (dni) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Połączone AI nie mogą prosić o usunięcie oryginałów | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Maksymalne okno pracy bez nadzoru (godziny) | `console.unattendedMaxHours` | A.8.2 |
| Obowiązkowe maile o bezpieczeństwie | `notice.mandatorySecurityMails` | A.8.15 |
| Domeny zaproszeń | `membership.inviteDomains` | A.5.16 |
| Maksymalny czas do blokady bezczynnego magazynu (minuty) | `config.maxIdleLockMinutes` | A.8.5 |
| Maksymalne okno zatwierdzania (minuty) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Niebezpieczne zezwolenie | `config.dangerousAllow` | A.8.2 |
| Ponowne zaproszenie po zmianie klucza | `config.reinviteAfterKeyChange` | A.5.18 |
| Minimalna metoda dodatkowego potwierdzenia | `config.stepupMinimum` | A.5.17, A.8.5 |
| Wyłączone tryby AI | `console.aiModesDisabled` | A.8.2 |
| Horyzont przepustki SSH (dni) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Przejęcie repozytorium przez inną organizację | `repository.takeover` | A.5.15, A.5.18 |
| Najbardziej otwarty start kopii aplikacji | `exposure.copiesStart` | A.5.15 |
| Samoczynne zamykanie każdej aplikacji przy krytycznej luce | `exposure.autoClose` | A.8.16 |
| Najbardziej otwarty stan aplikacji (jeszcze nieoferowane) | `exposure.appState` | A.5.15 |
| Wymagaj klucza dostępu do odblokowania | `config.requirePasskey` | A.8.5 |
| Osobny klucz zatwierdzający | `config.requireSeparateApprovalKey` | A.8.2 |
| Izolacja zespołów | `config.teamIsolation` | A.5.15 |
| Kontakt ds. bezpieczeństwa | `notice.securityContact` | A.5.24 |

## Powiązane

- [Przegląd zgodności](/pl/docs/legal-overview)
- [Architektura](/pl/docs/architecture)
- [Repozytoria](/pl/docs/repositories)
