---
title: "Bezpieczeństwo organizacji"
description: "Zobacz, którzy członkowie mają uwierzytelnianie dwuskładnikowe, wymagaj go w całej organizacji i przywróć dostęp zawieszonemu członkowi."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: pl
sourceHash: "72a446ccf3fef951"
---

# Bezpieczeństwo organizacji

Strona Bezpieczeństwo organizacji w portalu ustawia zabezpieczenia, które obowiązują każdego członka organizacji. Ta strona pomocy opisuje stan uwierzytelniania dwuskładnikowego członków, wymóg dwuskładnikowy dla całej organizacji, limity sesji portalu, tokenów, dostępów agenta i okien pracy bez nadzoru, domeny zaproszeń, obowiązkowe maile o bezpieczeństwie, trzy poziomy bezpieczeństwa, listę kontrolną, wstrzymane zmiany i eksport zgodności.

## Stan uwierzytelniania dwuskładnikowego członków
<!-- proof: member-two-factor -->

Właściciele i administratorzy widzą na stronie Członkowie kolumnę 2FA. Przy każdym członku jest TOTP, Klucz dostępu lub Brak, a filtr Bez 2FA pokazuje tylko członków, którzy nie mają żadnej z tych metod. Członek, który nie jest właścicielem ani administratorem, nie widzi kolumny, a zapytanie o członków pomija to pole.

Klucz dostępu powiązany z dowolną tożsamością konfiguracji członka liczy się jako drugi składnik, tak samo jak aplikacja uwierzytelniająca.

## Kody zapasowe
<!-- proof: member-two-factor -->

Gdy po konfiguracji uwierzytelniania dwuskładnikowego pojawią się kody zapasowe, przycisk **Kody zapisane** odnotowuje, że członek je zachował. Potwierdzenie jest kasowane po wygenerowaniu nowych kodów. Lista kontrolna bezpieczeństwa ma wiersz Kody zapasowe są zapisane, który zależy od tego potwierdzenia. Zobacz [Bezpieczeństwo konta i API](/pl/docs/account-security).

## Wymagaj uwierzytelniania dwuskładnikowego
<!-- proof: require-route -->

