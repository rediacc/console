---
title: "Operacje agentowe"
description: "Wykryte problemy, opiekun zespołu, czaty automatyczne, etykiety stosu i przycisk Podziel się opinią w portalu Rediacc."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: pl
sourceHash: "65ce84b8bfcd76de"
---

Operacje agentowe zamieniają problemy na maszynach zespołu w zadania, które zespół widzi i może wykonać. Każdy problem wykryty przez kontrole, na przykład zatrzymany kontener albo spóźniona kopia zapasowa, otwiera jeden wspólny czat. Ostrzeżenie bezpieczeństwa otwiera zamiast tego sprawę, a jej czat zaczyna się, gdy członek wybierze **Napraw z AI**. Kontrole, które wykrywają problemy, są deterministyczne i nie wywołują żadnego modelu. Model działa dopiero po kliknięciu przez człowieka.

## Wykryte problemy

Każdy problem to wpis ze źródłem (advisory, health, backup, forensics lub feedback), kodem, wagą (info, warning, error lub critical) i przedmiotem. Wpis ma stan open, fixing, fixed, snoozed lub dismissed. Gdy problem znika, jego czat zostaje oznaczony jako rozwiązany i zachowany.

Każdy kod należy do klasy naprawy, która ogranicza samodzielność agenta:

- **Auto-safe.** Naprawy o niskim ryzyku, takie jak restart kontenera lub usunięcie nieużywanych obrazów. Działają w obecności członka zespołu i w [oknie pracy bez nadzoru](/pl/docs/agentic-operations-unattended).
- **Auto-with-backup.** Uruchamia się dopiero po udanej migawce i po odpowiedzi człowieka na kartę z pytaniem.
- **Operator-only.** Czat wypisuje dokładne polecenie i nigdy go nie uruchamia.

Naprawy z ostrzeżeń nigdy nie są automatyczne ([Ostrzeżenia bezpieczeństwa](/pl/docs/security-advisories)).

Serwer przechowuje tylko kody, wagi, stany i zahaszowane przedmioty. Nazwy repozytoriów, nazwy kontenerów i wiersze dzienników zostają w zaszyfrowanej treści czatu, którą można odczytać tylko przy odblokowanej konfiguracji. Błąd kopii zapasowej dociera jako kod przyczyny, a jego opis tekstowy jest szyfrowany na maszynie.

## Włącz opiekuna zespołu

1. Administrator zespołu otwiera ustawienia zespołu.
2. Ustaw odstęp między kontrolami: wyłączone (domyślnie), 15 minut, 30 minut, 1 godzina lub 4 godziny.

Kontrole działają w przeglądarce jednego członka zespołu, który ma otwartą i odblokowaną konsolę, i bez takiej osoby nic się nie uruchamia. Przy odstępie 1 godziny kontener zatrzymany o 09:10 otwiera czat najpóźniej o 10:10. Kontrole uruchamia naraz tylko jedna odblokowana sesja.

## Czaty automatyczne

Każdy nowy lub zmieniony otwarty problem otwiera lub aktualizuje jeden czat, który zaczyna się od deterministycznego tekstu, takiego jak kontener, kod wyjścia i ostatnie wiersze dziennika. Czaty automatyczne są wspólne dla zespołu i widoczne w sekcji **Automatyczne** historii czatów, nad Przypiętymi.

Odpowiedź jest kliknięciem wyrażającym zgodę, które uruchamia model używanego dostawcy AI. Przy naprawie auto-safe przycisk **Napraw** oznacza problem jako naprawiany dla całego zespołu i otwiera jego czat. Przed niektórymi krokami asystent pyta członka, a inne kroki mogą się wykonać bez pytania ([Czat z asystentem](/pl/docs/ai-console#assistant-chat)).

## Etykiety stosu

Etykiety stosu nazywają składniki, które działają w repozytorium, na przykład nginx, postgres lub php. Kierują alerty bezpieczeństwa do właściwego zespołu. Są przechowywane bez szyfrowania i pochodzą ze stałej listy składników.

1. Wybierz **Zaproponuj etykiety** przy repozytorium. Krótka rozmowa z agentem odczytuje pliki compose, obrazy i działające procesy. Etykieta wymaga dowodu w postaci działającego procesu, warstwy obrazu lub zainstalowanego pakietu i każda zawiera jedną linię takiego dowodu.
2. Zatwierdź, edytuj lub odrzuć każdą etykietę. Do tego czasu nic nie jest zapisywane.
3. Możesz też ręcznie dodawać i usuwać składniki z listy, bez agenta.

## Podziel się opinią

Opcja **Podziel się opinią** znajduje się w menu z plusem w polu wiadomości. Po awarii modułu wykonawczego, nieudanej turze lub błędzie strony czat pokazuje też kartę z tą opcją, a żaden model nie jest wywoływany, dopóki jej nie klikniesz. Agent zadaje kilka pytań, a potem przygotowuje szkic zgłoszenia z usuniętymi wrażliwymi szczegółami. Nic nie zostaje wysłane, dopóki nie zatwierdzisz szkicu.

Linia pod paskiem czatu brzmi „Rediacc korzysta z AI i może się mylić.” i prowadzi do tej strony.

## Powiązane

- [Okno pracy bez nadzoru i klucz maszyny](/pl/docs/agentic-operations-unattended)
- [Ostrzeżenia bezpieczeństwa](/pl/docs/security-advisories)
- [AI w portalu](/pl/docs/ai-console)
