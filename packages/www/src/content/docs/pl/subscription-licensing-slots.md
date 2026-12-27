---
title: "Maszyny i klastry"
description: "Ile maszyn obejmuje licencja, dlaczego nowa maszyna jest bezpłatna przez pierwsze 7 dni, co się dzieje po przekroczeniu limitu i jak liczone są klastry."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: pl
sourceHash: "fe45ab4fe73577b3"
---

# Maszyny i klastry

Licencja obejmuje do 5 maszyn, na których działają aplikacje klienta, wszystkie jednocześnie. Nowa maszyna jest bezpłatna przez pierwsze 7 dni, więc krótki test, przeprowadzka lub zastępstwo na innej maszynie nie wymagają dodatkowej licencji. Liczba licencji w każdym planie jest podana w [cenniku](/pl/pricing).

## Jak liczona jest maszyna

- Maszyna liczy się od ósmego dnia po pierwszej licencji aplikacji, tak długo, jak któraś aplikacja na niej ma licencję, której data odnowienia jeszcze nie minęła.
- Jednocześnie może być tyle nowych maszyn, ile obejmuje plan, i nigdy więcej niż 100, chyba że zamówienie stanowi inaczej. Nowe zadania na kolejnej maszynie są odrzucane i nic nie zostaje utworzone. Przywracanie własnych danych klienta i tak na niej działa; jeśli masz starsze `rdc`, najpierw je zaktualizuj.
- Maszynę rozpoznaje się po tożsamości sprzętu i systemu. Maszyna przeniesiona na nowy sprzęt pozostaje tą samą maszyną, jeśli jej licencja zostanie odświeżona w ciągu 40 dni od wydania, albo w ciągu 72 godzin w planie bezpłatnym, w którym nigdy nie było płatności. Ponownie zainstalowany system to nowa maszyna.
- Maszyna, która tylko przechowuje przesłaną, nigdy nieuruchomioną kopię, się nie liczy.

| Plan | Objęte maszyny | Nowe maszyny jednocześnie |
|---|---|---|
| Konto bezpłatne | 2 | 2 |
| Professional, bezpłatnie dla uprawnionych | 3 (1 do czasu zakończenia zatwierdzania) | 3 (1) |
| Professional | 5 na licencję | tyle samo |
| Business | 5 na licencję | tyle samo, najwyżej 100 |
| Enterprise | 5 na licencję lub liczba z zamówienia | 100 lub liczba z zamówienia |

## Usuwanie maszyny

Usuń maszynę, której już nie używasz, a jej miejsce od razu się zwolni. Wszystko na niej działa dalej: aplikacje, odnawianie licencji, kopie zapasowe i przywracanie własnych danych klienta. Tylko nowe zadania są na niej wstrzymane przez 7 dni. Jeśli po 7 dniach maszyna nadal jest używana, wraca sama i znów się liczy. Wyłączona maszyna pozostaje usunięta. Właściciel lub administrator może usunąć dowolną maszynę i cofnąć to w ciągu 24 godzin. Przez pierwsze 7 dni maszyny może ją usunąć także osoba, która ją dodała, i w ten sam sposób to cofnąć.

## Po przekroczeniu limitu

Gdy maszyn jest więcej, niż obejmuje plan, nic, co działa, się nie zatrzymuje i nie ma dodatkowej opłaty.

| Kiedy | Co czeka | Co działa dalej |
|---|---|---|
| Od dnia, w którym maszyna się liczy, a plan jest pełny | Nowe zadania na nadmiarowych maszynach: tworzenie, kopiowanie, przenoszenie na nie, próbne przywracanie | Działające aplikacje, restarty, odnowienia, kopie zapasowe |
| Po 30 dniach | Te same zadania na wszystkich maszynach | To samo oraz przenoszenie aplikacji na maszynę objętą planem |
| Przywracanie własnych danych klienta | Nigdy nie czeka. Jeśli masz starsze `rdc`, najpierw je zaktualizuj | Działa na każdej maszynie, także na usuniętej |
| Z powrotem w limicie planu, po usunięciu maszyny lub dodaniu licencji | Nic | Wszystko, od razu |

Nadmiarowe maszyny to te dodane jako ostatnie, chyba że właściciel lub administrator wskaże inne. Właściciel otrzymuje e-mail w 5. dniu nowej maszyny, która będzie nadmiarowa, w dniu przekroczenia planu oraz 7 i 23 dni później. Trzy ostatnie wymieniają nadmiarowe maszyny i dzień, od którego nowe zadania są wstrzymane na wszystkich maszynach. Ten okres zaczyna się od e-maila o przekroczeniu planu. Jeśli liczba wygląda na błędną, odpowiedz na e-mail lub napisz do [pomocy technicznej](/pl/contact): sprawdzi to człowiek. Do czasu odpowiedzi żadne zadanie nie czeka z powodu tej liczby, a bieg 30 dni jest wstrzymany.

## Miesięczne wydania licencji repozytoriów

Strona użycia w portalu i `rdc plan status -m <machine>` pokazują liczbę w bieżącym miesiącu kalendarzowym (UTC). Aplikacja liczy się raz na maszynę i miesiąc. Kolejna licencja dla niej na tej maszynie, na przykład z `rdc plan refresh`, się nie liczy. Nie liczą się też odnowienia wykonywane przez samą maszynę ani nieudane próby.

## Klastry

Klastry są częścią umowy Enterprise, zawieranej z certyfikowanym lokalnym partnerem lub bezpośrednio z Rediacc. Nie jest to opcja samoobsługowa.

1. **Węzeł to maszyna.** Sam klaster się nie liczy, ale liczy się każdy węzeł, na którym działają aplikacje.
2. **Budowa jest bezpłatna.** Utworzenie klastra, dołączanie węzłów i uruchomienie płaszczyzny sterowania nie wymagają licencji. Węzeł liczy się, gdy zostanie na nim umieszczona aplikacja, a jego pierwsze 7 dni są bezpłatne jak w przypadku każdej maszyny.
3. **Fork klastra na istniejących węzłach** nie dodaje maszyny. Każde repozytorium w forku klastra dostaje własną licencję przy pierwszym użyciu.
4. **Zmniejszenie klastra** lub jego usunięcie zwalnia miejsca jego węzłów.
5. **Wzrost niczego nie zatrzymuje.** Klaster z większą liczbą węzłów, niż obejmuje plan, działa dalej. Nowe zadania czekają, jak opisano w sekcji [Po przekroczeniu limitu](#over-the-limit).

Liczbę maszyn dla klastrów uzgadnia się w zamówieniu. Aby rozpocząć rozmowę, zobacz [Kontakt](/pl/contact).

## Powiązane

- [Subskrypcja i licencjonowanie](/pl/docs/subscription-licensing)
- [Odnawianie licencji na maszynach](/pl/docs/subscription-licensing-renewal)