Właściciel lub administrator włącza opcję Wymagaj uwierzytelniania dwuskładnikowego na stronie Bezpieczeństwo organizacji, albo potwierdza to kluczem dostępu na karcie w [czacie z asystentem](/pl/docs/ai-console#portal-settings-in-the-chat). Zmiana wymaga trzech rzeczy:

- Osoba wprowadzająca zmianę ma włączone uwierzytelnianie dwuskładnikowe. Bez niego żądanie jest odrzucane.
- Sesja z podwyższonymi uprawnieniami.
- Okres karencji od 1 do 30 dni, domyślnie 14. Późniejsza zmiana tego okresu nie przesuwa już biegnącego terminu.

Włączenie ustawia termin na chwilę włączenia plus okres karencji, a strona pokazuje tę datę przed potwierdzeniem zmiany. W organizacji, która nigdy nie zmieniała tego ustawienia, wymóg jest wyłączony.

Każda zmiana zapisuje zdarzenie `org.security.setting_changed` ze starą i nową wartością. Włączenie wymogu lub skrócenie okresu działa od razu. Wyłączenie lub wydłużenie okresu rozluźnia zabezpieczenia organizacji, więc zmiana jest wstrzymywana do zatwierdzenia (zobacz [Wstrzymane zmiany](#held-changes)).

## Okres karencji i zawieszenie
<!-- proof: grace-state -->

Gdy wymóg jest włączony, każdy członek jest w jednym z trzech stanów:

| Stan | Znaczenie |
|---|---|
| Spełnia wymóg | Ma TOTP lub klucz dostępu albo jest właścicielem. |
| Okres karencji | Nie ma żadnego z nich, a termin jeszcze nie minął. |
| Zawieszony | Nie ma żadnego z nich, a termin minął. |

Członek, który dołącza po włączeniu wymogu, dostaje pełny okres karencji od dnia dołączenia. Właściciele nigdy nie są zawieszani.

Zawieszenie dotyczy tylko tej jednej organizacji. Członkostwo, zespoły i dane zostają, a ta sama osoba zachowuje pełny dostęp w organizacjach, które nie wymagają uwierzytelniania dwuskładnikowego. Zawieszony członek otrzymuje odmowę `ORG_TWO_FACTOR_REQUIRED` przy każdym żądaniu dotyczącym organizacji: strony portalu, konfiguracje, tokeny API i dostępy agenta. Nadal może się logować, korzystać z ustawień konta, skonfigurować uwierzytelnianie dwuskładnikowe, zobaczyć listę organizacji, przełączyć organizację i ją opuścić.

W portalu zawieszony członek widzi ekran konfiguracji z odnośnikiem do ustawień konta. W CLI polecenie zatrzymuje się i wypisuje wiersz z nazwą organizacji i adresem URL konfiguracji.

## E-maile z przypomnieniami
<!-- proof: reminder-stage -->

Członkowie bez uwierzytelniania dwuskładnikowego dostają e-mail po włączeniu wymogu i ponownie 7, 3 i 1 dzień przed terminem. Przy okresie karencji 7 dni lub krótszym pomijane są e-mail przy włączeniu i przypomnienia, które wypadałyby przed nim. Pierwszy e-mail to wtedy ten dla przedziału, w którym następuje włączenie: przypomnienie 7-dniowe przy okresie od 4 do 7 dni, 3-dniowe przy okresie 2 do 3 dni i 1-dniowe przy okresie 1 dnia. Po terminie wysyłane jest jedno powiadomienie o zawieszeniu. Właściciele i administratorzy dostają w terminie jedno zestawienie z listą zawieszonych członków. Każdy e-mail jest wysyłany raz.

## Przywracanie dostępu
<!-- proof: enforce-suspension -->

Zawieszony członek włącza TOTP lub dodaje klucz dostępu w ustawieniach konta. Dostęp wraca przy następnym żądaniu, bez ponownego logowania. W tej samej chwili znów działają jego tokeny i dostępy agenta.

Właściciel organizacji, która wymaga uwierzytelniania dwuskładnikowego, nie może wyłączyć własnego. Najpierw wyłącz wymóg.

Wyłączenie wymogu kasuje termin.

## Limity sesji
<!-- proof: session-policy, session-expiry -->

Karta Limity sesji portalu ogranicza czas życia sesji w portalu:

- **Limit bezczynności.** Od 15 do 10 080 minut bez naciśnięcia klawisza i ruchu wskaźnika. Odpytywanie w tle w otwartej karcie nie liczy się jako aktywność.
- **Czas trwania sesji.** Od 1 do 8760 godzin od zalogowania, niezależnie od aktywności.

Oba limity są domyślnie wyłączone, a puste pole wyłącza limit. Członka kilku organizacji obowiązuje najostrzejszy limit ze wszystkich.

Portal odnawia swoją sesję w odstępach najwyżej 15 minut, a każde odnowienie sprawdza oba limity. Sesja po przekroczeniu limitu kończy się, strona logowania podaje powód (bezczynność lub czas trwania) i zapisywane jest zdarzenie `auth.session.expired`. Logowania w CLI to tokeny API, więc obowiązuje je poniższy limit tokenów.

## Limity tokenów, dostępów i pracy bez nadzoru
<!-- proof: token-floor, token-shorten, grant-shorten, unattended-floor -->

Karta Limity tokenów, dostępów i pracy bez nadzoru ustala, jak długo najdłużej może działać każde poświadczenie w organizacji:

| Limit | Zakres | Domyślnie |
|---|---|---|
| Maksymalna ważność tokenu API | od 1 do 365 dni | 365 dni |
| Każdy token API musi mieć datę wygaśnięcia | włączone lub wyłączone | wyłączone |
| Maksymalny czas dostępu agenta | od 1 do 30 dni | 30 dni |
| Maksymalne okno pracy bez nadzoru | od 0 do 24 godzin, 0 to wyłączone | 24 godziny |

Żądanie ponad limit jest odrzucane z `ORG_TTL_FLOOR`, który podaje maksimum: token API o zbyt długiej ważności, token bez daty wygaśnięcia, gdy jest ona wymagana, zbyt długi dostęp agenta albo okno pracy bez nadzoru dłuższe niż maksimum. Nowy dostęp agenta trwa 7 dni albo maksimum, jeśli jest ono krótsze. Maksimum 0 godzin odrzuca każde okno pracy bez nadzoru. Token logowania CLI wygasa najpóźniej z upływem maksymalnej ważności tokenu API.

Obniżenie limitu skraca też to, co już wydano. Każdy dłuższy token API i dostęp agenta wygasa po nowym maksimum liczonym od teraz, a otwarte okno pracy bez nadzoru kończy się po nowym maksimum liczonym od jego początku. Wymaganie daty wygaśnięcia nadaje każdemu tokenowi bez niej koniec po maksimum liczonym od teraz. Nic nigdy nie jest wydłużane.

## Domeny zaproszeń
<!-- proof: invite-domains -->

Karta Domeny zaproszeń ogranicza, kto może dołączyć. Gdy lista jest ustawiona, odrzucane jest zaproszenie na adres spoza niej, a także przyjęcie zaproszenia z takim adresem, w obu przypadkach z `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` dopuszcza tylko adresy w domenie example.com.
- `*.example.com` dopuszcza subdomeny takie jak `eu.example.com`, ale nie samą domenę example.com ani podobnie wyglądającą, taką jak `example.com.evil.io`.
- Porównanie nie rozróżnia wielkości liter.

Pusta lista dopuszcza każdą domenę i tak jest domyślnie. Obecni członkowie spoza listy pozostają członkami, a zaproszenia partnerskie nie są sprawdzane.

## Obowiązkowe maile o bezpieczeństwie
<!-- proof: mandatory-mails -->

Pięć maili o bezpieczeństwie jest dla każdego użytkownika opcjonalnych: logowanie z nowego urządzenia, zatwierdzony kod urządzenia, utworzony token API, blokada po nieudanych logowaniach i unieważniona sesja. Organizacja może uczynić każdy z nich obowiązkowym. Członek, który z niego zrezygnował, nadal dostaje e-mail obowiązkowy, a strona Ustawienia powiadomień pokazuje jego przełącznik zablokowany, z nazwą organizacji, która go wymaga. Użytkownik bez takiej organizacji zachowuje własny wybór.

## Poziomy bezpieczeństwa
<!-- proof: levels-registry -->

Karta Poziom bezpieczeństwa oferuje trzy gotowe zestawy. Standardowy to stan organizacji, zanim cokolwiek zmieni, z wyjątkiem okresu karencji 2FA, który zaczyna się od 14 dni. Wzmocniony i Ścisły ustawiają ostrzejsze minimum dla poniższych ustawień. Wartości są zapisane tak, jak w eksporcie zgodności: `off` to brak limitu, `none` to pusta lista, a `≤ 60` to górna granica w minutach.

| Ustawienie | Klucz w eksporcie | Standardowy | Wzmocniony | Ścisły |
|---|---|---|---|---|
| Wymagaj 2FA | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Okres karencji 2FA (dni) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Limit bezczynności sesji (minuty) | `session.idleMinutes` | `off` | `720` | `60` |
| Czas trwania sesji (godziny) | `session.absoluteHours` | `off` | `168` | `24` |
| Maksymalna ważność tokenu API (dni) | `token.apiMaxDays` | `365` | `90` | `30` |
| Tokeny API muszą wygasać | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Maksymalny czas dostępu agenta (dni) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Maksymalne okno pracy bez nadzoru (godziny) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Obowiązkowe maile o bezpieczeństwie | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Maksymalny czas do blokady bezczynnego magazynu (minuty) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Maksymalne okno zatwierdzania (minuty) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Niebezpieczne zezwolenie | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Ponowne zaproszenie po zmianie klucza | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minimalna metoda dodatkowego potwierdzenia | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Wyłączone tryby AI | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Horyzont przepustki SSH (dni) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Przejęcie repozytorium przez inną organizację | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Ustawienie przejęcia repozytorium określa, jak inna płatna organizacja może przejąć repozytorium powiązane z tą organizacją: po okazaniu dowodu posiadania klucza repozytorium i następnie z 7 lub 30 dniami na sprzeciw albo tylko za zgodą właściciela lub pomocy technicznej. Przejęcie na podstawie takiego dowodu nie jest jeszcze dostępne, więc obecnie na każdym poziomie przeniesienie wymaga tej zgody.

Poziomy Wzmocniony i Ścisły czynią też niektóre maile o bezpieczeństwie obowiązkowymi. Ustawienia magazynu konfiguracji dotyczą tylko organizacji, która go ma. Gotowy zestaw nigdy nie dotyka zabezpieczeń z listy kontrolnej, takich jak wymóg klucza dostępu czy kontakt ds. bezpieczeństwa.

## Niestandardowy i Spełnia
<!-- proof: posture -->

Karta pokazuje obecną etykietę i to, co spełnia organizacja. Spełnia oznacza najwyższy poziom, którego każde minimum spełniają obecne wartości. Etykietą jest zastosowany poziom, dopóki każde jego minimum jest spełnione. Zmiana ustawienia na wartość luźniejszą niż minimum zastosowanego poziomu zmienia etykietę na Niestandardowy, a zaostrzenie ustawienia ponad poziom zachowuje etykietę. Przy etykiecie Niestandardowy każde ustawienie można zmieniać osobno.

Organizacja, która nigdy nie zastosowała poziomu, jest jednorazowo oznaczana poziomem, który spełnia. Nic z jej ustawień się nie zmienia.

## Podgląd i zastosowanie
<!-- proof: plan-level, level-apply -->

Wybór poziomu pokazuje podgląd, zanim cokolwiek się zmieni: każde zmieniające się ustawienie ze starą i nową wartością oraz skutki:

- członkowie bez uwierzytelniania dwuskładnikowego i okres karencji, który dostaną;
- sesje, które zakończą się przy następnym odnowieniu, i ich właściciele;
- tokeny API i dostępy agenta, które zostaną skrócone, oraz okna pracy bez nadzoru, które się zakończą;
- członkowie, których wyłączone e-maile staną się obowiązkowe;
- wybrane przez członków czasy blokady bezczynności, które zostaną przycięte.

Potwierdzenie stosuje dokładnie pokazany plan i wymaga sesji z podwyższonymi uprawnieniami. Jeśli od podglądu zmieniła się jakaś wartość, zastosowanie jest odrzucane z `LEVEL_PREVIEW_STALE` i potrzebny jest nowy podgląd. Każde ustawienie, które plan zaostrza, działa od razu. Ustawienia rozluźniane czekają razem jako jedna wstrzymana zmiana. Minimalna metoda dodatkowego potwierdzenia i lista trybów AI należą do zapieczętowanych zasad konfiguracji, których serwer nie może zapisać, więc po zastosowaniu pozostają w oczekiwaniu, dopóki nie zostaną zapisane z odblokowanego magazynu konfiguracji. Poziom jest zapisywany dopiero wtedy, gdy zastosowano go w całości: dopóki jakiś krok oczekuje lub zmiana jest wstrzymana, etykieta nadal odpowiada poziomowi zapisanemu wcześniej (zobacz [Niestandardowy i Spełnia](#custom-and-meets)), a gdy ta część zacznie działać, ponowne zastosowanie poziomu go zapisze.

## Lista kontrolna bezpieczeństwa
<!-- proof: checklist -->

Karta Lista kontrolna bezpieczeństwa wymienia zabezpieczenia, których żaden gotowy zestaw nie ustawia, każde ze stanem i, dopóki jest otwarte, z odnośnikiem do naprawy:

- wymagany klucz dostępu do odblokowania magazynu konfiguracji;
- osobny klucz zatwierdzający;
- izolacja zespołów i jej egzekwowanie na maszynie;
- kontakt ds. bezpieczeństwa;
- odzyskiwanie właściciela: drugi właściciel lub administrator albo miejsce w zestawie odzyskiwania należące do właściciela;
- kody zapasowe zapisane przez właściciela i każdego administratora, który używa aplikacji uwierzytelniającej;
- uwierzytelnianie dwuskładnikowe u każdego właściciela i administratora;
- ustawione domeny zaproszeń.

Wiersz ma stan: gotowe, do zrobienia, jeszcze niedostępne (zabezpieczenie, którego Rediacc na razie nie oferuje, takie jak lista dozwolonych adresów IP lub eksport audytu) albo nie dotyczy (wiersz magazynu konfiguracji w organizacji, która go nie ma, lub izolacja zespołów w organizacji, która nigdy na nią nie przeszła, ponieważ przejście nie jest dostępne w tej wersji). [Logowanie jednokrotne](/pl/docs/single-sign-on), SCIM i zweryfikowane domeny są opcjonalne: każda z tych pozycji jest gotowa, gdy jest używana, wcześniej nie dotyczy i nie zmienia wyniku. Wynik to suma wag spełnionych pozycji podzielona przez sumę wag pozycji, które mają zastosowanie, w skali do 100, obejmująca wiersze i każde ustawienie poziomu. Ustawienie poziomu liczy się jako spełnione przy minimum poziomu Wzmocniony lub ostrzejszym.

## Wstrzymane zmiany
<!-- proof: governance -->

Zmiana rozluźniająca ustawienie poziomu nie działa od razu, niezależnie od strony, z której pochodzi: ustawienia organizacji, ustawienia sesji, zatwierdzania i przepustki SSH magazynu konfiguracji, Niebezpieczne zezwolenie, przełącznik ponownego zapraszania, zapis zasad lub zastosowanie poziomu. W ten sam sposób wstrzymywane są dwa rodzaje ustawień bez poziomu: przełącznik przeciw usuwaniu przez połączone AI oraz ograniczenia tego, kto może dotrzeć do aplikacji. Odpowiedzią jest HTTP 202 z niezmienionymi wartościami, a karta Oczekujące zmiany zabezpieczeń wymienia tę zmianę.

- Drugi właściciel lub administrator, inny niż autor propozycji, zatwierdza ją z uwierzytelnianiem dwuskładnikowym i sesją z podwyższonymi uprawnieniami, i zmiana działa od razu.
- W organizacji bez drugiego właściciela lub administratora zmiana wchodzi w życie po 24 godzinach, chyba że właściciel lub administrator wcześniej ją anuluje.
- Wstrzymana zmiana wygasa po 7 dniach i nic nie zmienia.

Zaostrzenie działa od razu. Wymóg klucza dostępu, osobny klucz zatwierdzający i domeny zaproszeń działają od razu w obu kierunkach. Zaproponowanie jakiejkolwiek zmiany wymaga własnego uwierzytelniania dwuskładnikowego osoby proponującej.

## Alerty o odchyleniach
<!-- proof: drift -->

Gdy rozluźnienie wchodzi w życie albo etykieta zmienia się na Niestandardowy, zdarzenie `org.security.posture_drift` zapisuje starą i nową etykietę, ustawienia, autora i zatwierdzającego. Każdy właściciel dostaje powiadomienie, a każdy właściciel i kontakt ds. bezpieczeństwa dostają e-mail. Alert jest obowiązkowy: żadne ustawienie powiadomień go nie wyłącza.

## Eksport zgodności
<!-- proof: export -->

Karta Eksport zgodności pozwala właścicielom i administratorom pobrać plik JSON lub CSV: po jednym wierszu na ustawienie z jego obecną wartością, wartością na każdym poziomie, etykietą i tym, co spełnia organizacja, kontrolami SOC 2 i ISO 27001 oraz ostatnią zmianą z jej autorem i zatwierdzającym, a potem wiersze listy kontrolnej i wynik. Każde pobranie zapisuje zdarzenie `org.security.exported`. Strony [SOC 2](/pl/docs/legal-soc2) i [ISO 27001](/pl/docs/legal-iso27001) przypisują każdy klucz eksportu do jego kontroli.
