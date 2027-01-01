---
title: "Certyfikaty delegacji"
description: "Zasady ważności, limit jednego aktywnego certyfikatu i obsługa certyfikatów delegacji w portalu dla instalacji on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: pl
sourceHash: "a3d1a527c6db0f6e"
---

# Certyfikaty delegacji

Certyfikat delegacji upoważnia instalację on-premise do podpisywania licencji własnym kluczem, w granicach subskrypcji. Organizacje, których maszyny łączą się z serwerem kont Rediacc, nie potrzebują go. Strona portalu **/account/delegation-certs** jest widoczna dla każdego klienta, a w zależności od planu różnią się tylko limity ważności.

## Co zawiera certyfikat

Certyfikat wskazuje subskrypcję i ma wpisane na stałe limity jej planu: maszyny, rozmiar repozytorium i liczbę wydań miesięcznie. Ustala też limit łącznej liczby wydań, klucz publiczny serwera on-premise, punkt początkowy łańcucha i okres ważności. Podpisuje go Rediacc, więc nie można go edytować.

## Ważność

| Plan | Domyślna ważność | Maksimum |
|---|---|---|
| Free | 15 dni | 30 dni |
| Professional | 60 dni | 120 dni |
| Business | 90 dni | 180 dni |
| Enterprise | 120 dni | 365 dni |

Wartość domyślna obowiązuje, gdy nie zażądano konkretnej długości, a maksimum to najdłuższa, jakiej można zażądać. Pomoc techniczna może ustawić dla subskrypcji własną wartość, która zastępuje zarówno wartość domyślną, jak i maksimum, w przedziale od 1 do 365 dni. Każdy certyfikat jest też ograniczony datą końca subskrypcji powiększoną o 3 dni karencji, dzięki czemu subskrypcje miesięczne dostają certyfikaty dopasowane do cyklu rozliczeniowego.

Okno tworzenia pokazuje na podglądzie faktyczną długość i podaje, dlaczego ją skrócono: maksimum planu, nadpisanie dla subskrypcji lub koniec subskrypcji.

Instalacje z automatycznym odnawianiem odnawiają certyfikat, gdy pozostaje około jednej trzeciej ważności, ale nigdy wcześniej niż skonfigurowaną liczbę dni przed wygaśnięciem (domyślnie 14).

## Jeden aktywny certyfikat

Subskrypcja ma najwyżej jeden aktywny certyfikat. Każda instalacja egzekwuje limity według własnego lokalnego rejestru, więc kilka certyfikatów zwielokrotniłoby limit bez możliwości uzgodnienia. Środowiska takie jak produkcja, staging i odtwarzanie po awarii potrzebują osobnej subskrypcji dla każdego z nich.

Utworzenie drugiego certyfikatu otwiera okno z dwiema możliwościami:

- **Odnów (zalecane).** Przedłuża istniejący łańcuch. Już wydane licencje działają dalej.
- **Unieważnij i utwórz nowy.** Rozpoczyna nowy łańcuch. Licencje wydane na starym certyfikacie przestają przechodzić weryfikację, gdy skończy się jego ważność. Używaj tylko po przejściu na nową instalację z innym kluczem albo po przejęciu klucza przez osobę niepowołaną.

Tworzenie jest ograniczone do 10 prób w ciągu kolejnych 24 godzin na subskrypcję, wliczając próby nieudane. Portal pokazuje, kiedy można spróbować ponownie.

## Kto co może

| Działanie | Właściciel | Administrator | Członek |
|---|---|---|---|
| Lista, podgląd, pobieranie | Tak | Tak | Tak |
| Tworzenie, unieważnianie, generowanie tokenu automatycznego odnawiania, przetwarzanie odnowienia bez dostępu do sieci (air-gapped) | Tak | Tak | Nie |

## Włącz automatyczne odnawianie

`rdc server install` włącza je, gdy certyfikat wydaje zalogowane konto. Polecenie tworzy token i zapisuje wartości `UPSTREAM_URL` i `UPSTREAM_API_KEY` w ustawieniach serwera. W portalu nie ma przycisku do tworzenia tego tokenu.

Token nigdy nie wygasa i nie daje dostępu do konta: może odnawiać certyfikat, a jeśli włączony jest przekaźnik wiadomości push, także je wysyłać. Ustawienia środowiska opisuje [Instalacja on-premise](/pl/docs/on-premise).

## Powiązane

- [Łańcuch licencji i delegowanie](/pl/docs/license-chain)
- [Odnawianie i audyt bez dostępu do sieci](/pl/docs/license-chain-air-gapped)
- [Instalacja on-premise](/pl/docs/on-premise)
