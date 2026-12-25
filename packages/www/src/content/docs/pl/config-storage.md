---
title: "Magazyn konfiguracji"
description: "Zaszyfrowana synchronizacja konfiguracji CLI między urządzeniami i członkami zespołu, z kluczami odblokowującymi, zatwierdzeniami i osobnymi konfiguracjami dla zespołów"
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: pl
sourceHash: "1ee5ff3f323743c4"
---

# Magazyn konfiguracji

Magazyn konfiguracji synchronizuje konfiguracje CLI organizacji między urządzeniami i członkami zespołu. Konfiguracje są szyfrowane na urządzeniu przed wysłaniem, więc serwer przechowuje tylko szyfrogram i nigdy nie ma klucza, który mógłby go otworzyć. Strona [Bezpieczeństwo magazynu konfiguracji](/pl/docs/config-storage-security) mówi, przed czym to chroni, a przed czym nie.

## Jak to działa

- **Klucz organizacji.** Domyślnie jeden klucz szyfruje konfiguracje wszystkich zespołów. Każdy członek ma jego zapieczętowaną kopię.
- **Sposoby odblokowania.** Klucz odblokowujący, czyli klucz dostępu otwierający sejf, albo kod odzyskiwania. Każdy z nich otwiera konfigurację.
- **Klucze zatwierdzające.** Dowolny klucz dostępu. Podpisuje niebezpieczne polecenia i nigdy nie otwiera konfiguracji.

Odblokowanie dotyczy jednego urządzenia. Po jednym odblokowaniu codzienna praca z CLI nie wymaga potwierdzania kluczem dostępu.

## Konfiguracja

Wymagania: uwierzytelnianie dwuskładnikowe na koncie, dostawca kluczy dostępu z obsługą PRF (lub telefon przez kod QR) oraz Chrome 133+, Edge 133+, Firefox 130+ lub Safari 17+.

1. Otwórz **Sejf** w ustawieniach portalu i kliknij **Skonfiguruj sejf**.
2. Zarejestruj klucz odblokowujący i kliknij **Utwórz magazyn konfiguracji**.
3. Zapisz **zestaw odzyskiwania**. Bez tego konfiguracja się nie zakończy.
4. Dodaj drugi klucz odblokowujący, aby utrata jednego urządzenia nie odcięła ci dostępu.
5. Połącz CLI:

```bash
rdc vault enable
```

Polecenie wypisuje link i kod parowania. Otwórz link w przeglądarce zalogowanej na to samo konto, potwierdź kod i odblokuj konfigurację. Szczegóły opisuje strona [Rejestracja i synchronizacja](/pl/docs/config-storage-sync).

## Klucze odblokowujące i zatwierdzające

Domyślnie jeden klucz dostępu pełni obie funkcje, jeśli potrafi odblokowywać. Członek lub cała organizacja może wymagać osobnego klucza zatwierdzającego. Zgodność kluczy dostępu i zestaw odzyskiwania opisuje strona [Klucze i odzyskiwanie](/pl/docs/config-storage-keys).

## Zatwierdzenia

Niebezpieczne polecenie zmienia lub usuwa dane na maszynie albo w repozytorium.

- **Tryb bezpieczny (domyślny).** Każde niebezpieczne polecenie wymaga jednego potwierdzenia kluczem zatwierdzającym, ważnego dla tego polecenia tylko raz.
- **Niebezpieczne zezwolenie.** Domyślnie wyłączone. Właściciel lub administrator włącza je dla organizacji, a potem członek uruchamia je na okres od 15 minut do 8 godzin. Do końca tego czasu widoczny jest baner.
- **Poza zakresem.** Repozytoria nadrzędne i usuwanie całych repozytoriów wymagają zatwierdzenia także przy włączonym Niebezpiecznym zezwoleniu, a Niebezpieczne zezwolenie nie obejmuje poleceń proponowanych przez AI. Przed niektórymi krokami AI pyta członka, a inne kroki mogą się wykonać bez pytania.

## Konfiguracje dla zespołów

Ustawienie organizacji decyduje, ile konfiguracji może mieć zespół. Właściciel lub administrator zmienia je na stronie Sejf po potwierdzeniu swojej tożsamości.

| Ustawienie | Działanie |
|---|---|
| **Jedna** (domyślnie) | Każdy zespół ma jedną konfigurację. |
| **Kilka** | Zespół może mieć więcej niż jedną. |

- Organizacje, które miały już kilka konfiguracji dla zespołu, zaczynają z ustawieniem **Kilka**. Powrót do **Jedna** jest odrzucany, dopóki którykolwiek zespół ma więcej niż jedną.
- Pierwsza konfiguracja zespołu jest jego konfiguracją **domyślną** i to ją otwiera konsola. Po usunięciu domyślnej staje się nią najstarsza z pozostałych konfiguracji zespołu.
- Przy ustawieniu **Jedna** polecenie `rdc vault enable` w zespole, który ma już konfigurację, proponuje dołączenie do niej. Bez terminala kończy się błędem z identyfikatorem konfiguracji. Aby dołączyć, uruchom je ponownie z `--config-id <id>`.

