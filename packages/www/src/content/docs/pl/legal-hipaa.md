---
title: "Zgodność z HIPAA"
description: "Jak architektura szyfrowania i izolacji Rediacc odpowiada wymogom zabezpieczeń HIPAA dotyczących ochrony informacji o zdrowiu."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: pl
sourceHash: "25d5c42c279aecac"
---

Ustawa Health Insurance Portability and Accountability Act (HIPAA) ustanawia w USA standardy zabezpieczania chronionych informacji zdrowotnych (PHI) przechowywanych przez podmioty objęte ustawą i ich partnerów biznesowych. Pełny tekst: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc dostarcza zabezpieczenia techniczne. Zgodność z HIPAA wymaga też zasad, analizy ryzyka, szkoleń i umów, których nie zapewni żadne oprogramowanie.

## Zabezpieczenia techniczne

| Wymóg | Podstawa | Możliwości Rediacc |
|-------------|-----------|--------------------|
| Kontrola dostępu | 45 CFR 164.312(a) | Uwierzytelnianie kluczem SSH, tokeny API o ograniczonym zakresie z powiązaniem z adresem IP, izolacja repozytoriów. |
| Kontrole audytowe | 45 CFR 164.312(b) | Dziennik audytu obejmuje uwierzytelnianie, tokeny API, magazyn konfiguracji, licencjonowanie i operacje na maszynach, z przeglądem według użytkownika i zespołu oraz eksportem JSON. |
| Integralność | 45 CFR 164.312(c) | Forki zachowują kopię pierwotnych danych przed zmianą. `rdc repo admin validate` sprawdza zaszyfrowane repozytorium, jego system plików i konfigurację. |
| Szyfrowanie | 45 CFR 164.312(a)(2)(iv) | Każde repozytorium jest szyfrowane w spoczynku własnym kluczem. Magazyn konfiguracji jest szyfrowany po stronie klienta. |
| Bezpieczeństwo transmisji | 45 CFR 164.312(e) | Operacje zdalne działają przez SSH, a kopie zapasowe przesyłają zaszyfrowane woluminy. |

## Zabezpieczenia administracyjne i fizyczne

| Wymóg | Możliwości Rediacc |
|-------------|--------------------|
| Dostęp pracowników | Tokeny API o ograniczonym zakresie i dostęp oparty na zespołach, z unieważnianiem tokenów po usunięciu z zespołu. |
| Incydenty bezpieczeństwa | Dziennik audytu zapisuje, kto co zrobił w objętych nim operacjach. Zapisy przepływów dla planów płatnych, które pokazują ilość danych i ich cel, a nie treść, są planowane i na kontach hostowanych przez Rediacc nie są jeszcze dostępne. Nie jest generowany żaden raport specyficzny dla HIPAA. |
| Planowanie awaryjne | Szyfrowane kopie zapasowe do wielu miejsc za pomocą `rdc repo push` i `rdc repo pull` oraz forki do odtwarzania. |
| Bezpieczeństwo obiektów i urządzeń | Klient kontroluje maszyny. Niezamontowane repozytorium to zaszyfrowany wolumin, którego nie da się odczytać bez danych uwierzytelniających. |

## Umowy z partnerami biznesowymi (BAA)

Oprogramowanie Rediacc działa w infrastrukturze klienta. Dane repozytoriów nie przechodzą przez systemy Rediacc, z wyjątkiem hostowanych kopii zapasowych, zaszyfrowanych kluczami, które ma klient, oraz tego, co odczytują [hostowana usługa poleceń](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i czat AI, gdy klient z nich korzysta. Sam Rediacc nie oferuje umowy BAA. Nie wolno korzystać z Rediacc AI w odniesieniu do danych o zdrowiu. Umowa BAA jest zwykle potrzebna z dostawcą infrastruktury, na przykład dostawcą chmury lub kolokacji.

Opcjonalny magazyn konfiguracji synchronizuje zaszyfrowane po stronie klienta konfiguracje przez serwer kont Rediacc, który nie może ich odszyfrować. To, czy usługa kont Rediacc wymaga umowy BAA, zależy od tego, co organizacja w niej przechowuje. Nie umieszczaj PHI we wpisach konfiguracji, nazwach repozytoriów ani tagach i skonsultuj swoją sytuację z prawnikiem.

## Kopie deweloperskie

Fork repozytorium z PHI zawiera PHI. Haki `up()` w Rediaccfile mogą po utworzeniu forka uruchomić własne skrypty organizacji usuwające PHI i tokeny. Rediacc sam nie usuwa danych identyfikujących osoby, więc sprawdź wynik, zanim programiści użyją kopii.

## Powiązane

- [Przegląd zgodności](/pl/docs/legal-overview)
- [Magazyn konfiguracji](/pl/docs/config-storage)
- [Model bezpieczeństwa](/pl/docs/security-model)
