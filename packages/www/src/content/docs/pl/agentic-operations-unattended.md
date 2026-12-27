---
title: Okno pracy bez nadzoru i klucz maszyny
description: "Niech agent pracuje w nocy, gdy nikogo nie ma: okno na 8, 12 lub 24 godziny albo klucz maszyny, oraz ryzyko każdej z tych opcji."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: pl
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Domyślnie na maszynach zespołu nic się nie dzieje, gdy nikogo nie ma. Administrator zespołu może pozwolić agentowi pracować bez nadzoru w oknie o ustalonej długości, a właściciel organizacji może zamiast tego włączyć klucz maszyny, który działa najwyżej 30 dni. Obie opcje dotyczą tylko napraw oznaczonych jako auto-safe ([Operacje agentowe](/pl/docs/agentic-operations#findings)).

## Otwórz okno

1. Przy odblokowywaniu administrator zespołu zaznacza **Pozwól agentowi pracować, gdy nikogo nie ma**.
2. Wybierz 8, 12 lub 24 godziny.
3. Przeczytaj ostrzeżenie poniżej i zaznacz przy nim pole wyboru. Na początku jest niezaznaczone, a okno otworzy się dopiero po jego zaznaczeniu. Akceptacja jest zapisywana wraz z wersją tekstu, czasem, użytkownikiem i organizacją. Nowa wersja tekstu wymaga ponownej akceptacji przed następnym użyciem.

W czasie trwania okna:

- Moduł wykonawczy otwiera w swojej pamięci operacyjnej zatwierdzone maszyny i repozytoria oraz klucz SSH i ustawienia konfiguracji ([szczegóły](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Zatwierdzenie leży w postaci zapieczętowanej na serwerze kont, dopóki nie wygaśnie.
- Uruchamia kontrole w odstępach ustawionych dla zespołu i stosuje tylko naprawy auto-safe.
- Każda inna naprawa i każdy wybór, który może spowodować utratę danych, czeka jako karta z pytaniem na czacie automatycznym, a administratorzy zespołu otrzymują powiadomienie i alert.
- Moduł wykonawczy zgłasza się co 2 minuty. Okno, które milczy przez 10 minut, zostaje oznaczone jako zatrzymane, pojawia się problem „agent-stopped”, a administrator, który otworzył okno, oraz administratorzy zespołu otrzymują alert.

## Koniec okna

Moduł wykonawczy nie rozpoczyna nowych zadań i prosi administratora, który otworzył okno, o wybór jednej z dwóch odpowiedzi. **Kontynuuj do ukończenia bieżącego zadania (najwyżej 2 godziny)** pozwala trwającemu zadaniu działać do końca, najpóźniej do wygaśnięcia zatwierdzenia, a potem usuwa kontener. **Usuń teraz kontener** usuwa go od razu. Gdy praca się zakończy, moduł wykonawczy usuwa otwarte części konfiguracji. Historia czatu agenta zostaje zachowana.

## Ryzyko

Gdy nikt nie patrzy, agent może zatrzymać usługę, usunąć dane, których dotyczy naprawa, lub wprowadzić błędną zmianę. Rediacc korzysta z AI, a AI może się mylić. Regulamin Rediacc obejmuje wszystko, co agent robi w oknie.

Kroków powodujących utratę danych nigdy nie obejmuje okno, zezwolenie ani dostęp agenta. Każdy z nich zadaje własne pytanie, gdy ma zostać wykonany. Tryb pozostaje wyłączony w każdej instalacji, dopóki obowiązujący tekst zgody nie zostanie oznaczony przez Rediacc jako sprawdzony, a do tego czasu opcja jest wyłączona z podaniem tego powodu.

## Klucz maszyny

Właściciel organizacji może włączyć klucz przechowywany na maszynie, na potrzeby kontroli bez nadzoru i bez okna. Klucz ten otwiera zatwierdzone maszyny i repozytoria oraz klucz SSH i ustawienia konfiguracji i nie zawiera klucza organizacji. Obowiązuje go to samo ograniczenie do napraw auto-safe i ten sam warunek sprawdzenia tekstu.

Tekst o zagrożeniach jest tu surowszy: do czasu unieważnienia lub wygaśnięcia (najpóźniej po 30 dniach) klucz na maszynie może otworzyć zatwierdzone maszyny i repozytoria wraz z ich sekretami. Akceptacja jest zapisywana osobno, a klucz widnieje na liście z przyciskiem **Unieważnij**. Skradziony klucz to naruszenie bezpieczeństwa, a właściciel zostaje o nim poinformowany zawiadomieniem o naruszeniu. Włączaj go tylko na maszynie, której można zaufać fizycznie i administracyjnie.

## Powiązane

- [Operacje agentowe](/pl/docs/agentic-operations)
- [Ostrzeżenia bezpieczeństwa](/pl/docs/security-advisories)
- [Model bezpieczeństwa](/pl/docs/security-model)
