---
title: Logowanie jednokrotne i połączone konta
description: "Logowanie przez Google, GitHub, Microsoft lub GitLab, przez własnego dostawcę OpenID Connect organizacji albo przez SAML lub LDAP na własnym serwerze. Omawia też połączone konta i to, jak sesje pozostają przypisane do jednej organizacji."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: pl
sourceHash: "df304669e9657c77"
---

# Logowanie jednokrotne i połączone konta

Logowanie przez konto w serwisie zewnętrznym pozwala wejść do portalu istniejącym kontem Google, GitHub, Microsoft lub GitLab. Jest dostępne w każdym planie. Dostawca pojawia się na stronie logowania tylko wtedy, gdy serwer ma go skonfigurowanego.

## Logowanie przez konto zewnętrzne

1. Na stronie logowania wybierz **Kontynuuj przez** wybranego dostawcę.
2. Dostawca prosi o zgodę i odsyła z powrotem do Rediacc.
3. Krótka strona potwierdzenia **/account/sso/continue** kończy logowanie.

Każdy dostawca musi poręczyć za adres e-mail, a konto u dostawcy, które tego nie może, jest odrzucane:

- **Google.** E-mail musi być zweryfikowany.
- **GitHub.** Konto wymaga zweryfikowanego głównego adresu e-mail i musi mieć co najmniej 7 dni.
- **Microsoft.** Przyjmowane są konta osobiste i służbowe. Konto jest rozpoznawane po identyfikatorze dzierżawy (tenant) i identyfikatorze obiektu, więc ta sama osoba w dwóch dzierżawach liczy się jako dwa konta.
- **GitLab.** E-mail musi być potwierdzony na gitlab.com.

Konto jest rozpoznawane po stałym identyfikatorze od dostawcy, nigdy po adresie e-mail, więc zmiana e-maila u dostawcy nie zmienia tego, które konto Rediacc się otworzy.

## Łączenie z istniejącym kontem

Gdy e-mail od dostawcy pasuje do istniejącego konta Rediacc, nic nie łączy się automatycznie. Połączenie następuje dopiero po spełnieniu jednego z tych warunków:

- Przeglądarka ma już otwartą sesję tego konta.
- Wpisano 6-cyfrowy kod wysłany na adres e-mail konta.

