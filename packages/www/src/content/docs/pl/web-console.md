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
sourceHash: "e6ce3d4fb23bbd02"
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
3. Kliknij **Uruchom**. Gdy polecenie najpierw o coś pyta, pytanie pojawia się na stronie pod formularzem ([Zatwierdzenia](#approvals)). Polecenie i klucze tych części konfiguracji, które usługa dla niego otwiera, trafiają zaszyfrowane do usługi poleceń, a wynik wraca strumieniem. Zobacz, [co otwiera hostowana usługa poleceń i na jak długo](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Skopiuj do terminala lub skryptu równoważne polecenie CLI pokazane w formularzu.

Uruchomienie jest pokazane jako karta: kroki i rezultat są w zakładce **Uruchomienie**, a wypisany tekst w zakładce **Wynik**. Długie polecenie działa dalej w tle i można opuścić stronę. Gdy w tym czasie konfiguracja się zablokuje, karta prosi o odblokowanie, a potem kontynuuje.

Listy wyboru zależą od siebie: wybór maszyny zawęża do niej listę repozytoriów, a konstruktor odwołań składa `name:tag@machine`. Niektóre listy uruchamiają polecenie na żywo, na przykład dla kontenerów na maszynie.

Wiele poleceń, które zmieniają konfigurację, takich jak `config set` czy `machine add`, także działa w usłudze poleceń. Usługa zwraca zmianę, a przeglądarka sprawdza ją i zapisuje. Polecenia, które nie mogą tam działać, takie jak `config edit`, trafiają do edytora konfiguracji w konsoli, gdzie zmiana jest szyfrowana i wysyłana. Które polecenia działają zdalnie, opisuje strona [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor).

## Wpisywanie polecenia

Pole tekstowe asystenta przyjmuje także polecenia, na jego własnej stronie i w panelu obok każdej innej strony. Wiersz zaczynający się od `rdc` uruchamia się bezpośrednio i żaden model nie jest pytany. Wpisanie `/` otwiera menu z poleceniami i przepisami. Zobacz [Polecenia w polu tekstowym](/pl/docs/ai-console#commands-in-the-text-box).

## Przepisy

Przepis prowadzi przez zadanie, zadając po jednym pytaniu, na przykład pierwszy serwer, kopia aplikacji albo kopia zapasowa z testem. Przepisy znajdują się nad listą wszystkich poleceń, na stronie **Rozpocznij**, w pustym czacie i w menu pod `/`.

1. Wybierz przepis. Karta opisuje, co on robi, jakie polecenia tu uruchamia i co po nim zostaje.
2. Na każde pytanie odpowiedz **Tak** lub **Nie teraz**. Pytania dotyczą tylko tego, czego brakuje w tym systemie, a każde polecenie prosi o zatwierdzenia, których zawsze wymaga.
3. Na końcu przepis proponuje usunięcie tego, co utworzył, albo zachowanie.

Przepis działa dalej po otwarciu innej strony. **Nie teraz** kończy go i wymienia to, co do tej pory powstało.

## Zatwierdzenia

Niebezpieczne polecenie zmienia lub usuwa dane na maszynie albo w repozytorium i wymaga zatwierdzenia.

- **Tryb bezpieczny (domyślny).** Konsola pokazuje pełne polecenie i prosi o jedno potwierdzenie kluczem zatwierdzającym, ważne dla tego polecenia jeden raz. Polecenie, które coś niszczy, prosi też o ręczne wpisanie nazwy celu.
- **Niebezpieczne zezwolenie.** Gdy organizacja je włączy, członek uruchamia je na czas od 15 minut do 8 godzin. Baner pokazuje czas zakończenia, a tryb kończy się wcześniej, gdy konfiguracja się zablokuje.
- **Poza zakresem.** Repozytoria nadrzędne i usuwanie całych repozytoriów wymagają zatwierdzenia także przy włączonym Niebezpiecznym zezwoleniu, a Niebezpieczne zezwolenie nie obejmuje poleceń proponowanych przez AI. Przed niektórymi krokami AI pyta członka, a inne kroki mogą się wykonać bez pytania.

Domyślnie klucz dostępu do odblokowania służy też do zatwierdzania. Zobacz [Klucze odblokowujące i zatwierdzające](/pl/docs/config-storage#unlock-keys-and-approval-keys).

## Dodawanie maszyny

Usługa poleceń łączy się tylko z maszynami z zapisaną tożsamością hosta. Przy nowej maszynie konsola pokazuje odcisk klucza, a administrator jeden raz go potwierdza. Zmieniony klucz hosta jest odrzucany, dopóki administrator nie potwierdzi nowego.

## Poruszanie się po konsoli

- **Polecenia** w menu zawierają przepisy, po jednym kafelku dla każdego rodzaju zasobów oraz wszystkie polecenia.
- **Strony zasobów** wypisują maszyny, repozytoria i zadania, z poleceniami dołączonymi jako działania.
- **[Uruchomienia](/pl/docs/portal-runs)** przechowują polecenia z ostatnich 30 dni, aby przejrzeć wynik i uruchomić polecenie ponownie.

## Powiązane

- [Magazyn konfiguracji](/pl/docs/config-storage)
- [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor)
- [Model bezpieczeństwa](/pl/docs/security-model)
