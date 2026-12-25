---
title: Portal partnera
description: Strony dla partnerów resellerskich, program poleceń, obszar agenta handlowego, zarobki i ranking.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: pl
sourceHash: "4b54a5a125460a9c"
---

# Portal partnera

Portal partnera to część portalu dla uczestników programu partnerskiego Rediacc, pod adresem **/account/partner**. Obejmuje przystąpienie do programu, zdobywanie certyfikatów, zarządzanie klientami i licencjami testowymi oraz rejestrowanie transakcji i tworzenie ofert. Osoba, która należy zarówno do programu, jak i do zwykłego konta, wybiera jedno z nich przy logowaniu i może je przełączać w panelu bocznym. Konto spoza programu widzi informację, że wymagany jest dostęp partnera. Klientów, transakcje i oferty opisuje strona [Klienci, transakcje i oferty partnera](/pl/docs/partner-portal-customers).

Program poleceń i rola agenta handlowego mają własne strony pod adresem **/account/partner-program**, opisane od sekcji [Przystąp do programu poleceń](#join-the-referral-program). Strony te pojawiają się, gdy program jest otwarty.

## Przystąp do programu

1. Otwórz link z e-maila z zaproszeniem. Prowadzi on do **/account/partner/invite/accept**.
2. Link dołącza cię do organizacji partnerskiej i przenosi dalej do portalu.

Link bez tokenu, wygasły lub już użyty wyświetla wyjaśnienie. Administrator partnera może wysłać nowe zaproszenie. To zaproszenie dotyczy programu resellerskiego. Do programu poleceń przystępuje się bezpośrednio w portalu.

## Pulpit, zespół i profil

| Strona | Ścieżka | Zastosowanie |
|---|---|---|
| Pulpit | `/account/partner` | Postęp poziomu z wymaganiami następnego poziomu, ostrzeżenie, gdy certyfikaty wygasają w ciągu 30 dni, ostatnie transakcje, osiągnięcia i seria ćwiczeń |
| Zespół | `/account/partner/team` | Członkowie i oczekujące zaproszenia. Administratorzy partnera mogą użyć **Zaproś członka** (na służbowy adres e-mail), **Usuń** dla członka i **Anuluj** dla zaproszenia. Pozostali członkowie widzą tylko listę |
| Profil publiczny | `/account/partner/profile` | Wpis w publicznym katalogu Znajdź partnera. Wpis jest dobrowolny. Pola to nazwa wyświetlana, opis, adres URL logo, kraje, języki i usługi. **Zapisz wpis** zapisuje je |
| Umowa | `/account/partner/agreement` | Umowa resellerska po angielsku i niemiecku, do przeczytania, podpisania i pobrania. Strona pojawia się, gdy Rediacc ją otworzy. Podpisać może tylko właściciel lub administrator organizacji, a brak podpisu niczego nie zatrzymuje |

Administrator zatwierdza każdy wpis, a zmiana dowolnego publicznego pola odsyła go ponownie do zatwierdzenia. Edytować może tylko administrator partnera.

## Zdobądź certyfikat

1. Otwórz **/account/partner/study**. Trzy ścieżki (sprzedaż, technika i klastry) to sekwencje modułów.
2. Otwórz moduł. Jego lekcja zawiera interaktywne ćwiczenia, a **Oznacz jako ukończony** odblokowuje się po wypróbowaniu każdego z nich.
3. Gdy moduły ścieżki są ukończone, następnym krokiem staje się **Przystąp do egzaminu**.
4. Otwórz **/account/partner/exam/:track** i wybierz **Rozpocznij egzamin**. Egzamin ma 20 pytań i trwa 30 minut. **Wyślij egzamin** przesyła go do oceny.
5. Wynik 10 lub więcej oznacza zdanie i daje certyfikat standardowy. Wynik 17 lub więcej daje certyfikat Pro. Po niezdanym egzaminie widok wyniku poleca moduły do powtórzenia.

Codzienne ćwiczenie pod adresem **/account/partner/drill** to pięć pytań dziennie bez limitu czasu. Błędna odpowiedź nic nie kosztuje, każda odpowiedź ma wyjaśnienie, a podsumowanie pokazuje aktualną i najdłuższą serię.

## Certyfikaty

Strona **/account/partner/certificates** zawiera listę certyfikatów z numerem, posiadaczem, ścieżką, datami i statusem. **Pobierz PDF** zapisuje certyfikat, a **Kopiuj link weryfikacyjny** daje link, który może otworzyć każdy. Daty odnowienia wywołują ostrzeżenia na pulpicie.

Publiczna strona **/account/verify** sprawdza numer certyfikatu, a **/account/verify/:certificateNumber** otwiera wynik bezpośrednio. Logowanie nie jest potrzebne. Strona pokazuje posiadacza, ścieżkę, program, status i daty albo informuje, że numeru nie znaleziono.

## Wsparcie sprzedaży

Spis pod adresem **/account/partner/enablement** zbiera argumenty do rozmów i przewodniki: czym jest Rediacc, krótka prezentacja (elevator pitch), główne możliwości, przewodnik po pierwszym spotkaniu, odpowiadanie na zastrzeżenia, pozycja wobec konkurencji, dobór rozwiązania, produkt a usługi oraz objaśnienie cennika. Każdy temat otwiera się pod adresem **/account/partner/enablement/:slug**.

## Przystąp do programu poleceń

Gdy program jest otwarty, organizacja może zostać partnerem polecającym pod adresem **/account/partner-program/join**. Zgłoszenie może złożyć tylko właściciel lub administrator organizacji. Strona prowadzi przez pięć kroków:

1. **Kraj**: gdzie firma jest zarejestrowana i z którego kraju głównie wykonywana jest praca partnera, a także rodzaj działalności, samozatrudnienie lub spółka. Oba kraje muszą być otwarte. Strona informuje, gdy któryś nie jest, i wtedy nic nie zostaje zapisane. Niektóre kraje wymagają potwierdzenia lub numeru rejestrowego. Strona pokazuje, co obowiązuje w danym kraju, a odpowiedzi stają się częścią umowy.
2. **Firma**: nazwa, strona internetowa oraz numer VAT lub numer rejestrowy.
3. **Twój zarobek**: tabela prowizji, premia, limit i zasady na jednej stronie, z obowiązującymi kwotami.
4. **Zasady**: pięć krótkich pytań, do których można podchodzić tyle razy, ile potrzeba.
5. **Umowa**: imię i nazwisko, stanowisko oraz potwierdzenie prawa do podpisu. Portal może najpierw poprosić o weryfikację tożsamości.

Umowa ma tekst angielski i niemiecki, a przełącznik pokazuje jeden z nich. Oba podpisuje się razem i oba znajdują się w jednym pliku PDF. Wiążący jest tekst angielski. Tam, gdzie tekst niemiecki jest korzystniejszy dla partnera, partner może się na niego powołać. Obok podpisu znajduje się jedno pytanie, które nie jest częścią umowy: czy [ranking](#leaderboard-and-leaving-it) może pokazywać nazwę. Nic nie jest zaznaczone z góry, a podpisać można zarówno przy odpowiedzi „Tak”, jak i „Nie”.

Zgłoszenie może czekać, na przykład na sprawdzenie przez człowieka, na wolne miejsce dla partnera lub na weryfikację numeru VAT. Strona podaje powód i następny krok. Odrzucone zgłoszenie pokazuje, co napisała osoba sprawdzająca i kiedy można złożyć nowe. Po podpisaniu strona powitalna pokazuje osobisty link i kod oraz udostępnia podpisaną umowę. Partner, którego umowa się zakończyła, może przystąpić ponownie ze strony głównej. Weryfikacje przeprowadzane są od nowa, a jeśli to Rediacc zakończył poprzednią umowę albo jej historia wymaga sprawdzenia, najpierw decyduje człowiek.

## Strona główna poleceń i link

Strona **/account/partner-program** to strona główna partnera polecającego. Pokazuje osobisty link i kod z przyciskami kopiowania oraz gotową wiadomość, która otwarcie mówi, że nadawca otrzymuje za to pieniądze. Partner mówi to wszędzie, gdzie udostępnia link lub kod, i nie wysyła niezamówionych e-maili ani nie wykonuje niezamówionych telefonów. Stronę widzi tylko właściciel lub administrator organizacji. Prowizje, wypowiedzenie i zasady wypłat wynikają z podpisanej wersji umowy, więc nowe kwoty obowiązują partnera dopiero po nowym podpisie. Baner prosi o ten podpis, a podpisane egzemplarze można tu pobrać.

Firma zostaje zaliczona, gdy zarejestruje się przez link lub wpisze kod na swojej stronie subskrypcji. Kod jest przyjmowany w terminie, który portal tam pokazuje, liczonym od pierwszej rejestracji tej firmy, i tylko przed jej pierwszą płatnością. Firma liczy się jako jeden klient, nawet z kilkoma kontami, na przykład o tym samym właścicielu, tej samej służbowej domenie e-mail lub tym samym numerze VAT. Gdy dwóch partnerów poleci tę samą firmę, liczy się wcześniejsze polecenie. Klient widzi informację, która wskazuje partnera. Lista poleceń pokazuje status i dotychczasową prowizję, bez prywatnych danych klienta.

| Status | Znaczenie |
|---|---|
| Zarejestrowany | Klient ma konto. Nic jeszcze nie zostało zarobione |
| Kupił | Istnieje zamówienie. Prowizja pojawia się po płatności |
| Płaci | Klient płaci w częściach, a prowizja rośnie z każdą płatnością |
| Opłacone | Klient zapłacił |
| Nie liczy się | Brak prowizji. Wiersz podaje powód, na przykład że inny partner był pierwszy |

Wstrzymane lub zakończone konto partnera zachowuje swoją listę, a strona wyjaśnia, co to oznacza dla linku.

Niektóre polecenia nie mogą przynieść prowizji, ponieważ partner ma również obowiązek wobec klienta. Dlatego przed pierwszą płatnością strona zadaje kilka pytań, na przykład czy partner decyduje o zakupie w imieniu klienta lub doradza mu za wynagrodzeniem. Odpowiedź „tak” nie jest oskarżeniem. Człowiek przygląda się sprawie i rozmawia z partnerem. Odpowiedzi można podać ponownie, gdy coś się zmieni. Raz w roku strona pyta też, czy większość przychodów firmy pochodzi od Rediacc. Żadna prowizja nie przepada z powodu tej odpowiedzi.

## Zarobki i zestawienia

Strona **/account/partner-program/earnings** pokazuje, co zostało zarobione, co trafi na następne zestawienie, co jest przenoszone i co zostało wypłacone, wraz z datą następnego zestawienia. Na każdy miesiąc przypada jedno zestawienie, a pieniądze przychodzą najpóźniej ostatniego dnia następnego miesiąca. Każde zestawienie można wyświetlić lub pobrać jako PDF, a korekta jest podana wraz z powodem.

Prowizje są obliczane w dolarach amerykańskich i wypłacane w euro. Zestawienie stosuje ostatni kurs Europejskiego Banku Centralnego sprzed swojej daty. Potem kwota w euro się nie zmienia.

U partnera polecającego kwota niższa niż najmniejsza wypłata podana na stronie jest przenoszona dalej i nie przepada. Jest wypłacana co najmniej raz w roku, z zestawieniem za grudzień, albo z następnym zestawieniem, gdy partner poprosi o to na stronie. Dla agenta handlowego nie ma najmniejszej kwoty.

Gdy klient otrzymuje zwrot pieniędzy, prowizja partnera polecającego może być niższa. Dla jednego klienta nigdy nie przekracza ustalonej części pieniędzy, które Rediacc zachowuje. Umowa określa tę część, a mały zwrot często niczego nie zmienia. Zestawienie pokazuje, co otrzymano, co oddano i co zachowano, oraz ile najwyżej może wtedy wynosić prowizja. Prowizja agenta handlowego jest niższa tylko wtedy, gdy przyczyna zwrotu nie leżała po stronie Rediacc.

Każde zestawienie jest jednocześnie fakturą, chyba że partner wybierze na stronie Zarobki wysyłanie własnych faktur. Od następnego zestawienia partner wysyła wtedy fakturę w formacie PDF na adres contact@rediacc.com i wpisuje jej numer na stronie zestawienia. Płatność czeka na ten numer.

Przycisk **Coś się nie zgadza** na zestawieniu wysyła krótką wiadomość do pracownika Rediacc. Można go użyć do podanej tam daty, również po płatności. Nie wstrzymuje to wypłaty kwoty z zestawienia. Na odpowiedź czeka tylko ta część, o którą zapytano.

**Zgłoś sprzeciw wobec faktury** to coś innego i przy błędnej kwocie nie jest potrzebne. Prawo pozwala partnerowi wnieść sprzeciw wobec zestawienia jako faktury. Dokument natychmiast przestaje wtedy być fakturą, a strona nie może tego cofnąć. Kwota i tak zostaje wypłacona. Partner wystawia własną fakturę i wpisuje jej numer na stronie zestawienia.

## Dane podatkowe i dane do wypłat

Karta na stronie Zarobki zawiera nazwę prawną, adres i kraj, numer VAT lub numer podatkowy, informację, czy naliczany jest VAT, posiadacza rachunku, numer IBAN i opcjonalnie BIC. Wypłata wymaga, aby te dane były kompletne. Zapisanie wymaga weryfikacji tożsamości. Potem widoczne są tylko cztery ostatnie znaki numeru podatkowego i numeru IBAN, a pole pozostawione puste zachowuje zapisaną wartość. Każda zmiana rachunku bankowego lub jego posiadacza powoduje też wysłanie e-maila do właścicieli i administratorów organizacji.

Rachunek bankowy musi być na nazwisko partnera lub na nazwę jego firmy. Rachunek na inne nazwisko lub inną nazwę najpierw sprawdza pracownik Rediacc, a partner otrzymuje e-mail. Pieniądze pozostają własnością partnera. Pierwsza płatność na nowy rachunek czeka co najmniej dwa i najwyżej siedem dni, a zanim wyjdzie, Rediacc dzwoni do partnera. To chroni pieniądze partnera.

## Kalkulator

Strona **/account/partner-program/calculator** pokazuje, ile daje zamówienie. Uwzględnia plan, liczbę licencji, rozliczenie miesięczne lub roczne oraz opcjonalny rabat. Wynik podaje cenę za pierwszy rok, prowizję i najwyższą kwotę, jaką może dać to zamówienie. Partner polecający widzi też progi premii. Partner pełniący obie role wybiera, którą z nich pokazać. Resellerzy sami wyceniają swoje oferty w kreatorze ofert. Partner po podpisaniu umowy widzi kwoty z jej podpisanej wersji. Przy dużym zamówieniu poleconego klienta sprzedaje bezpośrednio Rediacc i przysługuje za nie najwyższa prowizja, chyba że tego klienta najpierw zarejestrował reseller.

## Agenci handlowi

Agenci handlowi przystępują na zaproszenie. Strona **/account/partner-program/agent** pokazuje aktualny krok:

1. **Zgłoś się**, podając liczbę pracowników i miejsce, gdzie można ją sprawdzić, drogę przystąpienia (partner polecający, którego klienci zapłacili, albo firma o ugruntowanej pozycji), dwa kraje wraz z ich pytaniami, dane firmy, kilka pytań o doświadczenie i referencje. Agentami są firmy zatrudniające co najmniej 3 pracowników. Mniejsza firma widzi drogę do programu poleceń i nic nie zostaje zapisane. Każde zgłoszenie czyta człowiek.
2. Odbądź [rozmowę kwalifikacyjną](#agent-interview).
3. Przyjmij zaproszenie przed podaną datą, czytając i podpisując umowę. Następnie podpisuje ją Rediacc i można pobrać PDF. Dwa języki i pytanie o nazwę działają tak jak w [programie poleceń](#join-the-referral-program).

Aktywny agent znajduje kartę z osobistym linkiem i kodem, zarobki, linki do zestawień i kalkulatora, klientów, materiał do przeczytania przed rozmową z klientami oraz umowę. Podpisane egzemplarze można pobrać. Raz w roku krótkie oświadczenie potwierdza, że praca nadal jest niezależna. Nowa wersja umowy jest wyświetlana do przeczytania i podpisania.

Czasem klient trafia do Rediacc dzięki pracy agenta, ale bez linku ani kodu, albo brały w tym udział także inne osoby. Agent może zgłosić takiego klienta na tej samej stronie, również po zakończeniu umowy. Strona prosi o nazwę, adres e-mail konta, dzień pierwszego kontaktu i opis tego, co agent zrobił. Zanim wyśle zgłoszenie, agent informuje osobę kontaktową u klienta. Człowiek podejmuje decyzję i podaje jej powód. Gdy klient należy do innego partnera, agent może otrzymać udział.

## Rozmowa kwalifikacyjna agenta

Strona **/account/partner-program/interview** jest dla zaproszonego kandydata, a prowadzi do niej link ze strony agenta. Strona powitalna wyjaśnia, co będzie się działo, a tekst zgody pojawia się przed pierwszym pytaniem. Odpowiedzi można mówić lub pisać. Obie formy mają te same pytania i liczą się tak samo.

W rozmowie z kandydatem mówi AI, a nie człowiek. Najpierw odbywa się test mikrofonu, a rozmowę można w każdej chwili przerwać i kontynuować pisemnie. Pisany szkic zapisuje się w trakcie pisania, a wysłanych odpowiedzi nie można zmienić.

Odpowiedzi czyta człowiek i to on decyduje. Nie ma punktacji. Odpowiedzi są przechowywane jako tekst do daty podanej na stronie, a nagranie dźwięku nie jest przechowywane. Na tej samej stronie można je pobrać lub usunąć. Jeśli zgłoszenie nie zostało jeszcze rozstrzygnięte, wraca do człowieka, który może zaprosić kandydata na nową rozmowę. Po rozmowie kandydat może przeczytać spisany tekst i wskazać, co jest w nim błędne, do czasu decyzji.

## Wypowiedzenie umowy

Każda ze stron może zakończyć podpisaną umowę. Właściciel lub administrator składa wypowiedzenie w portalu przyciskiem **Wypowiedz umowę**, na stronie głównej poleceń lub na stronie agenta. Portal najpierw pokazuje datę zakończenia i może poprosić o weryfikację tożsamości. Wypowiedzenie listem lub e-mailem także się liczy, a rejestruje je pracownik Rediacc. Do dnia zakończenia wszystko działa jak dotąd. Okres wypowiedzenia i zasady na czas po zakończeniu określa umowa, która pozostaje dostępna jako PDF. Agent handlowy, który wypowiada umowę, może stracić płatność należną na koniec umowy, więc warto najpierw przeczytać tę część.

Po zakończeniu umowy link i kod nie zaliczają już nowych klientów, lista poleceń pozostaje widoczna, a zarobione prowizje zostają. Powrót jest możliwy później, a czasem najpierw decyduje człowiek.

Konta nie można zamknąć, dopóki ma umowę, należą mu się pieniądze lub może jeszcze zarobić prowizję od poleconego klienta. Po zakończeniu umowy partnera polecającego właściciel może poczekać na te prowizje albo z nich zrezygnować i od razu zamknąć konto. Rezygnacji nie można cofnąć. Z prowizji agenta handlowego nie można zrezygnować, więc takie konto pozostaje otwarte, dopóki może jeszcze wpłynąć jakakolwiek prowizja.

## Ranking i rezygnacja z niego

Strona **/account/partner-program/leaderboard** pokazuje osobiste postępy i odznaki. Gdy bierze w nim udział wystarczająco wielu partnerów, dochodzi porównanie, potem wspólne kamienie milowe, a później pierwsza dziesiątka partnerów, każdy z przedziałem liczby klientów. Nazwa jest widoczna tylko wtedy, gdy partner się zgodził. Wszyscy pozostali występują jako „Partner”. Ta lista rusza dopiero po wcześniejszym zawiadomieniu z podglądem. Strona nigdy nie pokazuje pieniędzy ani tego, kim są klienci.

Pytanie o nazwę pojawia się przy podpisywaniu. Partner wybiera nazwę do wyświetlania, która może różnić się od nazwy firmy. Odpowiedź można w każdej chwili zmienić na tej stronie jednym kliknięciem i nie zmienia to nic w umowie ani w wynagrodzeniu. Pracownik Rediacc może wycofać nazwę, na przykład gdy należy ona do innej firmy. Strona pokazuje wtedy powód, a partner może wybrać inną nazwę.

**Opuść ranking** usuwa partnera z tego, co widzą inni, natychmiast i w dowolnym momencie. Umowa i prowizje pozostają bez zmian, a **Wróć do rankingu** przywraca udział.

## Czat dla partnerów

Na stronie **/account/partner-program/chat** AI odpowiada na pytania o produkt i program partnerski na podstawie publicznej dokumentacji i przewodników sprzedażowych, z linkami do źródeł. Może się mylić, dlatego warto sprawdzić strony, do których prowadzą linki. Pytania najlepiej zadawać po angielsku. Nie podawaj w czacie nazw klientów ani sekretów, a strona informuje, jak przetwarzany jest tekst. Czat jest dla aktywnych partnerów.

## Polecaj i zyskuj

Strona **/account/refer** jest dla klientów biznesowych. Aktywny partner udostępnia zamiast tego link partnerski. Opisuje to strona [Subskrypcja i licencjonowanie](/pl/docs/subscription-licensing#refer-and-earn).

## Powiązane

- [Klienci, transakcje i oferty partnera](/pl/docs/partner-portal-customers)
- [Administracja partnerami](/pl/docs/admin-portal-partners)
- [Subskrypcja i licencjonowanie](/pl/docs/subscription-licensing)
