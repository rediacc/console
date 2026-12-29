---
title: AI w portalu
description: "Czat AI w portalu: co potrafi, kiedy pyta przed wprowadzeniem zmiany, a kiedy nie, dostawcy AI oraz użycie i kredyty."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: pl
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Portal zawiera trzy strony związane z AI: czat z asystentem, listę dostawców, z której korzysta czat, oraz stronę pokazującą użycie modeli i saldo kredytów Rediacc AI. Czat odczytuje swój profil AI z zaszyfrowanej konfiguracji, więc wysyłanie jest wyłączone, dopóki konfiguracja jest zablokowana ([Magazyn konfiguracji](/pl/docs/config-storage)).

**Czy czat zmienia coś bez pytania?** Niektóre rzeczy tak. Przed niektórymi krokami pyta, a inne zmiany wprowadza bez pytania, na przykład migawki kopii zapasowych, forki i zmiany wewnątrz forka. Zasady opisuje sekcja [Czat z asystentem](#assistant-chat).

## Czat z asystentem

Czat pod adresem **/account/console/ai** to rozmowa z modelem, który może odczytywać i obsługiwać infrastrukturę organizacji za pomocą tych samych poleceń co [konsola internetowa](/pl/docs/web-console). Odpowiada na pytania, na przykład które repozytoria działają, kiedy ostatnio wykonano każdą kopię zapasową lub czy coś działa nieprawidłowo, i na tej podstawie wykonuje działania.

1. Otwórz czat i wpisz pytanie lub polecenie. **Zatrzymaj** przerywa odpowiedź, która jeszcze jest przesyłana. [Polecenia](#commands-in-the-text-box) wpisuje się w to samo pole.
2. Aby nie musieć nazywać zasobu, otwórz czat ze strony maszyny lub repozytorium. Zasób zostanie dołączony jako kontekst.
3. Opcjonalnie wybierz model i wysiłek. Domyślnie pochodzą one z profilu dostawcy i dotyczą następnej wiadomości.
4. Sprawdź każde polecenie, które czat wstrzymuje do zatwierdzenia. Czat pokazuje pełne polecenie, a zatwierdzenie uruchamia je jeden raz. Niektóre zatwierdzenia wymagają potwierdzenia kluczem. Niebezpieczne zezwolenie nie obejmuje poleceń proponowanych przez AI ([Zatwierdzenia](/pl/docs/config-storage#approvals)).

AI może się mylić. Przed niektórymi krokami pyta, a inne kroki mogą się wykonać bez pytania: czyta logi i pliki, tworzy migawki kopii zapasowych, tworzy forki i wprowadza w forku zmiany, które można cofnąć. Polecenie powłoki dozwolone w forku może w nim usuwać pliki. Zanim zaczniesz, miej sprawdzoną kopię zapasową.

Edytowana wiadomość zachowuje wcześniejszą wersję, a strzałki wersji przełączają między odgałęzieniami. Rozmowy są wymienione według ostatniego użycia i można je przypinać, otwierać ponownie i usuwać. Otwarcie zapisanej rozmowy wymaga odblokowanej konfiguracji. Liczniki tokenów obok odpowiedzi pokazują tokeny wejściowe i wyjściowe, a etykieta kredytów pokazuje saldo, gdy dostawcą jest Rediacc AI.

## Polecenia w polu tekstowym

Pole tekstowe czatu przyjmuje zarówno słowa, jak i polecenia. Polecenie uruchamia się bezpośrednio i żaden model nie jest pytany. Działa to także tam, gdzie nie skonfigurowano żadnego dostawcy AI.

1. Wpisz `rdc` i spację. Pole zmienia się w wiersz poleceń z podpowiedziami. Albo wpisz `/`, aby otworzyć menu z tym, co potrafi czat, na przykład polecenia, przepisy, uruchomienia, nowy czat i pomoc. Pisząc dalej, można też znaleźć pasujące polecenie.
2. Naciśnij Enter, aby uruchomić wiersz. Polecenie wymagające zatwierdzenia najpierw o nie pyta, jak wszędzie w konsoli. Wiersz, w którym czegoś brakuje, nie uruchamia się, a **Wypełnij jako formularz** otwiera jego formularz w tym samym miejscu.
3. Wklej kilka wierszy, z których każdy zaczyna się od `rdc`, aby otrzymać jedną listę. Przed uruchomieniem pierwszego pokazuje ona każdy krok i to, co stoi na przeszkodzie, a pierwszy nieudany zatrzymuje pozostałe.
4. Naciśnij strzałkę w górę w pustym polu, aby przywołać ostatnie polecenie.

Znane polecenie bez `rdc` jest tylko proponowane jako polecenie. Enter wysyła je do asystenta jako zwykły tekst. **Zamiast tego zapytaj asystenta** robi to samo z wierszem zaczynającym się od `rdc`.

**Czy asystent czyta te polecenia?** Przy następnej wiadomości tak: polecenie i do 4000 znaków jego wyniku trafiają do dostawcy AI. Każde polecenie to informuje, a jedno naciśnięcie ukrywa je przed asystentem. **Ukrywaj moje polecenia przed asystentem** w menu ustawień czatu robi to dla wszystkich poleceń jednej osoby. Właściciele i administratorzy mogą to zrobić dla wszystkich członków na stronie dostawców AI.

Polecenia uruchomione, gdy żadna rozmowa nie jest otwarta, znajdują się w sekcji **Moje polecenia**. Asystent nigdy ich nie czyta.

**Co jest teraz uruchomione?** Dopóki jakieś polecenie działa, zakończyło się niepowodzeniem, którego nikt jeszcze nie widział, albo czeka na odpowiedź, informuje o tym mały znak obok przycisku wysyłania. Naciśnięcie go lub wpisanie `/runs` w pustym polu otwiera nad polem krótką listę, z której można otworzyć każde uruchomienie. Na innych stronach znak znajduje się obok przycisku asystenta. Wszystkie uruchomienia z ostatnich 30 dni są w sekcji [Uruchomienia](/pl/docs/portal-runs).

## Ustawienia portalu na czacie

Czat może też pomóc w samym portalu. Odpowiada przyciskami i kartami, które rysuje strona, i nic się nie otwiera ani nie zmienia przed kliknięciem.

1. **Znajdź ustawienie.** Zapytaj, gdzie jest ustawienie, na przykład „Gdzie dodać członka?”. Odpowiedź ma przycisk **Pokaż**, który otwiera stronę i na chwilę otacza ustawienie ramką. Gdy dana rola nie może otworzyć strony, czat mówi, kto może.
2. **Otrzymaj wskazówki o bezpieczeństwie.** Zapytaj „Co zwiększyłoby nasze bezpieczeństwo?”. Właściciele i administratorzy widzą najwyżej trzy otwarte punkty [listy kontrolnej bezpieczeństwa](/pl/docs/organization-security), każdy z przyciskiem prowadzącym do jego strony. Tę listę tworzy przeglądarka, a AI jej nie widzi.
3. **Zmień ustawienie osobiste.** Poproś o inny język portalu, ciemny lub jasny wygląd albo o włączenie lub wyłączenie powiadomień w wyskakujących okienkach. Karta pokazuje starą i nową wartość. **Zmień** ją ustawia, a **Cofnij** przywraca starą.
4. **Zaostrz zasadę.** Właściciele i administratorzy mogą wymagać od wszystkich uwierzytelniania dwuskładnikowego albo ustawić krótszy czas bezczynności. Karta najpierw mówi, kogo dotyczy zasada, a każda zmiana wymaga klucza dostępu. Zasadę można złagodzić tylko na jej własnej stronie.

Czat nie zmienia członków, ról, planów, płatności, haseł ani sejfu. Wskazuje stronę, na której robi to człowiek. Nie wpisuj na czacie haseł, kluczy ani kodów odzyskiwania, ponieważ czat jest przechowywany.

## Dostawcy AI

Lista pod adresem **/account/console/ai-providers** określa, z jakich modeli może korzystać asystent. Dostawca to profil: gotowe ustawienie (na przykład Anthropic lub własny punkt końcowy), bazowy adres URL, model, maksymalny rozmiar odpowiedzi i opcjonalny domyślny wysiłek. Klucze są zapisywane w zaszyfrowanej konfiguracji, a serwer kont przechowuje je tylko w postaci zaszyfrowanej. Na potrzeby czatu hostowana usługa poleceń otwiera w swojej pamięci operacyjnej tylko klucz używanego dostawcy ([co otwiera i na jak długo](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Przy samodzielnie hostowanej usłudze poleceń Rediacc nie może ich otworzyć.

1. Wybierz **Dodaj dostawcę**, wypełnij profil i zapisz. **Edytuj** zmienia istniejący profil, a puste pole klucza zachowuje zapisany klucz.
2. Wybierz **Testuj**. Prawdziwe wywołanie musi użyć narzędzia testowego i odpowiedzieć. Wynik pokazuje powodzenie lub niepowodzenie z powodem, status HTTP, opóźnienie i zaobserwowane możliwości (strumieniowanie, narzędzia).
3. Wybierz **Ustaw jako domyślny**, aby ustawić profil, z którym startuje asystent. **Usuń** kasuje go z konfiguracji.

Dostawcy obowiązują w obrębie jednej konfiguracji. Dostawcy organizacji dotyczą każdego zespołu, który nie ma własnych, a dostawcy zespołu mają dla niego pierwszeństwo. Właściciele i administratorzy zarządzają dostawcami organizacji, a administratorzy zespołu zarządzają dostawcami swojego zespołu. Blok zasad modeli na tej samej stronie ogranicza, których modeli mogą używać członkowie.

Z każdą wiadomością asystent wysyła modelowi język portalu i rolę osoby, która pisze. Właściciel lub administrator może włączyć, aby wysyłane były także imię i nazwisko tej osoby, nazwy jej zespołów oraz nazwa organizacji. Na początku jest to wyłączone. Do włączenia potrzebny jest klucz dostępu. Adresy e-mail nie są dodawane. Model może powtórzyć te dane w odpowiedzi, a odpowiedzi są zapisywane razem z czatem.

## Rediacc AI

Rediacc AI jest planowane dla planu Enterprise i nie jest jeszcze dostępne. Dzięki tej usłudze organizacja nie potrzebuje własnego klucza dostawcy. Model wybiera Rediacc, a za wywołania płaci się kredytami. Usługa będzie dostępna w planie Enterprise, w krajach, na które zezwala dostawca modelu.

1. Gdy usługa będzie dostępna, właściciel lub administrator otwiera **/account/ai-credits** i akceptuje w imieniu organizacji tekst dotyczący Rediacc AI. Członkowie mogą przeczytać ten tekst.
2. Zgodę można wycofać na tej samej stronie lub e-mailem na adres [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI przestaje wtedy działać dla organizacji.

Na czat odpowiada Anthropic Ireland, Limited, a Cloudflare, Inc. przekazuje go dalej. Są to podmioty podprzetwarzające Rediacc, a [Umowa powierzenia przetwarzania danych](/pl/data-processing-agreement) je wymienia. Znane sekrety są najpierw maskowane; nieznane sekrety i dane osobowe nie. Sekrety mające mniej niż sześć znaków nie zawsze są maskowane. Nie wolno korzystać z Rediacc AI w odniesieniu do szczególnych kategorii danych osobowych (na przykład danych o zdrowiu) ani informacji objętych tajemnicą zawodową. [Polityka prywatności](/pl/privacy-policy) określa, jak długo przechowywane są tekst i zapisy.

## Użycie AI i kredyty

Strona **/account/ai-credits**, widoczna jako karta AI w ustawieniach konta, pokazuje użycie modeli i saldo kredytów Rediacc AI.

1. Wybierz okres. Określa on zakres czasu dla wszystkich tabel.
2. Przeglądaj użycie według dni, modeli i członków: wywołania, nieudane wywołania oraz tokeny wejściowe, wyjściowe i z pamięci podręcznej. Właściciele i administratorzy widzą wszystkich członków, a członkowie widzą tylko własne użycie.
3. Wybierz **Eksportuj CSV**, aby pobrać dane za ten okres.

W planach obejmujących Rediacc AI pule kredytów pokazują, co przyznano, kiedy każda pula wygasa i jaki ma stan (aktywna, wygasła lub zwrócona). Niskie saldo jest oznaczane, a kredyty dodaje się przez pomoc techniczną. Strona informuje, gdy Rediacc AI jest wyłączone dla organizacji lub wstrzymane dla wszystkich. Widać tu także użycie na własnych kluczach dostawcy organizacji.

## Powiązane

- [Operacje agentowe](/pl/docs/agentic-operations)
- [Konsola internetowa](/pl/docs/web-console)
- [Magazyn konfiguracji](/pl/docs/config-storage)
