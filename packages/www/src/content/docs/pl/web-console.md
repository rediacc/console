---
title: Konsola internetowa
description: Uruchamiaj całe CLI rdc z przeglądarki, z formularzami, listami wyboru zasobów, zatwierdzeniami i historią uruchomień
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: pl
sourceHash: "ce58fbd1a08359b1"
---

# Konsola internetowa

Konsola internetowa to przeglądarkowy interfejs CLI `rdc` pod adresem `/account/console`. Powstaje z kontraktu CLI, więc każde polecenie ma formularz z walidacją i listami wyboru zasobów, a nowe polecenia pojawiają się automatycznie. Każde polecenie, które [może działać przez proxy](/pl/docs/proxy-and-executor#what-can-run-through-a-proxy), ma też przycisk Uruchom.

Konsola to funkcja płatna, ukryta w planie Free i ograniczona rolami, więc administrator organizacji kontroluje, kto ją widzi.

## Odblokowanie konfiguracji

Konsola czyta maszyny, repozytoria i inne zasoby z zaszyfrowanego [magazynu konfiguracji](/pl/docs/config-storage) i odszyfrowuje je w przeglądarce.

- Gdy konfiguracja jest **zablokowana**, można przeglądać katalog poleceń i wszystkie formularze.
- Gdy jest **odblokowana**, polecenia działają, a listy wyboru wypełniają się z konfiguracji. Odblokuj ją kluczem odblokowującym lub kodem odzyskiwania.

Jedno odblokowanie działa we wszystkich otwartych kartach, a po przeładowaniu strony konfiguracja pozostaje odblokowana. Sekrety są zamaskowane, a odsłaniana jest jedna wartość naraz na 2 minuty. Konfiguracja blokuje się na żądanie, po wylogowaniu lub po czasie bezczynności wybranym przez członka (od 5 minut do 4 godzin, domyślnie 30 minut), z limitem ustawionym przez organizację. Gdy zespół ma kilka konfiguracji, konsola otwiera domyślną konfigurację zespołu. Zobacz [Konfiguracje dla zespołów](/pl/docs/config-storage#configs-per-team).

## Uruchamianie polecenia

1. Znajdź polecenie w katalogu lub w palecie poleceń (Cmd-K lub Ctrl-K).
2. Wypełnij formularz. Listy wyboru pokazują maszyny, repozytoria, magazyny danych, pamięci masowe, klastry, dostawców chmury i strategie kopii zapasowych, a można też wpisać wartość ręcznie.
3. Kliknij **Uruchom**. Polecenie i klucze tych części konfiguracji, które usługa dla niego otwiera, trafiają zaszyfrowane do usługi poleceń, a wynik wraca strumieniem. Zobacz, [co otwiera hostowana usługa poleceń i na jak długo](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Skopiuj do terminala lub skryptu równoważne polecenie CLI pokazane w formularzu.

Listy wyboru zależą od siebie: wybór maszyny zawęża do niej listę repozytoriów, a konstruktor odwołań składa `name:tag@machine`. Niektóre listy uruchamiają polecenie na żywo, na przykład dla kontenerów na maszynie.

Wiele poleceń, które zmieniają konfigurację, takich jak `config set` czy `machine add`, także działa w usłudze poleceń. Usługa zwraca zmianę, a przeglądarka sprawdza ją i zapisuje. Polecenia, które nie mogą tam działać, takie jak `config edit`, trafiają do edytora konfiguracji w konsoli, gdzie zmiana jest szyfrowana i wysyłana. Które polecenia działają zdalnie, opisuje strona [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor).

## Zatwierdzenia

Niebezpieczne polecenie zmienia lub usuwa dane na maszynie albo w repozytorium i wymaga zatwierdzenia.

- **Tryb bezpieczny (domyślny).** Konsola pokazuje pełne polecenie i prosi o jedno potwierdzenie kluczem zatwierdzającym, ważne dla tego polecenia jeden raz.
- **Niebezpieczne zezwolenie.** Gdy organizacja je włączy, członek uruchamia je na czas od 15 minut do 8 godzin. Baner pokazuje czas zakończenia, a tryb kończy się wcześniej, gdy konfiguracja się zablokuje.
- **Poza zakresem.** Repozytoria nadrzędne i usuwanie całych repozytoriów wymagają zatwierdzenia także przy włączonym Niebezpiecznym zezwoleniu, a Niebezpieczne zezwolenie nie obejmuje poleceń proponowanych przez AI. Przed niektórymi krokami AI pyta członka, a inne kroki mogą się wykonać bez pytania.

Domyślnie klucz dostępu do odblokowania służy też do zatwierdzania. Zobacz [Klucze odblokowujące i zatwierdzające](/pl/docs/config-storage#unlock-keys-and-approval-keys).

## Dodawanie maszyny

Usługa poleceń łączy się tylko z maszynami z zapisaną tożsamością hosta. Przy nowej maszynie konsola pokazuje odcisk klucza, a administrator jeden raz go potwierdza. Zmieniony klucz hosta jest odrzucany, dopóki administrator nie potwierdzi nowego.

## Poruszanie się po konsoli

- **Strony zasobów** wypisują maszyny, repozytoria i zadania, z poleceniami dołączonymi jako działania.
- **Historia uruchomień** przechowuje wcześniejsze uruchomienia z danej sesji, aby przejrzeć wynik i uruchomić ponownie z tymi samymi parametrami.

## Powiązane

- [Magazyn konfiguracji](/pl/docs/config-storage)
- [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor)
- [Model bezpieczeństwa](/pl/docs/security-model)
