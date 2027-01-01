---
title: "Odejście z Rediacc"
description: "Wyjmij każdą aplikację, jej dane, klucze i konfigurację i uruchom ją w zwykłym Dockerze."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: pl
sourceHash: "631e4f2935303e6f"
---

# Odejście z Rediacc

Te kroki przenoszą aplikację na serwer z Linuksem, na którym nie działa Rediacc. W tym czasie aplikacje nadal działają na swoich maszynach. Kroki 1 i 2 wykonaj, zanim skończy się płatny plan. Dotyczą one repozytoriów Docker na domyślnej lokalnej pamięci masowej. Nie dotyczą repozytoriów Kubernetes ani Ceph. Migawki we własnym zasobniku klienta można odczytać tylko przy otwartym koncie Rediacc, więc pobierz je wcześniej.

- Nowy serwer wymaga Dockera z Compose oraz `cryptsetup`. Przenieś na niego obraz na dysku zewnętrznym albo skopiuj go poleceniem `rsync --sparse`.
- Na dysku musi zmieścić się obraz, który może osiągnąć pełny rozmiar repozytorium. Na nowym serwerze potrzebne jest też miejsce na rozpakowane pliki.
- Polecenia używają tagu `latest` i konfiguracji `rediacc`. Inny tag zastępuje `latest` we wskaźnikach i nazwach plików. Dla innej konfiguracji dodaj `--config <name>`; jej plik to `<name>.json`.

## 1. Zapisz konfigurację i klucze

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` pobiera najnowszą konfigurację i zostawia ją na tym urządzeniu. Pomiń ten krok, jeśli konfiguracja nigdy nie była w [magazynie konfiguracji](/pl/docs/config-storage).
2. Skopiuj `~/.config/rediacc/rediacc.json` w bezpieczne miejsce. Plik zawiera otwartym tekstem klucze SSH, klucz dysku każdego repozytorium i zapisane sekrety.
3. Pozostałe dwa polecenia wyświetlają klucz dysku jednego repozytorium, czyli pole `credential`, oraz jego sekrety. Zapisz jedno i drugie w menedżerze haseł. Polecenia wymagają interaktywnego terminala.
4. Przy haśle głównym sekrety w pliku pozostają zaszyfrowane, a powyższe polecenia pytają o to hasło. `rdc config master-password remove` zapisuje plik otwartym tekstem.

## 2. Skopiuj aplikację i jej dane

Aplikacja jest zatrzymana tylko na czas kopiowania jej obrazu.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Uruchom aplikację ponownie poleceniem `rdc repo up my-app`, ostatnim z powyższych. Kopia to `server-1/my-app.latest.<time>.img` na dysku i nie zawiera zmian wprowadzonych później. Przy ostatecznej przeprowadzce wykonaj jeszcze raz dwa pierwsze polecenia i zostaw aplikację zatrzymaną. Każde uruchomienie zapisuje osobny plik. Z opcją `--update` przesyłane są tylko różnice, a nowa kopia zastępuje starszą.

Jeśli potrzebujesz starszych stanów, pobierz także hostowane kopie zapasowe. `rdc backup manifests -o json` wyświetla identyfikatory, a przy każdym z nich repozytorium i maszynę:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Każda migawka trafia do osobnego pliku `my-app.latest.<snapshot>.img`, więc wszystkie mogą leżeć w jednym folderze. Token i opcje opisuje strona [Pobieranie kopii zapasowych](/pl/docs/backup-download).

## 3. Otwórz kopię bez Rediacc

Obraz to standardowy zaszyfrowany dysk linuksowy. Na dowolnym serwerze z Linuksem i `cryptsetup` otwórz najnowszy plik i podaj klucz dysku z kroku 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` zachowuje właścicieli plików, czego wymagają bazy danych. Obraz pobrany z opcją `--store` leży bezpośrednio w folderze wskazanym przez `--to`, bez folderu maszyny.

## 4. Uruchom ją w zwykłym Dockerze

Najpierw zmień plik compose:

1. Dodaj `ports:` dla każdej usługi, która musi być dostępna. Wcześniej robiło to proxy Rediacc.
2. Zastąp zmienne ustawiane przez Rediacc, takie jak `SERVICE_IP`, `DB_IP` i inne nazwy `<SERVICE>_IP`, oraz `REDIACC_*`. Do łączenia się używaj nazwy usługi, a do nasłuchiwania `0.0.0.0`.
3. Zastąp każdą zmienną `REDIACC_SECRET_<KEY>` oraz, pod `secrets:`, każdą ścieżkę do pliku dostarczanego przez Rediacc własnym plikiem `.env` lub plikiem z sekretem aplikacji.
4. Przenieś nazwane woluminy. Ich dane znajdują się w `.rediacc/docker/data/volumes/<volume>/_data`.
5. Wykonaj ręcznie to, co `up()` w Rediaccfile robi przed uruchomieniem kontenerów.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Przed uruchomieniem przeczytaj wynik `docker compose config`. Ostrzega o każdej nieustawionej zmiennej. Compose i tak wystartuje i użyje pustej wartości, także dla zapomnianego sekretu.

Nazwy usług nadal działają między kontenerami. Następnie skieruj domenę na nowy serwer, z dowolnym reverse proxy dla HTTPS.

## Co się dzieje po zakończeniu planu

| Co | Po zakończeniu |
|---|---|
| Działające aplikacje | Działają dalej i można je restartować. Zobacz [Czego wymaga każda operacja](/pl/docs/subscription-licensing-operations) |
| Odnawianie licencji | Trwa nadal, niezależnie od liczby maszyn |
| Hostowane kopie zapasowe | Nie powstają nowe. Przywracanie i pobieranie działa przez 30 dni, potem kopie są usuwane. Przypomnienia przychodzą e-mailem |
| Kopie zapasowe we własnym zasobniku klienta | Pliki zostają w zasobniku, ale odczytać je może tylko otwarte konto Rediacc. Pobierz je jak w kroku 2, z opcją `--from <store-id>` |
| Zamknięte konto | Właściciel może je przywrócić przez 30 dni. Potem konto i jego dane są usuwane, łącznie z magazynem konfiguracji |
