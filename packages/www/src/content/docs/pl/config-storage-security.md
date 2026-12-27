---
title: Bezpieczeństwo magazynu konfiguracji
description: "Czy Rediacc może odczytać zapisane hasła i klucze? Co chroni magazyn konfiguracji, czego chronić nie może i jak naprawić częste błędy."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: pl
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Bezpieczeństwo magazynu konfiguracji

Rediacc nie może odczytać haseł, kluczy ani innych wartości z zapisanej konfiguracji, ponieważ jego serwer nie ma klucza, który ją otwiera. Inaczej jest z poleceniem lub czatem działającym w hostowanej usłudze poleceń: ta usługa otwiera potrzebne jej części w swojej pamięci operacyjnej na ograniczony czas ([co otwiera i na jak długo](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Magazyn konfiguracji jest zbudowany tak, aby przejęcie danych przechowywanych na serwerze nie ujawniło konfiguracji. Serwer, który podaje zmienioną aplikację internetową, to inny przypadek. Ta strona opisuje, co jest chronione, czego nie powstrzyma żaden projekt i jak rozwiązać częste błędy.

## Co jest chronione

Przechowywane konfiguracje pozostają poufne także po przejęciu serwera: nie ma on klucza organizacji, sekretu odblokowującego ani klucza prywatnego. Każda konfiguracja jest powiązana ze swoim magazynem, zespołem i wersją, więc serwer nie może niezauważenie jej podmienić ani zmienić.

Domyślnie zespoły są rozdzielone przez **kontrolę dostępu po stronie serwera, a nie przez izolację kryptograficzną**: jeden klucz organizacji szyfruje konfiguracje wszystkich zespołów, a serwer pilnuje, konfiguracje których zespołów członek może czytać. Przy włączonej [izolacji zespołów](/pl/docs/config-storage#team-isolation) każdy zespół ma własny klucz; przejście organizacji na izolację nie jest dostępne w tej wersji.

## Czego nie powstrzyma żaden projekt

Żaden projekt nie powstrzyma narzędzi deweloperskich w odblokowanej przeglądarce danej osoby, skryptu działającego na stronie, gdy jest odblokowana, złośliwej aplikacji internetowej podanej przez niezaufany serwer i rozszerzeń przeglądarki z dostępem do strony.

## Co serwer może, a czego nie może

| Serwer może | Serwer nie może |
|---|---|
| Widzieć identyfikatory konfiguracji, zespoły, numery wersji, znaczniki czasu, rozmiary blobów, liczbę i typy pól oraz adresy IP klientów | Widzieć nazw maszyn, repozytoriów ani pamięci masowych (są zaślepione) ani żadnej wartości konfiguracji |
| Widzieć liczbę zapieczętowanych części konfiguracji (każda maszyna, każde repozytorium i każdy dostawca AI to osobna część, tak samo ustawienia i klucze), a więc widzieć, że część dodano lub usunięto | Widzieć nazwy części |
| Odmówić podania konfiguracji, opóźnić je albo usunąć wraz z historią | Podać treści jednej konfiguracji jako innej ani jej edytować tak, by urządzenie tego nie wykryło |
| Podać starą wersję urządzeniu, które nigdy nie widziało nowszej | Podać CLI wersji starszej niż ta, którą już widziało |
| Ukryć przed tobą wersję albo zachować kopię wersji usuniętej przez ciebie | Podać jednej wersji za inną |

## W przeglądarce

- Klucz organizacji pozostaje wewnątrz jednego procesu roboczego przeglądarki w tle i nie można go wyeksportować. Jedno odblokowanie działa we wszystkich otwartych kartach.
- Sekrety są zamaskowane, a odsłaniana jest jedna wartość naraz na 2 minuty.
- Konfiguracja blokuje się na żądanie, po wylogowaniu lub po czasie bezczynności wybranym przez członka (od 5 minut do 4 godzin, domyślnie 30 minut), z limitem ustawionym przez organizację. Blokada kończy też sesje poleceń i Niebezpieczne zezwolenie.

## Inne zabezpieczenia

- **Usuwanie wymaga wiedzy.** Usunięcie zatwierdzonej wartości wymaga udowodnienia, że była znana, więc agent z częściowym dostępem nie może po cichu gubić pól.
- **Rotacja tokenów.** Tokeny konfiguracji zmieniają się przy każdym żądaniu, są przypisane do adresu IP pierwszego użycia i wygasają po 7 dniach bez użycia.
- **Zapieczętowane w spoczynku.** Lokalna pamięć podręczna i pliki tokenów trzymają sekrety tylko jako szyfrogram pod kluczem w pęku kluczy systemu operacyjnego, więc skopiowany plik konfiguracji lub kopia zapasowa ich nie ujawnia, dopóki pieczętowanie jest włączone (wyłączają je `rdc config seal off` i `REDIACC_SECRET_STORE=file`; zobacz [Rejestracja i synchronizacja](/pl/docs/config-storage-sync)).
- **Cofanie dostępu.** Usunięcie członka natychmiast kasuje jego klucze i tokeny. To, co już pobrał, zostaje na jego urządzeniu, a następna zmiana klucza sprawia, że jego stary klucz nie otworzy późniejszych wersji.

## Rozwiązywanie problemów

| Błąd | Przyczyna | Rozwiązanie |
|---|---|---|
| PRF not supported | Klucz dostępu nie potrafi wytworzyć sekretu PRF | Użyj go jako klucza zatwierdzającego, a odblokowuj dostawcą PRF lub telefonem przez kod QR |
| X25519 not supported | Zbyt stara przeglądarka | Zaktualizuj do Chrome 133+, Edge 133+, Firefox 130+ lub Safari 17+ |
| Already configured | Organizacja ma już magazyn | Zarządzaj nim w `/account/config-storage` |
| Token expired | Brak aktywności przez 7 dni lub zmiana sieci | Uruchom `rdc auth login` lub `rdc vault enable` |
| Config came back at an older version | Serwer zwrócił starszą kopię niż ta, którą urządzenie już widziało | Spróbuj ponownie, a jeśli problem się powtarza, zgłoś go |
| Cannot remove last member | Magazyn zostałby trwale zablokowany | Najpierw dodaj innego członka |
| Approval refused | Polecenie zmieniło się po zatwierdzeniu albo zatwierdzenie zostało już zużyte | Uruchom polecenie ponownie i je zatwierdź |

## Powiązane

- [Magazyn konfiguracji](/pl/docs/config-storage)
- [Model bezpieczeństwa](/pl/docs/security-model)
- [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor)
