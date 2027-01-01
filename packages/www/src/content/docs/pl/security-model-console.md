---
title: "Model bezpieczeństwa: konsola, maszyny i przeglądarka"
description: "Jak usługa poleceń, przepustki do maszyn i przeglądarka chronią sekrety i czego nie zatrzyma żaden projekt."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: pl
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Model bezpieczeństwa: konsola, maszyny i przeglądarka

Ta strona opisuje, co chroni polecenie uruchamiane z konsoli internetowej, jak ludzie uzyskują dostęp do maszyn i czego pilnuje przeglądarka. Szerszy obraz przedstawia [Model bezpieczeństwa](/pl/docs/security-model).

## Usługa poleceń

Usługa poleceń uruchamia polecenia dla [konsoli internetowej](/pl/docs/web-console) ([Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor)).

- Zanim przeglądarka cokolwiek dla usługi zaszyfruje, weryfikuje jej podpisany klucz, przypięty w aplikacji internetowej i w CLI.
- To, co przeglądarka szyfruje, jest powiązane z sesją, organizacją i celem.
- Sesje kończą się po 30 minutach bezczynności, a najpóźniej po 8 godzinach.
- Każde polecenie i jego wynik przechodzą między przeglądarką a usługą poleceń w postaci zapieczętowanej, więc serwer kont pośredniczący między nimi przekazuje tylko szyfrogram.
- [Następny rozdział](#what-the-hosted-command-service-opens-and-for-how-long) mówi, co otwiera hostowana usługa poleceń.
- Maszyna bez zapisanej tożsamości hosta jest odrzucana, dopóki administrator nie zapisze jej raz: skanowanie, potem potwierdzenie.

## Co otwiera hostowana usługa poleceń i na jak długo

Konfiguracja jest przechowywana w postaci zaszyfrowanej, w oddzielnych częściach. Przeglądarka lub `rdc` przekazuje hostowanej usłudze poleceń klucze tych części, które dana praca otwiera, zapieczętowane dla tej usługi. Usługa otwiera te części w swojej pamięci operacyjnej. Dopóki są otwarte, można je odczytać wewnątrz usługi. Hostowana usługa poleceń nigdy nie otrzymuje klucza organizacji.

| Praca | Co otwiera usługa | Do kiedy |
|---|---|---|
| Polecenie na maszynie lub repozytorium | Ta maszyna lub to repozytorium i to, od czego zależy, wraz z poświadczeniami i sekretami repozytoriów, które się wśród tego znajdują. Zawsze także części podstawowe: wpis konta, wartości domyślne, klucz SSH konfiguracji, ustawienia infrastruktury i część stanu (identyfikatory sieci, może też zawierać dane certyfikatów) oraz lista kopii, które rdc pozostawił na maszynach | Polecenie się zakończyło, a także każde zadanie, którego postęp śledzi |
| Polecenie, które nie wskazuje maszyny ani repozytorium, na przykład `repo list` dla wszystkich maszyn | Wszystkie maszyny, wszystkie repozytoria z ich sekretami, magazyny danych, klastry, plany kopii zapasowych, tokeny dostawców chmury i części podstawowe. Nie token DNS Cloudflare i nie klucze dostawców AI | Jak wyżej |
| Polecenie dotyczące samej konfiguracji, na przykład `config show` lub `config set` | Cała konfiguracja, w tym klucze wszystkich dostawców AI. Nieliczne z tych poleceń otwierają mniej. `backup store key set` i `backup store key remove` otwierają tylko klucz tego magazynu kopii, którego nazwę podano w poleceniu | Jak wyżej |
| Czat AI | Cała konfiguracja, z którą pracuje czat: klucze SSH, poświadczenia i sekrety wszystkich repozytoriów, tokeny dostawców chmury i token DNS Cloudflare. Rejestr usuniętych repozytoriów pozostaje w przeglądarce. Pozostają w niej także klucze, które pozwalają usuwać dane we własnych magazynach kopii klienta. Z kluczy dostawców AI tylko ten używany, a przy modelu udostępnianym przez Rediacc żaden | Odpowiedź się zakończyła i zakończyły się wszystkie uruchomione przez nią zadania, także zadania w tle |
| Test, lista modeli i wprowadzanie głosowe dostawcy AI | Tylko ten dostawca: jego klucz, adres i ustawienia | Odpowiedź się zakończyła |
| Uruchomienie zaplanowane, okno pracy bez nadzoru lub klucz maszyny | Zatwierdzone maszyny i repozytoria oraz części podstawowe. Bez tokenów dostawców chmury i bez kluczy dostawców AI | Uruchomienie się zakończyło. Trwające zadanie może być kontynuowane po zakończeniu okna, jeśli tak wybierze osoba, która otworzyła okno, ale nigdy po wygaśnięciu zatwierdzenia |
| AI połączona przez zdalne MCP | Maszyny i repozytoria z dostępu agenta wraz z ich sekretami (wszystkie, jeśli dostęp agenta nie ustala ograniczenia) i części podstawowe. Bez tokenów dostawców chmury i bez kluczy dostawców AI | Dostęp agenta się zakończył, zastąpiła go nowsza wersja lub usługa została uśpiona. Części pozostają otwarte między wywołaniami |
| Samodzielnie hostowana usługa poleceń lub `rdc` bez `--proxy` | Hostowana usługa poleceń nie jest używana i niczego nie otwiera. Rediacc nie otrzymuje w czytelnej postaci żadnych kluczy ani sekretów z konfiguracji | Nie dotyczy |

- Niektóre polecenia otwierają więcej niż wskazaną maszynę, magazyn danych lub klaster, ponieważ porównują je z resztą konfiguracji:
  - Wszystkie repozytoria z ich sekretami: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Usunięte repozytoria, które są jeszcze przechowywane: `machine prune`, `repo deleted list`, `repo delete --purge-backups` oraz `repo undelete`, które przywraca jedno z nich
  - Wszystkie maszyny: `cluster create`, `cluster scale`, `cluster destroy`
  - Wszystkie magazyny danych: `datastore delete`, `config reconcile`, `cluster destroy`
  - Token DNS Cloudflare: `cluster create`, `cluster destroy`, `machine infra push`
- Usługa otrzymuje też klucze, które otwierają zasady konfiguracji i organizacji, oraz klucz, który sprawdza, który krok został zatwierdzony. Żaden z nich nie otwiera innej części konfiguracji.
- Usługa nie ma klucza, który pozwalałby zapisać konfigurację. Zwraca każdą zmianę, a przeglądarka lub `rdc` sprawdza ją i zapisuje. Zmiana przez zdalne MCP czeka w postaci zapieczętowanej, aż ktoś zatwierdzi ją w przeglądarce.
- Repozytorium utworzone przez hostowaną usługę poleceń otrzymuje tam swój klucz; usługa zwraca go zapieczętowany i nie przechowuje kopii.
- Czat AI, który czeka na zatwierdzenie, niczego nie trzyma, chyba że uruchomione przez niego zadanie nadal działa. Zadanie w tle, które czeka, trzyma konfigurację, dopóki się nie zakończy.
- Czat zespołu nie otwiera wspólnej konfiguracji organizacji, z wyjątkiem jednego dostawcy AI z tej konfiguracji, z którego korzysta czat.
- Po czasie podanym w tabeli nic już nie korzysta z otwartych części. Pamięć nie jest w tym momencie nadpisywana.
- Niektóre polecenia na czas łączenia zapisują jeden klucz SSH w pliku tymczasowym, a potem usuwają ten plik.
- Żaden kontener nie obsługuje dwóch organizacji.
- Zatwierdzenie uruchomienia zaplanowanego leży w postaci zapieczętowanej na serwerze kont, dopóki nie wygaśnie.
- Z opcją `--proxy` `rdc` działa przez wskazaną mu usługę poleceń, hostowaną lub samodzielnie hostowaną.

Ten rozdział dotyczy konfiguracji. To, które czaty, wyniki poleceń i raporty aktywności przetwarza Rediacc, określa [Polityka prywatności](/pl/privacy-policy).

## Dostęp do maszyn

Ludzie uzyskują dostęp do maszyn przez krótkotrwałe przepustki: certyfikaty SSH ważne około 8 godzin, wystawiane przez urząd certyfikacji pod kontrolą administratorów. Usunięty członek traci dostęp do maszyn, gdy przepustka wygaśnie, albo natychmiast przez awaryjne odcięcie.

## W przeglądarce

- Klucz organizacji pozostaje w jednym procesie działającym w tle (worker) i nie można go wyeksportować.
- Strony pokazują sekrety zamaskowane i odsłaniają po jednej wartości, na 2 minuty.
- Ścisła polityka Content Security Policy pozwala na skrypty tylko z własnego źródła aplikacji internetowej.

## Czego nie zatrzyma żaden projekt

- Narzędzi deweloperskich w odblokowanej przeglądarce danej osoby.
- Skryptu działającego na stronie, gdy jest odblokowana.
- Złośliwej aplikacji internetowej podanej przez niezaufany serwer.
- Rozszerzeń przeglądarki z dostępem do strony.

## Powiązane

- [Model bezpieczeństwa](/pl/docs/security-model)
- [Konsola internetowa](/pl/docs/web-console)
- [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor)
