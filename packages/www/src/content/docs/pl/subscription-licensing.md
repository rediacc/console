---
title: "Subskrypcja i licencjonowanie"
description: "Jak łączą się plany, maszyny i licencje repozytoriów oraz jak sprawdzać i odświeżać licencje z CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: pl
sourceHash: "bbce4734116655b2"
---

# Subskrypcja i licencjonowanie

Od licencji zależy, ile maszyn obejmuje subskrypcja i czy repozytorium można utworzyć, powiększyć lub objąć kopią zapasową. Współpracują ze sobą trzy części. Serwer kont podpisuje licencje i śledzi użycie. `rdc` na stacji roboczej prosi o licencje i instaluje je na maszynach przez SSH. Agent Rediacc na każdej maszynie weryfikuje zainstalowaną licencję lokalnie, bez łączenia się z serwerem kont.

## Dwa rodzaje limitów

- **Licencje** obejmują maszyny: jedna licencja obejmuje do 5 maszyn jednocześnie. Nowa maszyna jest bezpłatna przez pierwsze 7 dni. Zobacz [Maszyny i klastry](/pl/docs/subscription-licensing-slots).
- **Licencje repozytoriów** to podpisane pliki, które uprawniają jedno repozytorium na jednej maszynie. Zawierają limity planu i datę wygaśnięcia. Zobacz [Czego wymaga każda operacja](/pl/docs/subscription-licensing-operations).

Limity planów pochodzą z jednej tabeli we wspólnym pakiecie, a test pilnuje, aby komórki licencji i zespołu na [stronie cennika](/pl/pricing) zgadzały się z tą samą tabelą. Enterprise sprzedaje certyfikowany partner w kraju klienta lub bezpośrednio Rediacc.

| Plan | Licencje | Maszyny | Rozmiar repozytorium (GB) | Konfiguracje miesięcznie | Użytkownicy | Repozytoria | Procesory na maszynę |
|---|---|---|---|---|---|---|---|
| Licencja Free | 1 | Dowolna liczba | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | od 1 do {{limit:PROFESSIONAL.floatingMax}} | 5 na licencję | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} na licencję | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | od 1 do {{limit:BUSINESS.floatingMax}} | 5 na licencję | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} na licencję | Bez limitu | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | od {{limit:ENTERPRISE.floatingMin}} | 5 na licencję | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} na licencję | Bez limitu | Bez limitu | Bez limitu |

Rozmiar repozytorium i liczba konfiguracji miesięcznie w planie Enterprise to wartości domyślne, które wycena Enterprise może podwyższyć. Ceny są na [stronie cennika](/pl/pricing).

## Jak licencjonowane jest polecenie dotyczące repozytorium

1. Zaloguj się poleceniem `rdc auth login`.
2. Uruchom polecenie dotyczące repozytorium, na przykład `rdc repo create` lub `rdc repo up`.
3. Jeśli brakuje wymaganej licencji lub już wygasła, `rdc` prosi serwer kont o nową.
4. `rdc` zapisuje podpisaną licencję na maszynie, która weryfikuje ją lokalnie, zanim operacja pójdzie dalej.

Pierwsza licencjonowana operacja, która nie znajdzie licencji, rozpoczyna w terminalu interaktywnym przekazanie autoryzacji: CLI wypisuje adres URL, próbuje otworzyć przeglądarkę i po zatwierdzeniu ponawia próbę raz. Środowiska nieinteraktywne nigdy nie czekają na przeglądarkę. Potrzebują zamiast tego tokenu z zakresami:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Działa również ustawienie `REDIACC_TOKEN` i `REDIACC_ACCOUNT_SERVER` w środowisku. Ogranicz zakres tokenu do operacji, których potrzebuje automatyzacja. Podział między stacją roboczą a serwerem opisuje strona [CLI i agent na serwerze](/pl/docs/cli-and-server-agent).

<a id="license-check"></a>

## Co wysyła sprawdzenie licencji

`rdc` prosi serwer kont o licencję, gdy aplikacja jest tworzona, kopiowana, przenoszona lub przywracana. Maszyna sama ją odnawia mniej więcej co 30 dni, a w przypadku kopii mniej więcej co 4 dni. Licencja bez konta odnawia się co 48 godzin. Działające aplikacje nigdy nie potrzebują tego kontaktu.

