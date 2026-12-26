---
title: Powiadomienia w portalu i e-mail
description: Strona Powiadomienia z alertami o licencjach, kopiach zapasowych i koncie oraz strona Ustawienia powiadomień, która określa, jakie e-maile wysyła portal.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: pl
sourceHash: "bb35d442e0f794b3"
---

# Powiadomienia w portalu i e-mail

Portal zgłasza zdarzenia w dwóch miejscach. Powiadomienia to lista alertów w portalu dotyczących licencji, kopii zapasowych i konta. O tym, które z tych zdarzeń przychodzą też e-mailem, decyduje strona Ustawienia powiadomień.

## Powiadomienia

Strona Powiadomienia pod adresem **/account/notices** pozwala sprawdzić, co wymaga uwagi, bez czekania na e-mail: licencja blisko terminu odświeżenia, nieudana kopia zapasowa, certyfikat tuż przed wygaśnięciem. Powiadomienia są przechowywane przez 180 dni. Dzwonek w nagłówku portalu pokazuje liczbę nieprzeczytanych i otwiera kilka najnowszych, a Pokaż wszystko prowadzi do pełnej strony.

Główne działania:

- **Przeczytane** oznacza jedno powiadomienie jako przeczytane. **Wszystkie przeczytane** przy dzwonku robi to dla wszystkich.
- **Odrzuć** usuwa powiadomienie z listy.
- **Pokaż szczegóły** rozwija powiadomienie, które grupuje kilka repozytoriów lub licencji. Nazwy repozytoriów pojawiają się po odblokowaniu magazynu konfiguracji, a do tego czasu każda pozycja pokazuje pierwsze 8 znaków swojego GUID.
- **Otwórz oś czasu** pojawia się na powiadomieniu o anomalii z analizy śledczej i przechodzi do osi czasu repozytorium, którego dotyczy.
- **Dalej** pokazuje starszą historię.

Powiadomienie o licencjach wymienia każdą licencję z datą, do której trzeba ją odświeżyć, i datą całkowitego wygaśnięcia. Dokładne polecenie, które odnawia każdą z nich, pokazuje `rdc plan status`. Licencję, której repozytorium już nie istnieje, usuwa się poleceniem `rdc plan retire <guid>` lub przyciskiem „Usuń z listy” na stronie Plan.

### Wyskakujące okienka

Nowe powiadomienie pojawia się też jako okienko w prawym dolnym rogu portalu, w jednej karcie przeglądarki naraz. Powiadomienia, które istniały przed pierwszą wizytą w danej przeglądarce, nie wyskakują.

- **Oznacz jako przeczytane** oznacza powiadomienie jako przeczytane i zmniejsza licznik przy dzwonku.
- **Zamknij** ukrywa okienko i zostawia powiadomienie nieprzeczytane.
- Okienka informacyjne i ostrzegawcze znikają po 10 sekundach, a odliczanie zatrzymuje się po najechaniu kursorem i po zaznaczeniu okienka. Okienka krytyczne pozostają, dopóki nie zareagujesz.
- Naraz widać najwyżej trzy, a `+N more` (po polsku „i jeszcze N”) otwiera dzwonek.

Przełącznik **Pokazuj nowe powiadomienia w wyskakujących okienkach** w sekcji **W portalu** na stronie Ustawienia powiadomień wyłącza okienka. Dzwonek działa bez zmian.

## Ustawienia powiadomień

Strona Ustawienia powiadomień pod adresem **/account/notifications** służy do wyboru e-maili, które wysyła portal. Preferencje są osobne dla każdego członka, a każdy przełącznik działa od razu.

Strona ma trzy grupy:

- **Bezpieczeństwo.** Informacje o zmianie hasła, adresu e-mail i uwierzytelniania dwuskładnikowego są wysyłane zawsze i mają znacznik Wymagane. Logowania z nowych urządzeń, zatwierdzenia urządzeń CLI, tworzenie tokenów API, blokady po nieudanych logowaniach i unieważnione sesje można wyłączyć.
- **Organizacja i produkt.** Przyjęte zaproszenia, zmiany ról i zespołów, przypomnienia o odświeżeniu i wygaśnięciu repozytoriów, przypomnienia o odnowieniu licencji, stan kopii zapasowych, wygasanie certyfikatu, licencji testowej i certyfikatu delegacji oraz ostrzeżenia o anomaliach z analizy śledczej. Zdarzenie jest wysyłane tylko wtedy, gdy dotyczy członka ze względu na jego rolę.
- **Newsletter.** Subskrybuj lub Zrezygnuj steruje wiadomościami o nowościach produktu i newsletterem, niezależnie od powyższych e-maili dotyczących konta.
