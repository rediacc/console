---
title: Logowanie jednokrotne i połączone konta
description: Loguj się przez Google, GitHub, Microsoft lub GitLab, połącz te konta z jednym kontem Rediacc i zobacz, jak sesje są przypisane do jednej organizacji.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: pl
sourceHash: "8e3fac202dd4dc98"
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
- Wybranie innej organizacji w menu obszaru roboczego w portalu otwiera nową sesję przypisaną do wybranej organizacji i kończy starą. W sesji z konta zewnętrznego nie można się przełączyć, a organizacja wymagająca własnego logowania odpowiada 403 `SSO_REQUIRED` ze swoim adresem URL logowania.
- Sesja unieważniona przez serwer otrzymuje 401 `SESSION_REBIND`. Sesje utworzone, zanim istniało to przypisanie, muszą zalogować się jeszcze raz.

CLI zamienia te odpowiedzi w zrozumiałe komunikaty. Po takim komunikacie zaloguj się ponownie poleceniem `rdc auth login` albo przez adres URL logowania z komunikatu i powtórz polecenie.