| Wysyłane | Cel | Przechowywanie |
|---|---|---|
| Kod maszyny: skrót identyfikatora sprzętowego, identyfikatora systemu i adresów kart sieciowych | Powiązanie licencji z maszyną i liczenie maszyn | 13 miesięcy od ostatniego użycia |
| Liczba procesorów | Sprawdzenie rozmiaru maszyny w planie | 400 dni |
| Identyfikatory aplikacji i jej oryginału, informacja, czy to oryginał czy kopia, oraz żądany rozmiar | Wydanie właściwej licencji | W historii licencji 13 miesięcy od ostatniej licencji aplikacji albo tak długo jak historia, jeśli dla aplikacji nie zapisano organizacji. Reszta 400 dni |
| Identyfikator aplikacji, zapisany razem z organizacją, do której należy | Przywrócenie własnych danych klienta w każdej chwili i ochrona przed nadużyciami | Tak długo, jak istnieje konto, a potem suma kontrolna identyfikatora bez konta przez 24 miesiące. Przy licencji Free identyfikator nie ma daty końcowej: jedna taka licencja na aplikację |
| Identyfikator pamięci masowej | Powiązanie z nią licencji | 400 dni |
| Dla aplikacji, które nie są jednym zaszyfrowanym dyskiem, na przykład Kubernetes: typ, rozmiar, czas zmiany i prawa dostępu pamięci masowej. W pozostałych przypadkach identyfikator zaszyfrowanego dysku | Wykrycie licencji używanej gdzie indziej | Nie jest przechowywane |
| Zalogowane konto | Ustalenie, kto prosił | 400 dni |
| Czy zadanie jest nowe, czy to przywracanie, i której aplikacji | Przywracanie nigdy nie czeka | Nie jest przechowywane |
| Czy `rdc` działa dla agenta AI | Maszyna jest zapisywana jako maszyna agenta | Tak długo jak maszyna |
| Przy odnowieniu bieżąca licencja lub jej daty | Potwierdzenie odnowienia i pominięcie tego, czego termin jeszcze nie nadszedł | Nie jest przechowywane |
| Wersja `rdc` | Odrzucanie zbyt starych wersji | Nie jest przechowywane. Przy licencji Free 3 lata, razem z akceptacją |
| Tylko dla licencji Free: akceptacja Regulaminu i oświadczenie dotyczące krajów objętych blokadą | Dowód | Akceptacja 3 lata, oświadczenie 5 lat od końca roku, w którym je złożono |

