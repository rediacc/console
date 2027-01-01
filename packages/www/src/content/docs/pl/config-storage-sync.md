---
title: Rejestracja i synchronizacja magazynu konfiguracji
description: "Połącz CLI z magazynem konfiguracji, także na serwerze bez przeglądarki (z sekretem maszyny), czytaj offline i przywracaj wersje."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: pl
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Rejestracja i synchronizacja

`rdc vault enable` łączy aktywną konfigurację CLI z zaszyfrowanym magazynem. Po połączeniu konfiguracja synchronizuje się przy każdym poleceniu, odczyt działa także offline, a starsze wersje można przywracać.

## Połącz CLI

1. Zaloguj się poleceniem `rdc auth login`.
2. Uruchom `rdc vault enable`. CLI wyświetli link i **kod parowania**, na przykład `7KQ2-M9XD-P4RT`.
3. Otwórz link w przeglądarce zalogowanej na to samo konto i wpisz kod parowania z terminala.
4. Odblokuj kluczem odblokowującym.
5. CLI zapisze klucz urządzenia w pęku kluczy systemu i zgłosi powodzenie.

Żądanie wygasa po 10 minutach, a Ctrl+C je anuluje. CLI i przeglądarka nigdy nie komunikują się bezpośrednio, więc działa to na serwerze bez przeglądarki, w WSL z przeglądarką w Windows lub z telefonem. Podmieniony link nie przejdzie porównania kodu parowania i nic nie zostanie udostępnione.

Gdy magazyn jest pusty, włączenie zapełnia go lokalną konfiguracją i pobiera ją z powrotem, aby sprawdzić pełny obieg. Gdy kopia na serwerze jest jeszcze pusta, na przykład po pierwszej konfiguracji w portalu, CLI proponuje przesłać do niej lokalną konfigurację. Gdy magazyn ma już zawartość, włączenie uzgadnia ją z lokalną i przerywa przy faktycznej rozbieżności, chyba że podano `--force`. `--config-id <id>` dołącza do istniejącej konfiguracji.

## Maszyny bez interfejsu

Serwer lub runner CI bez przeglądarki rejestruje się za pomocą sekretu maszyny.

1. Utwórz sekret na stronie **Sekrety maszyn**, gdy magazyn jest odblokowany. Sekret `RM1-` jest pokazywany tylko raz razem z identyfikatorem i obowiązuje dla zespołu wybranego w portalu.
2. Utwórz token API z zakresem `config:enroll` dla tego samego zespołu. Token innego zespołu nie może zarejestrować tego sekretu.
3. Zarejestruj:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Sekret pochodzi z `REDIACC_MACHINE_SECRET`, w przeciwnym razie ze standardowego wejścia, a w ostateczności z ukrytego monitu; nigdy nie jest argumentem wiersza poleceń. Sekret maszyny działa w imieniu członka, który go utworzył. Jego unieważnienie wstrzymuje nowe rejestracje i unieważnia jego tokeny.

## Odczyt i zapis offline

- **Odczyt działa offline** z zaszyfrowanej pamięci podręcznej, z ostrzeżeniem o nieaktualności podającym wersję i czas z pamięci podręcznej.
- **Zapis wymaga serwera** i bez niego się nie powiedzie. Udane polecenie oznacza, że zmiana jest na serwerze.
- **Równoczesne edycje** z dwóch maszyn są łączone przez pobranie, ponowne zastosowanie zmian i wysłanie, więc równoległa edycja w innym miejscu nie zostaje nadpisana.
- **Lokalna konfiguracja** bez bloku `remote` działa całkowicie offline.

## Zapieczętowana lokalna pamięć podręczna

Konfiguracja z włączonym magazynem zdalnym jest domyślnie pieczętowana na dysku. Każdy sekret w pliku pamięci podręcznej jest zapisany jako szyfrogram pod losowym kluczem przechowywanym w pęku kluczy systemu (Secret Service, Keychain, DPAPI lub pęk kluczy jądra Linux). Pola publiczne, takie jak nazwy maszyn i repozytoriów, pozostają czytelne, więc ich wyświetlenie nie wymaga klucza.

- **Pieczętowanie następuje przy następnym zapisie.** Istniejąca zdalna konfiguracja jest pieczętowana przy kolejnym zapisaniu, także przy odświeżeniu pamięci podręcznej, a jej kopia `.bak` zostaje nadpisana zapieczętowanymi bajtami. Konfiguracja lokalna nie jest pieczętowana w ten sposób.
- **Opcjonalne hasło główne.** `rdc config master-password set` dodaje hasło oprócz klucza z pęku, a `change` i `remove` nim zarządzają. Hasło jest odczytywane z monitu lub z `--password-file`, nigdy z wartości podanej w opcji.
- **Rezygnacja.** `rdc config seal off` pozostawia konfigurację niezapieczętowaną, `rdc config seal on` pieczętuje ją ponownie, a `rdc config seal status` pokazuje stan.
- **Jeśli klucz z pęku zostanie utracony**, na przykład po ponownym uruchomieniu, które opróżnia pęk kluczy jądra Linux, CLI ponownie pobiera konfigurację z magazynu, pieczętuje ją nowym kluczem i wyświetla jeden komunikat. Offline wyświetlanie list nadal działa, a odczyt sekretu prosi o `rdc vault refresh`. Zapisanego tokena API nie da się odczytać po utracie klucza, więc uruchom `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` wyłącza pieczętowanie.** Klucz leżałby jawnym tekstem obok konfiguracji, więc zapisy odbywają się dalej bez pieczętowania, z komunikatem, a `rdc config seal on` kończy się błędem.
- **Wyłączenie magazynu** poleceniem `rdc vault disable` lub opcją `--local` odpieczętowuje konfigurację i usuwa wpis z pęku kluczy.

## Co się synchronizuje

Synchronizuje się wszystko w konfiguracji poza tymi polami przypisanymi do urządzenia: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` i `account.e2ePublicKey`.

## Wersje i przywracanie

Serwer przechowuje ostatnie 50 wersji każdej konfiguracji.

```bash
rdc vault versions
rdc vault restore <version>
```

Przywrócenie publikuje starą zawartość jako nową wersję ponad bieżącą, a każde urządzenie otrzymuje ją przy następnym pobraniu. `rdc vault status` pokazuje połączenie, a `rdc vault disable` je rozłącza.

## Powiązane

- [Magazyn konfiguracji](/pl/docs/config-storage)
- [Klucze i odzyskiwanie](/pl/docs/config-storage-keys)
- [Struktura konfiguracji](/pl/docs/architecture-config)
