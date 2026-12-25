---
title: "Rozwiązywanie problemów"
description: "Rozwiązania częstych problemów z SSH, konfiguracją, repozytoriami, usługami, Dockerem i terminalem oraz kontakt z pomocą techniczną."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: pl
sourceHash: "872f870150eec9b2"
---

# Rozwiązywanie problemów

Większość problemów pojawia się w jednym z kilku miejsc: w połączeniu SSH, konfiguracji maszyny, usługach repozytorium lub jego demonie Docker. Zacznij od `rdc doctor`, które sprawdza CLI, agenta Rediacc, Dockera i aktywną konfigurację i kończy się kodem `0`, `1` (ostrzeżenia) lub `2` (błędy).

## Połączenie SSH nie działa

1. Przetestuj połączenie poleceniem `rdc term connect server-1 -c "hostname"`. Sprawdza ono w jednym kroku DNS, port SSH i uwierzytelnianie kluczem.
2. Potwierdź adres, użytkownika i port poleceniem `rdc machine list`.
3. Połącz się ręcznie przez `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`, aby odróżnić problem z CLI od problemu z siecią.
4. Odśwież klucze hosta poleceniem `rdc machine scan-keys server-1`.

## Niezgodny klucz hosta

Po ponownej instalacji serwera lub zmianie kluczy SSH pojawia się komunikat „host key verification failed”. Pobierz nowe klucze. To zaktualizuje też konfigurację:

```bash
rdc machine scan-keys server-1
```

## Konfiguracja maszyny nie działa

- Użytkownik SSH musi mieć `sudo` bez hasła.
- Serwer potrzebuje wolnego miejsca na dysku.
- Uruchom ponownie z `--debug`, aby zobaczyć szczegółowe komunikaty: `rdc machine setup server-1 --debug`.

Przyczyny zależne od dystrybucji (SELinux, AppArmor, menedżery pakietów, brakujący moduł jądra) opisuje strona [Rozwiązywanie problemów: dystrybucje](/pl/docs/troubleshooting-distributions).

## Nie udaje się utworzyć repozytorium

- Potwierdź, że konfiguracja maszyny się zakończyła, a więc że magazyn danych istnieje.
- Sprawdź wolne miejsce na dysku.
- Jeśli brakuje agenta Rediacc, uruchom konfigurację ponownie, aby go zainstalować.

## Usługi się nie uruchamiają

1. Sprawdź, czy Rediaccfile jest poprawnym skryptem Bash.
2. Sprawdź, czy wywołuje `renet compose --`, a nie `docker compose` ([Usługi](/pl/docs/services)).
3. Sprawdź, czy obrazy można pobrać, na przykład przez `renet compose -- pull` w `up()`.
4. Przeczytaj dzienniki kontenera:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Brak uprawnień

- Operacje na repozytoriach działają na serwerze przez `sudo`, więc użytkownik SSH musi mieć prawo z niego korzystać.
- Sprawdź uprawnienia katalogu magazynu danych.

## Problemy z Dockerem

Kontenery działają na demonie Docker hosta zamiast na demonie repozytorium, w `docker run` nie ma sieci albo demon nie działa po aktualizacji agenta Rediacc? Te przypadki opisuje strona [Rozwiązywanie problemów: Docker](/pl/docs/troubleshooting-docker).

## Błędy uprawnień w VS Code

Błąd taki jak `scp: ... Permission denied` przy `rdc vscode connect` bierze się z plików, które zostawiła sesja starszej wersji agenta Rediacc. Obecne wersje poprawiają właściciela plików przy łączeniu. Jeśli błąd nie znika, [uruchom ponownie demona Docker tego repozytorium](/pl/docs/troubleshooting-docker) i połącz się jeszcze raz.

## Terminal się nie otwiera

- Uruchamiaj polecenia bezpośrednio przez `rdc term connect server-1 -c "ls -la"`.
- Dodaj `--external`, aby wymusić osobne okno terminala.
- W systemie Linux zainstaluj `gnome-terminal`, `xterm` lub inny emulator terminala.

## Kontakt z pomocą techniczną

Jeśli nic z tego nie pomaga, strona **Pomoc techniczna** w portalu (`/account/support`) wysyła wiadomość do zespołu Rediacc. Odpowiedzi można się spodziewać w ciągu 48 godzin.

1. Uruchom `rdc doctor` i zachowaj wynik.
2. Wybierz temat: Pytanie ogólne, Pomoc techniczna, Partnerstwo, Odtwarzanie po awarii lub Inne.
3. Opisz problem, podając polecenie, tekst błędu i maszynę, której dotyczy.
4. Wybierz **Wyślij wiadomość**.

## Powiązane

- [Monitorowanie](/pl/docs/monitoring)
- [Rozwiązywanie problemów: Docker](/pl/docs/troubleshooting-docker)
- [Usługi](/pl/docs/services)
- [Wymagania](/pl/docs/requirements)
