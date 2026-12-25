---
title: "Zgodność z PCI DSS"
description: "Jak szyfrowanie Rediacc, izolacja każdego repozytorium i dziennik audytu odpowiadają wymaganiom PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: pl
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 dotyczy każdej organizacji, która przechowuje, przetwarza lub przesyła dane posiadaczy kart. Źródło: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc to narzędzie infrastrukturalne, a nie usługa z certyfikatem PCI. Izolacja repozytoriów i szyfrowanie mogą zawęzić zbiór systemów przechowujących dane posiadaczy kart. Określenie zakresu, zebranie dowodów i ocena pozostają zadaniem organizacji i jej audytora.

## Przypisanie wymagań

| Wymaganie | Możliwość Rediacc |
|-------------|--------------------|
| Req 1, zabezpieczenia sieciowe | Każde repozytorium działa we własnym demonie Docker i we własnej sieci, a kontenery różnych repozytoriów nie komunikują się ze sobą. |
| Req 2, bezpieczne konfiguracje | Haki cyklu życia w Rediaccfile sprawiają, że konfigurację można odtworzyć. Dane uwierzytelniające do szyfrowania są losowe. |
| Req 3, ochrona przechowywanych danych kont | Każde repozytorium jest szyfrowane w spoczynku własnym kluczem. |
| Req 4, ochrona danych w tranzycie | Operacje zdalne działają przez SSH, a w kopiach zapasowych przesyłane są zaszyfrowane woluminy. |
| Req 6, bezpieczne tworzenie oprogramowania | Fork daje środowisko testowe bez połączenia z produkcją. Fork nadal zawiera dane produkcyjne, więc oczyść je albo traktuj fork jako objęty zakresem. |
| Req 7, ograniczanie dostępu | Dostęp do jednego repozytorium nie daje dostępu do innego. Uwierzytelnianie kluczem SSH. |
| Req 8, identyfikacja i uwierzytelnianie | Klucze SSH, tokeny API o ograniczonym zakresie z przypisaniem do IP, opcjonalne uwierzytelnianie dwuskładnikowe. |
| Req 9, dostęp fizyczny | Maszyny są pod kontrolą klienta. Zaszyfrowanych woluminów nie da się odczytać bez danych uwierzytelniających. |
| Req 10, rejestrowanie i monitorowanie | Dziennik audytu zapisuje operacje uwierzytelniania, tokenów API, magazynu konfiguracji, licencjonowania i maszyn, z filtrowaniem według użytkownika, zespołu, typu i daty oraz eksportem do JSON. |
| Req 12.8, dostawcy zewnętrzni | Rediacc nie przetwarza danych z repozytoriów, z wyjątkiem hostowanych kopii zapasowych, które przechowuje zaszyfrowane, oraz tego, co odczytują [hostowana usługa poleceń](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i czat AI, gdy organizacja z nich korzysta. |

## Segmentacja sieci

Izolacja jest domyślna dla każdego repozytorium, a nie jest zestawem reguł zapory, który trzeba utrzymywać. Repozytorium przetwarzające płatności ma własny demon Docker i własną sieć, oddzielone od innych aplikacji na tej samej maszynie.

To audytor decyduje, czy taka segmentacja spełnia Req 1 dla danego środowiska danych posiadaczy kart. Zabezpieczenia na poziomie hosta, zapora samej maszyny i dostęp do maszyny leżą poza granicą repozytorium.

## Zakres

Samodzielne hostowanie może zmniejszyć zakres na następujące sposoby:

- Żaden dostawca chmury nie pośredniczy w przepływie danych posiadaczy kart przez Rediacc.
- Dane uwierzytelniające do szyfrowania są przechowywane w konfiguracji klienta.
- Klient sam zarządza bezpieczeństwem fizycznym.

Usługa kont Rediacc obsługuje dane kont i licencji, a nie zawartość repozytoriów. Nie umieszczaj danych posiadaczy kart we wpisach magazynu konfiguracji, nazwach repozytoriów ani tagach.

## Powiązane

- [Przegląd zgodności](/pl/docs/legal-overview)
- [Architektura](/pl/docs/architecture)
- [Bezpieczeństwo konta](/pl/docs/account-security)
