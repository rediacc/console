---
title: Proxy i moduł wykonawczy
description: Jak polecenia z przeglądarki i lekkiego klienta działają przez usługę poleceń, która dowodzi swojej tożsamości, zanim cokolwiek zostanie do niej wysłane
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: pl
sourceHash: "fdd407b762b26c62"
---

# Proxy i moduł wykonawczy

Domyślnie `rdc` działa na maszynie operatora z jego konfiguracją i kluczami SSH i łączy się z serwerami bezpośrednio. Model proxy dzieli to na dwie części: lekkiego klienta i **usługę poleceń** (moduł wykonawczy), która wykonuje pracę. Przycisk Uruchom w [konsoli internetowej](/pl/docs/web-console) i opcja `--proxy` w CLI to lekkie klienty, które używają tego samego protokołu.

## Zamiar polecenia

Lekki klient wysyła identyfikator polecenia (jego ścieżkę w kontrakcie CLI, na przykład `repo up`) i jego parametry. Usługa poleceń odnajduje polecenie w tym samym kontrakcie i wykonuje je przez własne połączenie SSH. Wynik wraca strumieniem do klienta.

Usługa poleceń to CLI uruchomione jako serwer poleceniem `rdc serve`, w jednym z dwóch wariantów:

- **`--mode daemon`** działa na hoście, który kontroluje organizacja i który rejestruje się jak każde CLI (zobacz [Rejestracja i synchronizacja](/pl/docs/config-storage-sync)). SSH nigdy nie opuszcza sieci organizacji i żaden system Rediacc nie widzi sekretu. Wymaga `REDIACC_TOKEN` ustawionego na token konta z zakresami `proxy:exec` i `audit:write`, utworzony przez właściciela lub administratora, i nasłuchuje na `127.0.0.1`, chyba że `--host` wskazuje inaczej. Adres inny niż pętla zwrotna jest odrzucany, chyba że podano `--tls-cert` i `--tls-key`; wtedy demon udostępnia HTTPS, więc tokeny okaziciela nigdy nie idą przez sieć otwartym tekstem.
- **`--mode container`** działa w kontenerze, który Rediacc hostuje w każdym regionie, osobnym dla każdej organizacji. Nie przechowuje klucza konfiguracji. Podczas pracy otwiera w swojej pamięci operacyjnej części konfiguracji: [co otwiera i na jak długo](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Sesje hostowane

Hostowana usługa poleceń nigdy nie otrzymuje klucza organizacji.

1. **Udowodniona tożsamość.** Usługa podpisuje swoją ofertę sesji, a przeglądarka lub CLI sprawdza podpis kluczami wbudowanymi w klienta. Przerobiona oferta nie przechodzi kontroli i nic nie jest do niej wysyłane.
2. **Powiązana sesja.** Materiał wysłany dla jednej sesji, organizacji i celu nie otworzy się w innej.
3. **Klucze do części konfiguracji.** Dla każdego polecenia klient wysyła polecenie, jego zatwierdzenie i klucze tych części konfiguracji, które usługa dla niego otwiera. Usługa trzyma te części, dopóki polecenie się nie zakończy. Czat AI, uruchomienia zaplanowane i zdalne MCP mają [własne reguły](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Zapieczętowany wynik.** Wynik wraca zaszyfrowany, więc serwer kont i sieć brzegowa przenoszą tylko szyfrogram.
5. **Limity.** Sesja kończy się po 30 minutach bezczynności, najpóźniej po 8 godzinach, a także gdy konfiguracja zablokuje się w przeglądarce.

Sesja należy do jednego dostępu i jednego zespołu. Użytkownik w dwóch zespołach ma dwie sesje z dwiema konfiguracjami, a konfiguracja jednego zespołu nigdy nie jest udostępniana drugiemu. Dostęp trwa 30 minut od ostatniego użycia. Gdy moduł wykonawczy nie zna już sesji (`EXECUTOR_SESSION_UNKNOWN`, na przykład po restarcie), CLI otwiera nową i powtarza polecenie jeden raz.

Do niebezpiecznych poleceń dołączone jest zatwierdzenie podpisane kluczem zatwierdzającym członka dokładnie dla tego polecenia, a usługa wykonuje każde zatwierdzenie raz. Praca bez nadzoru, taka jak zadania cykliczne i dostępy agentów, otrzymuje maszyny i repozytoria dla niej zatwierdzone, wraz z kluczem SSH, ustawieniami i częścią stanu konfiguracji.

## Zmiany konfiguracji

Polecenie, które dodaje repozytorium do konfiguracji, takie jak `repo create` lub `repo fork`, zapisuje zmianę w magazynie konfiguracji, zanim dotknie maszyny. `repo delete` najpierw działa na maszynie, a konfigurację zmienia potem. Jeśli tej zmiany nie da się zapisać, wpis zostaje, a ponowne `rdc repo delete` bez `--proxy` porządkuje sprawę. Hostowana usługa nie ma klucza, który pozwalałby zapisać konfigurację. Zwraca zmianę, a przeglądarka lub `rdc` sprawdza ją i zapisuje, w zakresie tego, co zespół członka może zmieniać. Równoległa zmiana z innego urządzenia jest scalana i ponawiana. Zmiana przez zdalne MCP czeka w postaci zapieczętowanej, aż ktoś zatwierdzi ją w przeglądarce. Gdy nie da się zapisać nowego repozytorium, polecenie zatrzymuje się przed jakąkolwiek pracą na maszynie i zgłasza `CONFIG_WRITE_UNAVAILABLE` lub `CONFIG_WRITE_FAILED`, więc żaden wolumin ani fork nie istnieje bez wpisu w konfiguracji. Przekroczenie limitu czasu lub zerwany strumień nigdy nie usuwa wpisu repozytorium, którego zadanie może jeszcze działać. Polecenie zmieniające dane kończy się też błędem `AUDIT_UNAVAILABLE`, gdy nie da się dostarczyć jego zdarzenia audytu.

## Co może działać przez proxy

Każde polecenie w kontrakcie ma flagę `proxyCapable`, a usługa poleceń egzekwuje ją niezależnie od tego, co wyśle klient.

| Rodzaj polecenia | Działa przez proxy |
|---|:---:|
| Na maszynie, nieinteraktywne (wdrożenie, kopia zapasowa, stan, logi) | Tak |
| Na konfiguracji, oznaczone w kontrakcie jako przeznaczone do użycia zdalnego (takie jak `config show`, `config set`, `machine add`) | Tak |
| Na konfiguracji, nieoznaczone (takie jak `config edit`; konsola internetowa kieruje je do swojego edytora konfiguracji) | Nie |
| Interaktywne (terminale, sesje VS Code) | Nie, brak TTY |
| Transfery po stronie klienta, takie jak `rdc repo sync` | Nie, moduł wykonawczy nie ma dostępu do plików klienta |

Konsola internetowa czyta tę samą flagę, aby zdecydować, czy polecenie ma przycisk Uruchom.

## Zatwierdzanie kluczem dostępu przy `--proxy`

Gdy polecenie wymaga klucza dostępu, na przykład przy zmianie oryginalnej aplikacji, `rdc --proxy` wypisuje link do strony zatwierdzania, kod QR i kod do porównania, po czym czeka. Strona pokazuje ten sam kod; przed potwierdzeniem oba należy porównać. Zatwierdzenie dotyczy dokładnie tego polecenia, które następnie wykonuje się raz. Polecenie, które zadaje pytanie, kończy się bez żadnych zmian. Odpowiedź twierdząca rozpoczyna nowe wykonanie z osobnym zatwierdzeniem. Niektórych poleceń nie można zatwierdzić w ten sposób i są odrzucane, między innymi te, które nie wskazują serwera, jak polecenia dla klastra lub magazynu danych, oraz `rdc repo migrate`. Agent AI ani skrypt bez terminala nie dostaje takiej prośby.

## Znane maszyny i dostęp

Usługa poleceń odmawia pracy z maszyną bez zapisanej tożsamości hosta (`SSH_HOST_KEY_UNPINNED`). Zapisz ją raz poleceniem `rdc machine scan-keys <machine>` albo potwierdź odcisk klucza w konsoli internetowej. Przepustki do maszyn, ograniczenia adresów źródłowych i ich błędy opisuje strona [Dostęp i przepustki do maszyn](/pl/docs/proxy-and-executor-access).

## Zadania

Każde polecenie wykonywane na maszynie działa tam jako zadanie, więc zerwane połączenie nigdy nie zatrzymuje pracy. Krótkie zadania zwracają wynik w tym samym żądaniu, a dłuższe zwracają identyfikator zadania, który można odpytywać lub na który można czekać. Zobacz [Zadania, bilety i odpytywanie](/pl/docs/proxy-and-executor-jobs).

## Powiązane

- [Konsola internetowa](/pl/docs/web-console)
- [Magazyn konfiguracji](/pl/docs/config-storage)
- [Model bezpieczeństwa](/pl/docs/security-model)
