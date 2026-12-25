---
title: "Instalacja"
description: "Zainstaluj, zaktualizuj i przywróć poprzednią wersję CLI rdc w systemach Linux, macOS i Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: pl
sourceHash: "9f70969f6bd1600f"
---

# Instalacja

`rdc` to jedyne narzędzie instalowane ręcznie. Działa na stacji roboczej. Agenta Rediacc na serwerze instaluje polecenie `rdc machine setup`. Wybierz jedną z poniższych metod instalacji, a potem sprawdź ją poleceniem `rdc --version`.

## Skrypt instalacyjny

Linux i macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Plik binarny trafia do `$HOME/.local/bin`. Jeśli tego katalogu nie ma w `PATH`, dodaj go w profilu powłoki.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Plik binarny trafia do `%LOCALAPPDATA%\rediacc\bin`, a instalator proponuje dodanie tego katalogu do `PATH`.

## Menedżery pakietów

Wszystkie repozytoria znajdują się pod adresem `releases.rediacc.com/<format>/<channel>/`. Aby korzystać z kanału edge, zamień `stable` na `edge`.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, zgodne z RHEL)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** wymaga Node.js 24.15 lub nowszego:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Te menedżery pakietów instalują tylko CLI. Systemy operacyjne serwerów wymienia strona [Wymagania](/pl/docs/requirements); na systemach Rocky i Alma 10 działa CLI, ale nie mogą one być serwerami.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tagi: `:stable` (także `:latest`), `:edge` oraz `:<version>`, aby na stałe przypiąć wersję.

## Aktualizacja i powrót do poprzedniej wersji

| Zadanie | Polecenie |
|------|---------|
| Aktualizacja | `rdc update` |
| Sprawdzenie bez instalowania | `rdc update --check-only` |
| Wersja, kanał i stan | `rdc update --status` |
| Powrót do poprzedniej wersji | `rdc update --rollback` |

## Kanały wydań

Wydanie trafia do `stable` po siedmiu dniach w `edge`; `edge` otrzymuje każde scalenie do main. Wersje poglądowe korzystają z kanału `pr-N`. Kanał dotyczy tak samo skryptów instalacyjnych, repozytoriów pakietów, tagów Dockera i `rdc update`. Zalety i wady kanałów opisuje strona [Kanały wydań](/pl/docs/release-channels).

Skrypty instalacyjne domyślnie używają `edge` albo kanału zapisanego już w istniejącej konfiguracji. Inny kanał wybierzesz, ustawiając zmienną w powłoce, która uruchamia skrypt:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

CLI zainstalowane ze strony poglądowej pull requestu jest automatycznie skonfigurowane pod tę wersję: aktualizacje i polecenia dotyczące konta korzystają z kanału i serwera `pr-N`.

## Aktualizacja plików binarnych na serwerze

Polecenia, które zmieniają maszynę, na przykład wdrożenia, kopie zapasowe i `rdc machine setup`, najpierw instalują na niej pasującego agenta Rediacc. Aktualizacja nie przerywa ruchu: trasy nadal działają z ostatnią konfiguracją, istniejące połączenia pozostają bez zmian, a kontenery aplikacji pozostają nietknięte. Polecenia tylko do odczytu nigdy nie wymieniają agenta, a przy różnicy wersji wyświetlają ostrzeżenie.

Odświeżenie tras serwera proxy po aktualizacji pominiesz za pomocą `--skip-router-restart` lub `REDIACC_SKIP_ROUTER_RESTART=1`.

## Dane o użytkowaniu

`rdc` wysyła dane o użytkowaniu, na przykład które polecenie uruchomiono, jak długo trwało i czy się nie powiodło, dopiero gdy człowiek wyrazi na to zgodę. Pyta raz, w terminalu, podczas `rdc auth login` lub `rdc config init`. Pełną listę danych zawiera dokument [Zasady telemetrii](/pl/telemetry-policy). Odpowiedź można w każdej chwili zmienić:

| Zadanie | Polecenie |
|------|---------|
| Odmowa | `rdc telemetry off` |
| Ponowne wyświetlenie pytania i odpowiedź | `rdc telemetry on` |
| Stan (włączone lub wyłączone) i powód | `rdc telemetry status` |

Odpowiedź obejmuje każdą konfigurację i każde polecenie `rdc` tego samego konta użytkownika. Jest przechowywana tylko na urządzeniu i nigdy nie jest synchronizowana. Brak odpowiedzi lub odpowiedź, której nie da się odczytać, oznacza odmowę: `rdc` nie otwiera wtedy żadnego połączenia w celu wysłania danych o użytkowaniu. Skrypt, zadanie CI i agent AI nigdy nie są pytane, a `rdc telemetry on` im odmawia. Zmienne środowiskowe `REDIACC_TELEMETRY_DISABLED=1` i `CI` wyłączają dane o użytkowaniu nawet po wyrażeniu zgody.

Agent Rediacc na serwerze wysyła dane o użytkowaniu tylko wtedy, gdy właściciel organizacji zezwolił na to w ustawieniach organizacji w portalu. Gdy agenta uruchamia `rdc`, także odpowiedź na urządzeniu musi być twierdząca. Na tej samej stronie ustawień wyłącza się dane o użytkowaniu dla wszystkich komputerów organizacji oraz statystyki hostowanej konsoli.

Przełącznik na urządzeniu nie obejmuje:

- Innych osób, innych kont użytkowników i innych urządzeń. Każde z nich ma własną odpowiedź.
- Poleceń uruchamianych w hostowanej konsoli lub przez proxy. Zasady telemetrii określają, co jest tam zapisywane.
- Zadań, które już trwają. Zadanie na maszynie zachowuje ustawienie, z którym wystartowało, a działające polecenie może jeszcze wysłać swój ostatni profil wydajności.

Zaplanowane kopie zapasowe i inne zadania czasowe na maszynie działają bez `rdc` i nie wysyłają danych o użytkowaniu.

## Kraje objęte blokadą

Prawo Unii Europejskiej nie pozwala udostępniać tego oprogramowania w Rosji, na Białorusi i w Korei Północnej. Sprawdzany jest kraj adresu sieciowego w danej chwili. Nikt nie jest pytany o obywatelstwo, a użycie VPN lub Tora nie jest sprawdzane.

| Miejsce | Pobieranie i aktualizacje | Nowe konto | Licencja Free | Płatne zamówienie |
|------|------|------|------|------|
| Rosja, Białoruś, Korea Północna | Nie | Nie | Nie | Nie |
| Iran, Syria, Kuba, okupowane części Ukrainy | Tak | Tak | Tak | Nie |

Zablokowane żądanie otrzymuje odpowiedź ze statusem HTTP 451 i krótkim tekstem. Dokumentacja i publiczny kod źródłowy pozostają dostępne wszędzie.

Jeśli klient podróżuje do Rosji, na Białoruś lub do Korei Północnej:

- Uruchomione aplikacje działają dalej. Zainstalowane licencje pozostają ważne do końca swojego okresu, a serwery w innych krajach odnawiają swoje jak zwykle.
- Logowanie do istniejącego konta działa.
- `rdc update` oraz wydanie nowej licencji lub odnowienie istniejącej są odrzucane z komunikatem, który podaje powód.

Jeśli odmowa nastąpiła przez pomyłkę, na przykład z powodu błędnie rozpoznanego adresu sieciowego, napisz na contact@rediacc.com.

## Powiązane

- [Wymagania](/pl/docs/requirements)
- [Szybki start](/pl/docs/quick-start)
- [Kanały wydań](/pl/docs/release-channels)
- [Narzędzia](/pl/docs/tools)