## Nazywanie konfiguracji

Konfiguracja może mieć nazwę, na przykład `prod-eu`. Nazwa jest szyfrowana w przeglądarce lub CLI przed wysłaniem, więc serwer przechowuje tylko szyfrogram i nigdy jej nie odczytuje. Nazwy są niepowtarzalne w obrębie zespołu, porównywane bez względu na wielkość liter i dodatkowe spacje i mają od 1 do 64 znaków. Konfiguracja bez nazwy pokazuje swój krótki identyfikator.

```bash
rdc vault enable --name prod-eu
```

- **Istniejąca nazwa.** CLI dołącza do konfiguracji o tej nazwie w zespole, bez pytania.
- **Nowa nazwa.** CLI tworzy konfigurację o tej nazwie.
- **Zajęta nazwa.** Polecenie kończy działanie i podaje identyfikator istniejącej konfiguracji. Wybierz inną nazwę albo dołącz, podając `--config-id <id>`.
- **Domyślnie.** Bez `--name` używana jest nazwa lokalnej konfiguracji.

W portalu opcja **Nadaj nazwę** nadaje nazwę konfiguracji, która jej nie ma. Istniejącą nazwę można zmienić. Zmiana klucza szyfruje wszystkie nazwy na nowo.

## Zmiany innych członków

Gdy inny członek wysyła zmiany, portal dowiaduje się o nowej wersji w ciągu pięciu minut, a po przejściu do jego okna od razu, i każdy czytający widzi, kto ją zapisał.

- **Powiadomienie.** Odblokowany portal sam wczytuje nowszą wersję i pokazuje powiadomienie takie jak `v43 by <name>, 2 min ago: machines/x changed`, z dwiema pierwszymi zmienionymi ścieżkami i liczbą pozostałych.
- **Zablokowany portal.** Zablokowany portal niczego nie wczytuje i pokazuje `Config changed (v43 by <name>). Unlock to load.`, raz dla każdej wersji.
- **Scalanie w edytorze.** Edytor konfiguracji nigdy nie nadpisuje niezapisanych zmian. Pokazuje baner o nowszej wersji i scala przy zapisie: edycje różnych pól są łączone, a pole zmienione po obu stronach trafia na listę, na której dla każdego wiersza można zachować swoją edycję albo przyjąć drugą wersję. Zapis jest zablokowany, dopóki wszystkie wiersze nie zostaną rozstrzygnięte, a wynik nie przejdzie kontroli schematu.
- **CLI.** `rdc vault status` pokazuje wersję w pamięci podręcznej i wersję na serwerze wraz z autorem i czasem zapisu. Bez połączenia wypisuje `serverVersion: unknown`. Wysłanie, które po trzech próbach nadal powoduje konflikt, podaje wersję serwera i autora oraz wskazuje `rdc vault refresh`.

## Izolacja zespołów

Przejście na osobne sejfy dla poszczególnych zespołów nie jest dostępne w tej wersji.

Właściciel organizacji może dać każdemu zespołowi osobny magazyn konfiguracji i klucz. Właściciel potwierdza operację kluczem dostępu, a potem zostawia stronę otwartą, podczas gdy przeglądarka przenosi wszystkie zapisane wersje konfiguracji każdego zespołu pod nowy klucz tego zespołu. Na końcu jeden raz wyświetlany jest zestaw odzyskiwania, który otwiera wszystkie nowe magazyny. Kto miał klucz organizacji przed zmianą, nadal go ma, więc to, co już przechwycił, pozostaje dla niego czytelne. Izolacja chroni to, co zostanie zapisane później.

## Jeszcze niedostępne

Wybór innej konfiguracji domyślnej w portalu nie jest jeszcze dostępny. Dopóki izolacja zespołów nie jest włączona, konfiguracje wszystkich zespołów mają jeden klucz organizacji, a podział na zespoły to kontrola dostępu po stronie serwera, a nie izolacja kryptograficzna.

## Powiązane

- [Klucze i odzyskiwanie](/pl/docs/config-storage-keys): klucze dostępu, zestaw odzyskiwania, członkowie i zmiana klucza
- [Rejestracja i synchronizacja](/pl/docs/config-storage-sync): rejestracja bez interfejsu graficznego, odczyt bez połączenia, wersje
- [Bezpieczeństwo magazynu konfiguracji](/pl/docs/config-storage-security): ochrona, ograniczenia i rozwiązywanie problemów
- [Model bezpieczeństwa](/pl/docs/security-model): kto co widzi
- [Konsola internetowa](/pl/docs/web-console): odblokowywanie w przeglądarce
