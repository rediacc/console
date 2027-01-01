---
title: "Zgodność z CCPA"
description: "Jak model self-hosted Rediacc odpowiada na wymagania California Consumer Privacy Act dotyczące ochrony danych konsumentów."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: pl
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California Consumer Privacy Act (CCPA) to ustawa stanowa, która daje konsumentom z Kalifornii prawa dotyczące ich danych osobowych, w tym prawo do informacji o zbieranych danych, prawo do ich usunięcia i prawo do sprzeciwu wobec ich sprzedaży.

Źródło: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Prawa konsumentów

CCPA dotyczy przede wszystkim praw konsumentów do ich danych osobowych. Rediacc to narzędzie self-hosted wdrożone w twojej infrastrukturze, a nie usługa strony trzeciej, która zbiera lub sprzedaje dane konsumentów. Poniższa tabela pokazuje, jak Rediacc wspiera zgodność twojej organizacji z prawami z CCPA.

| Prawo z CCPA | Wymaganie | Możliwości Rediacc |
|-----------|-------------|-------------------|
| Prawo do informacji (1798.100) | Ujawnienie kategorii i celów zbierania danych | Dzienniki audytu rejestrują wszystkie operacje na danych. Self-hosted: twoja organizacja zachowuje pełny wgląd w to, jakie dane są w każdym repozytorium. |
| Prawo do usunięcia (1798.105) | Usunięcie danych osobowych konsumenta na żądanie | `rdc repo delete` zatrzymuje aplikację i usuwa jej zaszyfrowany wolumin po co najmniej 7 dniach. Aby wymazać go bez tego oczekiwania, człowiek dodaje `--now` przy terminalu. Fork jest usuwany od razu. Sekcja [Usuwanie](/pl/docs/legal-gdpr#erasure) wymienia kopie, które pozostają, dopóki ktoś się nimi nie zajmie. |
| Prawo sprzeciwu (1798.120) | Brak sprzedaży i udostępniania danych osobowych | Dane repozytoriów pozostają na serwerach klienta. Rediacc otrzymuje je tylko jako zaszyfrowane kopie zapasowe, jeśli klient korzysta z hostowanego magazynu kopii, oraz w postaci tego, co odczytują hostowana usługa poleceń i czat AI, jeśli klient z nich korzysta. Rediacc nie sprzedaje danych osobowych. Magazyn konfiguracji jest szyfrowany po stronie klienta, więc jego serwer nie może go odczytać. |
| Bezpieczeństwo danych (1798.150) | Wdrożenie rozsądnych środków bezpieczeństwa | Szyfrowanie AES-256 danych w spoczynku osobno dla każdego repozytorium, izolacja sieci, dostęp wyłącznie przez SSH, izolowane demony Docker, dziennik audytu. Magazyn konfiguracji jest szyfrowany po stronie klienta. |

## Status usługodawcy

Rediacc nie ma dostępu do danych konsumentów w repozytoriach klienta, z wyjątkiem tego, co odczytują [hostowana usługa poleceń](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i czat AI, gdy klient z nich korzysta. Zespół IT klienta obsługuje Rediacc we własnej infrastrukturze klienta. Firma Rediacc otrzymuje natomiast dane konta, dane licencyjne i telemetrię, zgodnie z [Polityką prywatności](/pl/privacy-policy), a także zaszyfrowane konfiguracje i kopie zapasowe, jeśli klient korzysta z jej hostowanej pamięci masowej. Wynika z tego:

- Bez hostowanej usługi poleceń i czatu AI Rediacc nie przetwarza danych repozytoriów na maszynach klienta
- Do usług hostowanych, takich jak magazyn konfiguracji i magazyn kopii, hostowana usługa poleceń i czat AI, stosuje się [Umowę powierzenia przetwarzania danych](/pl/data-processing-agreement)
- Twoje obowiązki wynikające z CCPA dotyczą relacji między twoją organizacją a twoimi konsumentami

## Inwentaryzacja danych

Każde repozytorium Rediacc to odrębna, zaszyfrowana jednostka danych z unikalnym identyfikatorem GUID. Możesz dokładnie zinwentaryzować, jakie dane gdzie się znajdują:

- `rdc machine status <machine> --repositories` wyświetla wszystkie repozytoria na maszynie wraz z rozmiarem i stanem montowania
- Każde repozytorium jest izolowane na poziomie systemu plików, sieci i kontenerów
- Relacje między forkami są śledzone, więc możesz wskazać wszystkie kopie zbioru danych

CCPA wymaga mapowania danych. Zapewnia to model repozytoriów Rediacc: każdy zbiór danych ma jeden GUID, zbiory można wypisać dla każdej maszyny, a pochodzenie forków jest śledzone.