Dla adresu e-mail bez konta tworzone jest nowe konto tam, gdzie rejestracja jest otwarta, a adres jest oznaczony jako potwierdzony. Konto nie jest tworzone z [kraju objętego blokadą](/pl/docs/installation#closed-countries). W kraju, w którym konto może służyć tylko do pracy, logowanie kontem zewnętrznym nie tworzy konta: pierwsza rejestracja wymaga adresu e-mail i potwierdzenia, że konto będzie służyć do pracy. Na instancji w trybie firmowym rejestracja jest zamknięta, a logowanie przez konta zewnętrzne pozostaje wyłączone, dopóki właściciel go nie włączy.

**Ustawienia** pokazują listę połączonych kont. Odłączenie kończy każdą sesję zalogowaną przez tego dostawcę. Jedynego pozostałego sposobu logowania nie można odłączyć, więc najpierw potrzebne jest hasło lub inny dostawca.

## Blokada danych logowania

Sesja rozpoczęta kontem zewnętrznym nie jest sesją opartą na danych logowania Rediacc. Żądanie zmiany hasła, rejestracji klucza dostępu, włączenia lub wyłączenia uwierzytelniania dwuskładnikowego, zmiany adresu e-mail, użycia materiałów odzyskiwania lub odłączenia konta jest odrzucane z kodem 403 `LOCAL_FACTOR_REQUIRED`, dopóki sesja nie potwierdzi lokalnego składnika. Świeży kod z aplikacji uwierzytelniającej lub sprawdzenie klucza dostępu w tej samej sesji zdejmuje blokadę na 10 minut. Link do logowania ani hasło się nie liczą, a potwierdzenie z innej sesji niczego nie odblokowuje.

Sesje z kont zewnętrznych kończą się też 12 godzin po zalogowaniu, niezależnie od aktywności.

## Sesje przypisane do organizacji

Każda sesja należy do jednej organizacji, wybranej przy logowaniu. Gdy organizacji jest kilka i żadna nie została wskazana, sesja jest przypisywana do ostatnio używanej.

- Żądanie wskazujące inną organizację otrzymuje 403 `ORG_SESSION_MISMATCH`, a portal blokuje każdy odblokowany magazyn konfiguracji.
- Wybranie innej organizacji w menu obszaru roboczego w portalu otwiera nową sesję przypisaną do wybranej organizacji i kończy starą. Sesja rozpoczęta z konta społecznościowego przełącza się w ten sam sposób. W sesji z logowania jednokrotnego (SSO) organizacji nie można się przełączyć, a organizacja wymagająca własnego logowania odpowiada 403 `SSO_REQUIRED` ze swoim adresem URL logowania.
- Sesja unieważniona przez serwer otrzymuje 401 `SESSION_REBIND`. Sesje utworzone, zanim istniało to przypisanie, muszą zalogować się jeszcze raz.

CLI zamienia te odpowiedzi w zrozumiałe komunikaty. Po takim komunikacie zaloguj się ponownie poleceniem `rdc auth login` albo przez adres URL logowania z komunikatu i powtórz polecenie.

## Logowanie jednokrotne organizacji

W chmurze Rediacc organizacja może logować swoich użytkowników przez własnego dostawcę OpenID Connect. Logowanie jednokrotne jest częścią planów od Professional wzwyż.

1. Właściciel lub administrator otwiera w portalu stronę **Logowanie jednokrotne** i wpisuje wystawcę, identyfikator klienta oraz tajny klucz klienta otrzymane od dostawcy.
2. Nazwa w adresie logowania na tej samej stronie ustala adres, pod którym użytkownicy się logują, `/account/login/<name>`.

Na tej stronie weryfikuje się też domeny organizacji za pomocą rekordu TXT. SCIM, w planach od Business wzwyż, pozwala dostawcy tożsamości dodawać i usuwać członków. Jego tokeny tworzy się przez API, ponieważ portal nie ma jeszcze dla nich strony.

## SAML i LDAP na samodzielnie hostowanym serwerze

[Samodzielnie hostowany serwer](/pl/docs/on-premise) może logować użytkowników przez firmowego dostawcę SAML lub katalog LDAP. Chmura Rediacc nie oferuje żadnej z tych metod, a samodzielnie hostowany serwer nie oferuje logowania przez konto zewnętrzne. Logowanie jednokrotne jest częścią planów od Professional wzwyż.

Serwer odczytuje ustawienia obu metod ze zmiennych środowiskowych. Jeśli ustawiono tylko część wymaganych zmiennych, serwer się nie uruchamia, a log podaje, czego brakuje. Plik compose z `rdc server install` nie przekazuje tych zmiennych dalej, więc każdą używaną dodaje się do listy `environment` jego usługi `web`.

**SAML** wymaga `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` i `PUBLIC_SITE_URL`. Strona logowania pokazuje wtedy przycisk, który prowadzi do dostawcy. U dostawcy ustawia się te wartości:

| Ustawienie u dostawcy | Wartość |
|---|---|
| Identyfikator encji (audience) | `https://<server>/account/api/v1/auth/saml` |
| Adres odpowiedzi (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Podpis | Podpisana jest asercja, a nie tylko odpowiedź |
| Name ID | Trwały (persistent). Adres e-mail lub identyfikator tymczasowy (transient) jest odrzucany. |
| Atrybut | Adres e-mail, jako `email` lub `mail` |

**LDAP** wymaga `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` i `LDAP_BASE_DN`. Połączenie jest zawsze szyfrowane: `ldaps://` albo `ldap://` z `LDAP_START_TLS=true`. `LDAP_CA_CERT` wskazuje prywatny urząd certyfikacji, a `LDAP_USER_FILTER` zastępuje filtr wyszukiwania. Musi on zawierać `{username}`, w przeciwnym razie serwer się nie uruchamia. Logowanie to żądanie `POST /account/api/v1/auth/ldap/login` z `username` i `password`. Strona logowania nie ma do tego formularza.

Zasady są takie same dla obu metod:

- Logować się mogą tylko członkowie organizacji serwera, więc nową osobę najpierw trzeba zaprosić.
- Pierwsze logowanie dopasowuje adres e-mail od dostawcy lub z katalogu do członka. Użytkownicy nie mogą mieć możliwości samodzielnej zmiany tego adresu po stronie dostawcy ani w katalogu.
- Kolejne logowania opierają się na stałym identyfikatorze, więc nowe imię i nazwisko lub adres e-mail niczego nie zmieniają.
- Sesja kończy się 12 godzin po zalogowaniu i obowiązuje [blokada danych logowania](/pl/docs/single-sign-on#the-credential-lock).

## Tożsamości należą do jednego serwera

Samodzielnie hostowany serwer nadaje sobie identyfikator przy pierwszym logowaniu przez SAML lub LDAP i każda tożsamość tam połączona go zawiera. Tożsamość z chmury Rediacc nigdy nikogo nie zaloguje na samodzielnie hostowanym serwerze, i odwrotnie, nawet jeśli oba korzystają z tego samego dostawcy tożsamości. Osoba korzystająca z obu ma dwa osobne konta.
