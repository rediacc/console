---
title: "Pobieranie kopii zapasowych"
description: "Skopiuj zaszyfrowany obraz repozytorium do lokalnego katalogu lub na dysk zewnętrzny, przechowuj po jednym pliku na migawkę albo odbuduj go z magazynu kopii bez maszyny."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: pl
sourceHash: "081d4435f059ca03"
---

# Pobieranie kopii zapasowych

`rdc backup download` przechowuje kopię zaszyfrowanego obrazu repozytorium w lokalnym katalogu lub na dysku zewnętrznym. Kopia to ten sam szyfrogram, który leży na maszynie, a klucz dysku, który go otwiera, zostaje w konfiguracji. Dlatego sposobem na jego zabezpieczenie jest rejestracja w [magazynie konfiguracji](/pl/docs/config-storage). Bez klucza dysku obrazu nie da się otworzyć.

## Pobieranie z maszyny

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Zamontuj dysk. `--to` musi wskazywać istniejący katalog z prawem zapisu. Polecenie nigdy go nie tworzy.
2. Uruchom polecenie. Każde uruchomienie tworzy tymczasową migawkę repozytorium, przesyła różnice przez rsync i porównuje sumę sha256 z migawką na maszynie.
3. Obraz znajdziesz w `<machine>/<name>.<tag>.<time>.img`, a obok niego plik `.state.json`.

Każde uruchomienie zapisuje własny plik, więc wcześniejsze kopie zostają. Aby oszczędzić transfer i miejsce, dodaj `--update`: uruchomienie przekształca wtedy najnowszą wcześniejszą kopię w nową migawkę za pomocą różnic rsync, a w miejscu docelowym wystarczy miejsce na jedną kopię, nie dwie. Starsza kopia przestaje wtedy istnieć, a wynik polecenia wymienia obie migawki. `--update <file>` wybiera inną kopię. Wolne miejsce jest sprawdzane najpierw.

Przydatne opcje: `--all -m <machine>` kopiuje wszystkie repozytoria nadrzędne na maszynie (`--include-forks` dodaje forki), `--bwlimit <rate>` ogranicza przepustowość (`100Mbps`, `12.5M`), `--checkpoint` najpierw zamraża repozytorium, `--retries <n>` ustawia liczbę ponowień po błędzie sieci (domyślnie 3), `--skip-verify` pomija porównanie sha256, a `--skip-space-check` zamiast odmowy tylko ostrzega, gdy wolnego miejsca może zabraknąć.

### Przerwane uruchomienia

Plik stanu zapisuje `status`, który pozostaje `incomplete` (kopii nie można użyć), dopóki uruchomienie nie zostanie zweryfikowane. Po przerwaniu uruchom to samo polecenie ponownie. Przesyłane są tylko różnice, a polecenie kończy się kodem 0, gdy status to `complete`.

### Wymagania i dyski

Transfer wymaga lokalnie rsync 3.1.3 lub nowszego i nie ma zastępczej drogi przez SFTP. W macOS uruchom `brew install rsync`, ponieważ dołączony openrsync nie obsługuje tego transferu. W Windows zainstaluj MSYS2 z rsync albo użyj aplikacji desktopowej. FAT32 nie pomieści pliku większego niż 4 GiB i uruchomienie jest odrzucane. exFAT bez obsługi plików rzadkich zapisuje cały rozmiar pozorny.

## Pobieranie z magazynu kopii

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` odbudowuje obraz z magazynu fragmentów bez udziału żadnej maszyny. Przyjmuje dokładnie jedną nazwę repozytorium i żadnej z powyższych opcji pobierania z maszyny, ponieważ pobieranie z magazynu weryfikuje każdy fragment i wznawia się samo.

- **Token.** `REDIACC_TOKEN` wymaga zakresów `backup:read` i `backup:restore`. Logowanie CLI nigdy nie ma `backup:restore`, więc utwórz token na stronie Tokeny API w portalu, w zespole, jako właściciel lub administrator organizacji.
- **Migawka.** Pobierana jest najnowsza migawka wskazanego repozytorium. Fork ma własne migawki, więc podaj go jako `name:tag`. `--at <time|snapshot>` wybiera inną, a `--from <storeId>` czyta ze wskazanego [magazynu](/pl/docs/backup-destinations).
- **Skrypt.** Gdy kopie zapasowe repozytorium pochodzą z dwóch maszyn i `rdc` nie może rozpoznać, o którą chodzi, skrypt spotyka się z odmową. Podaj maszynę raz, w postaci `mail@<machine>`, a to samo polecenie będzie działać co noc. Dla maszyny, której nie ma w konfiguracji, komunikat odmowy wyświetla kod, którego należy użyć zamiast jej nazwy.
- **Wznawianie.** Przerwane pobieranie zachowuje częściową kopię i to samo polecenie je kontynuuje.

Obraz jest zapisywany jako `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` to czas UTC migawki i jej krótki identyfikator, więc każda migawka ma własny plik, a jedno pobieranie nigdy nie zmienia innego. Poza systemem Linux obraz pozostaje zaszyfrowany i nie da się go otworzyć lokalnie, więc wyślij go na maszynę z systemem Linux poleceniem `rdc backup upload`.

Aby oszczędzić transfer i miejsce, `--update <file>` przekształca starszy obraz w tym samym katalogu w pobieraną migawkę. Starszy obraz przestaje wtedy istnieć, a wynik polecenia wymienia obie migawki.

## Odsyłanie kopii z powrotem

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` wysyła pobrany obraz na maszynę i rejestruje go jako nowe repozytorium. Transfer wznawia się po przerwaniu, a maszyna przed umieszczeniem obrazu sprawdza sumę sha256 i potwierdza, że jest to prawidłowe zaszyfrowane repozytorium. Klucz dysku pochodzi z pliku stanu obok obrazu, a gdy plik zaginął, `--from-repo <name>` wskazuje repozytorium, z którego go wziąć. Pozostałe opcje: `--as <name>` nadaje nazwę repozytorium, `--datastore <name>` wybiera magazyn danych, `--up` je uruchamia, `--bwlimit` i `--retries` działają jak przy pobieraniu, a `--skip-verify` pomija porównanie sha256.

Przesłany obraz to własne dane klienta, które wracają. Jego pierwsza licencja nigdy nie czeka na liczbę maszyn, nawet gdy repozytorium rusza kilka dni później lub z innego komputera z tą samą konfiguracją. Jeśli konto nie zna repozytorium, z którego skopiowano obraz, licencja liczy się jak nowe zadania, a `rdc` informuje o tym przed transferem. Starsza wersja `rdc`, która zmieni konfigurację przed tą pierwszą licencją, gubi informację o pochodzeniu i licencja liczy się wtedy jak nowe zadania: najpierw zaktualizuj każde `rdc`, które korzysta z tej konfiguracji.

## Pozostałe migawki transferu

Transfer przerwany siłą może zostawić po sobie migawkę. Usuwa ją `rdc machine prune <machine>` (`--dry-run` najpierw ją wypisuje).

## Powiązane

- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Kopie między maszynami](/pl/docs/backup-restore-machine-copy)
- [Czyszczenie](/pl/docs/pruning)
