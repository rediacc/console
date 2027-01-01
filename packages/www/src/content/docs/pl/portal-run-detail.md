---
title: "Szczegóły uruchomienia w portalu"
description: "Strona jednego uruchomienia: stan, autor, czas trwania, kroki i wyniki oraz przyciski Uruchom ponownie i Uruchom teraz."
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: pl
sourceHash: "774576272a299b44"
---

# Szczegóły uruchomienia w portalu

Każde zapisane uruchomienie ma stronę pod adresem **/account/console/runs/:runId**, do której prowadzi odnośnik **Szczegóły** w wierszu listy [Uruchomienia](/pl/docs/portal-runs). Jej tytuł ma postać „polecenie na maszynie”, a pod nim małym drukiem jest identyfikator uruchomienia.

## Zablokowana konfiguracja
<!-- proof: run-facts -->

Wyniki uruchomienia są zaszyfrowane kluczem konfiguracji organizacji. Dopóki konfiguracja jest zablokowana, strona pokazuje tylko kłódkę i napis **Odblokuj, aby zobaczyć to uruchomienie** wraz z oknem odblokowania. Nic o uruchomieniu nie jest odczytywane ani wyświetlane, dopóki konfiguracja nie zostanie odblokowana, bo nawet polecenie i stan ujawniłyby, co zostało uruchomione.

## Dane
<!-- proof: run-facts -->

Po odblokowaniu strona pokazuje:

- **Stan**, jako tekst i plakietkę.
- **Uruchomione przez**: zalogowany użytkownik lub osoba z zespołu.
- **Rozpoczęto**, w czasie lokalnym przeglądarki.
- **Czas trwania** albo **W toku**, dopóki uruchomienie trwa.
- **Kod błędu**, dla nieudanego uruchomienia.

Pod danymi znajduje się karta uruchomienia. Czat i strona polecenia pokazują uruchomienie na takiej samej karcie.

## Przebieg i wyniki
<!-- proof: run-output -->

Karta ma dwie zakładki:

- **Uruchomienie** pokazuje kroki, czas każdego kroku, który go zgłosił, oraz rezultat. Nieudane uruchomienie informuje, dlaczego się nie powiodło i co po nim zostało.
- **Wynik** pokazuje tekst w takiej postaci, w jakiej został wypisany, najwyżej ostatnie 8 KB. **Kopiuj** umieszcza go w schowku, a gdy wyników było więcej, na przycisku widnieje **Kopiuj (część)**.

Zapisane wyniki polecenia uruchomionego przez asystenta otwiera jedno naciśnięcie przycisku **Pokaż wynik**, ponieważ mogą zawierać wartości ukryte przed asystentem. Uruchomienie, które nic nie wypisało, pokazuje **Nie zapisano żadnych wyników.** Gdy wyników nie da się otworzyć obecnym kluczem, widnieje **Nie udało się otworzyć wyników.**

## Zadanie, które trwa
<!-- proof: run-live -->

Odłączone uruchomienie, które wciąż trwa, śledzi swoje zadanie na maszynie, a kroki pojawiają się na karcie w miarę ich nadchodzenia. Zakończone uruchomienie nigdy nie odpytuje modułu wykonawczego, więc maszyna, która już nie zna zadania, nie zamieni zapisanej odpowiedzi w błąd.

## Uruchom ponownie i Uruchom teraz
<!-- proof: run-again -->

**Uruchom ponownie** wpisuje zapisane polecenie do pola tekstowego asystenta i niczego nie uruchamia, więc po naciśnięciu Enter nadal działają wszystkie zwykłe kontrole. Opcje usunięte przez maskowanie sekretów zostają puste i są wymienione pod napisem **Wpisz ponownie**, a opcje, których ta wersja już nie ma, są pomijane i wymienione. Przycisk czeka, aż uruchomienie odpowie, i jest nieaktywny, z podaną przyczyną, gdy polecenie już nie istnieje.

**Uruchom teraz** widzi tylko autor uruchomienia i tylko dla polecenia, które nie jest destrukcyjne i nie miało zamaskowanego argumentu. Jedno kliknięcie wysyła zapisane argumenty i otwiera stronę nowego uruchomienia. Uruchomienie rozpoczęte przez asystenta ma zamiast tego przycisk **Otwórz rozmowę**.

## Niedostępne uruchomienia
<!-- proof: run-facts -->

Uruchomienie usunięte po 30 dniach, nigdy nieistniejące lub należące do zespołu, którego przeglądający nie widzi, otrzymuje tę samą neutralną stronę: **To uruchomienie nie jest dostępne. Uruchomienia są przechowywane przez 30 dni.** z odnośnikiem **Wróć do uruchomień**. Odpowiedź jest taka sama w każdym przypadku, więc nie ujawnia nic o uruchomieniach innych zespołów. Odczyt, który nie powiódł się z innego powodu, pokazuje komunikat i przycisk **Odśwież**, który tylko czyta ponownie.