Adres IP nie jest przechowywany z licencją. Przy licencji Free jego skrót z kluczem jest przechowywany przez 72 godziny. Kraj, z którego pochodzi adres, decyduje o tym, czy można tam wydać nową licencję. Ten kraj przechowujemy tak długo jak oświadczenie. Zobacz [Kraje objęte blokadą](/pl/docs/installation#closed-countries).

Żądanie licencji nie zawiera nazw maszyn i aplikacji ani zawartości plików. Niezależnie od tego `rdc` zapisuje [dziennik aktywności](/pl/docs/account-security-activity) organizacji: nazwy maszyny i aplikacji, polecenie, jego wynik i tekst błędu, przechowywane przez trzy miesiące. Przy [własnym serwerze kont](/pl/docs/on-premise) maszyny łączą się tylko z tym serwerem.

## Jak zaczynają się, odnawiają i kończą płatne plany

Płatne plany zaczynają się od razu i są fakturowane. Termin płatności wynosi 14 dni, a konto, którego faktura pozostaje nieopłacona jeszcze około 7 dni po tym terminie, wraca do planu, który był już wcześniej opłacony, a jeśli takiego nie ma, do planu bezpłatnego. Pierwsza licencja firmy, która zamawia rok w portalu konta i nigdy nie opłaciła nam żadnej faktury, zaczyna się z wcześniejszą datą końcową, którą podaje strona zamówienia. Płatność daje jej pełny czas od pierwszego dnia. Płatne plany nie mają okresu próbnego. Certyfikowany partner Rediacc może wydać licencję testową klientowi, który poważnie rozważa Enterprise: na maksymalnie 30 dni i 10 maszyn, raz na klienta.

Plan miesięczny odnawia się fakturą. Faktura za następny miesiąc przychodzi 14 dni przed końcem opłaconego miesiąca, a termin płatności przypada na jego ostatni dzień. Właściciele i administratorzy dostają przypomnienia e-mailem. Od terminu płatności portal pokazuje im też, co pozostaje do zapłaty, dane bankowe i dzień, w którym plan by się zmienił.

Plan roczny dla firmy również odnawia się fakturą. E-mail wysłany 60 dni wcześniej podaje cenę na następny rok. Faktura przychodzi 30 dni przed końcem opłaconego roku, a termin płatności przypada na jego ostatni dzień. Plan roczny osoby prywatnej kończy się po roku: mniej więcej miesiąc wcześniej przychodzi e-mail i od tej chwili można zamówić ten sam plan ponownie bez utraty opłaconych dni.

Gdy zmienia się Regulamin, płatny plan działa dalej na zaakceptowanej wersji, aż skończy się opłacony okres. Następny okres jest fakturowany, gdy właściciel lub administrator zaakceptuje nową wersję.

Plan Free (zarejestrowane konto bez opłat) to miejsce, od którego zaczyna każde nowe konto, i plan, który pozostaje zawsze. Konto wraca do niego, gdy kończy się płatna subskrypcja, przez wypowiedzenie lub nieopłaconą fakturę. Działające repozytoria działają dalej po zakończeniu subskrypcji. Co się zatrzymuje i kiedy, opisuje strona [Czego wymaga każda operacja](/pl/docs/subscription-licensing-operations).

Kanały Edge i Stable mają to samo konto, plany i limity. Zobacz [Kanały wydań](/pl/docs/release-channels).

## Zamówienia, ceny i VAT

Strona zamówienia pyta, kto zamawia: firma, instytucja publiczna lub inna organizacja, czy osoba prywatna. Nad przyciskiem zamówienia pokazuje plan, liczbę licencji, okres rozliczeniowy, cenę, VAT oraz kiedy plan się odnawia lub kończy. Kraj rozliczeniowy decyduje o walucie: euro w Unii Europejskiej, Islandii, Liechtensteinie, Norwegii, Szwajcarii, Zjednoczonym Królestwie, Andorze, Monako, San Marino i Watykanie, a wszędzie indziej dolary amerykańskie. Gdy kraj ma więcej niż jedną walutę, wybór daje strona zamówienia i menu **Lokalizacja i język**. Cena pochodzi wtedy z listy w tej walucie, a VAT z kraju rozliczeniowego. Opłacony okres zachowuje swoją walutę. Faktury płaci się przelewem bankowym.

| Kto zamawia | Pokazywana cena | VAT na fakturze |
|---|---|---|
| Firma w innym kraju UE, numer VAT potwierdzony | Bez VAT | Brak, firma rozlicza go sama (odwrotne obciążenie) |
| Firma spoza UE | Bez VAT | Brak, chyba że prawo kraju lub stanu wymaga tam podatku; jest pokazywany przed zamówieniem |
| Każda inna firma | Bez VAT | Doliczany i pokazywany przed zamówieniem |
| Osoba prywatna w UE | Cena całkowita z VAT | Wliczony w cenę i pokazany na fakturze |
| Osoba prywatna spoza UE | Cena całkowita | Podatek tego kraju, jeśli jest należny, pokazany na fakturze |

Klienci prywatni mogą zamawiać Professional i Business, miesięcznie lub rocznie. Strona [Gdzie Rediacc jest dostępny](/pl/availability) pokazuje dla każdego kraju, co mogą zamówić firmy i klienci prywatni, oraz dlaczego czegoś jeszcze nie można. Enterprise, wyceny, kredyty AI, zasady utrzymania (Maintenance Policies) i płatne usługi są tylko dla firm i innych organizacji. [Strona cennika](/pl/pricing) pokazuje cenę całkowitą dla każdego kraju UE w opcji **Prywatnie (z VAT)**. Podane tam ceny dla firm są bez VAT.

Większa liczba licencji lub przejście z Professional na Business obowiązują od razu. Fakturowana jest tylko różnica za dni pozostałe w opłaconym okresie, a koniec okresu się nie zmienia. Jeśli ta faktura pozostanie nieopłacona, cofana jest tylko zmiana, a płatny plan trwa dalej. Przejście z rozliczenia miesięcznego na roczne rozpoczyna nowy okres, a niewykorzystane dni opłaconego miesiąca są odliczane od nowej faktury. Zmniejszenie liczby licencji jest możliwe od następnego okresu, przez pomoc techniczną.

## Wypowiedzenie i odstąpienie

Płatny plan można wypowiedzieć w każdej chwili. Działa do końca już opłaconego okresu i nie jest wystawiana kolejna faktura. Są trzy sposoby:

1. Właściciel wypowiada umowę na stronie subskrypcji w portalu (**/account/subscription**). Do ostatniego dnia można tam wycofać wypowiedzenie.
2. Strona [Wypowiedz umowy tutaj](/pl/cancel-contract) działa bez logowania. Każda strona witryny ma do niej link na dole.
3. E-mail na adres [contact@rediacc.com](mailto:contact@rediacc.com).

Portal i strona od razu potwierdzają e-mailem otrzymanie oświadczenia, z datą i godziną. Po złożeniu oświadczenia na stronie właściciel konta dostaje też e-mail z przyciskiem, który je wykonuje. Bez użycia przycisku robi to człowiek, a oświadczenie obowiązuje od chwili, w której dotarło.

Osoba prywatna może też odstąpić od zamówienia w ciągu 14 dni, bez podania przyczyny, w portalu lub na stronie [Odstąp od umowy](/pl/withdraw-contract). Zapłacone pieniądze wracają przelewem bankowym w ciągu 14 dni. Za dni korzystania płaci się tylko wtedy, gdy klient przy zamówieniu poprosił o rozpoczęcie przed upływem tych 14 dni. Konto wraca wtedy do planu, który miało przed zamówieniem. Po odstąpieniu następny plan tej samej osoby rozpoczyna się dopiero po otrzymaniu płatności.

## Sprawdzanie i odświeżanie licencji

Pokaż status subskrypcji lub status jednej maszyny:

```bash
rdc plan status
rdc plan status -m <machine>
```

Odśwież licencję jednego repozytorium na maszynie:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Odwołanie `--repo` musi dać się rozwiązać w lokalnej konfiguracji `rdc`. Repozytorium znalezione na maszynie, którego brakuje w konfiguracji, jest zgłaszane jako błąd. Szczegóły zainstalowanych licencji, w tym stan odnawiania, pokaże `rdc machine status <machine> --licenses`.

## Licencje testowe

Karta **Licencje testowe** w ustawieniach konta (**/account/eval-licenses**) pokazuje licencje testowe wydane organizacji, zwykle przez partnera Rediacc prowadzącego proof of concept. Każdy wiersz zawiera edycję, datę wydania, datę wygaśnięcia z liczbą pozostałych dni oraz status. **Pobierz** zapisuje plik licencji aktywnej licencji testowej i po wygaśnięciu jest wyłączony. Po wygaśnięciu licencja od razu przestaje działać. Powiadomienia e-mail zależą od preferencji dotyczącej wygaśnięcia licencji testowej na stronie [Powiadomienia w portalu i e-mail](/pl/docs/portal-notifications).

## Polecaj i zyskuj

Gdy program jest otwarty, klienci biznesowi znajdują w portalu **/account/refer**. Jest tam osobisty link i krótki tekst do udostępnienia. Strona podaje nagrodę, czyli kwotę odejmowaną od faktury lub dodatkowe repozytoria, a polecona osoba też może dostać nagrodę. Zasady programu mówią, kiedy przychodzi nagroda i czy istnieje limit. Nie ma nagrody za własne konta ani własną firmę klienta, ani za osobę, którą przedstawił partner Rediacc. Nową poleconą osobę może najpierw sprawdzić człowiek.

Kwota odejmowana od faktury działa na dwa sposoby. Dla poleconej osoby to rabat, który obniża cenę przed VAT. Dla klienta, który udostępnił link, to nagroda: VAT jest liczony od pełnej ceny, a nagroda jest odejmowana od sumy faktury. Faktura pokazuje ją pod sumą. Nagroda to kwota w dolarach amerykańskich. Faktura w euro pokazuje tę samą wartość w euro, po kursie z cennika w euro. Jeśli faktura jest mniejsza, reszta przepada.

Klient, który dowiedział się o Rediacc od partnera, może wpisać kod partnera na stronie subskrypcji. Pokazany tam okres liczy się od pierwszej rejestracji firmy, a nie każdego konta. To nie jest kod rabatowy.

## Powiązane

- [Maszyny i klastry](/pl/docs/subscription-licensing-slots)
- [Czego wymaga każda operacja](/pl/docs/subscription-licensing-operations)
- [Odnawianie licencji na maszynach](/pl/docs/subscription-licensing-renewal)
- [Łańcuch licencji i delegowanie](/pl/docs/license-chain)
- [Instalacja on-premise](/pl/docs/on-premise)
