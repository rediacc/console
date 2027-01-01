---
title: Bezpieczeństwo konta i API
description: Metody logowania, tokeny API, sesje, model uprawnień i uwierzytelnianie w CLI.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: pl
sourceHash: "a28aac8898e51ee2"
---

# Bezpieczeństwo konta i API

Rediacc uwierzytelnia ludzi w portalu, skrypty i agentów za pomocą tokenów API, a CLI za pomocą logowania z kodem urządzenia. Trzy warstwy uprawnień decydują o tym, co może każde z nich.

## Metody logowania

![Przebieg uwierzytelniania](/img/account-auth-flow.svg)

- **Hasło.** Adres e-mail i hasło.
- **Link do logowania.** Link wysyłany e-mailem, bez hasła, ważny 15 minut.
- **Uwierzytelnianie dwuskładnikowe.** Aplikacja uwierzytelniająca (TOTP) z kodami zapasowymi. Gdy 2FA jest włączone, logowanie wymaga hasła lub linku do logowania oraz 6-cyfrowego kodu.
- **Połączone konta.** Konto Google, GitHub, Microsoft lub GitLab połączone w **Ustawieniach** pozwala zalogować się bez hasła. Sesja rozpoczęta w ten sposób musi potwierdzić lokalny składnik, na przykład kod z aplikacji uwierzytelniającej, zanim zmieni dane logowania. Zobacz [Logowanie jednokrotne i połączone konta](/pl/docs/single-sign-on).

Profilem, hasłem i 2FA zarządzasz na stronie [Aktywność, sesje i ustawienia](/pl/docs/account-security-activity).

Gdy po skonfigurowaniu uwierzytelniania dwuskładnikowego pojawią się kody zapasowe, przycisk **Kody zapisane** odnotowuje, że masz je w bezpiecznym miejscu. To samo robi później przycisk **Potwierdź kody zapasowe** w ustawieniach konta. Wygenerowanie nowych kodów kasuje to potwierdzenie, a wraz z nim zmienia się wiersz **Kody zapasowe są zapisane** na liście kontrolnej bezpieczeństwa. Właściciele i administratorzy organizacji widzą status uwierzytelniania dwuskładnikowego członków na stronie [Bezpieczeństwo organizacji](/pl/docs/organization-security).

## Tokeny API

Tokeny API uwierzytelniają operacje między maszynami, takie jak aktywacja licencji i sprawdzanie statusu.

![Cykl życia tokenu API](/img/account-api-token-lifecycle.svg)

1. Otwórz **Tokeny** w portalu i wybierz **+ Utwórz token**.
2. Wybierz zakresy i, opcjonalnie, zespół.
3. Skopiuj token. Jego wartość jest pokazywana tylko raz.

Token jest powiązany z adresem IP pierwszego żądania, można go ograniczyć do jednego zespołu i zostaje unieważniony, gdy jego twórca opuszcza organizację.

### Gdy zmienia się adres IP

Token jest odrzucany z każdego adresu innego niż jego własny, na przykład po przydzieleniu nowego adresu przez dostawcę internetu.

- **Terminal interaktywny z włączonym 2FA.** CLI prosi o 6-cyfrowy kod, przenosi token na nowy adres i powtarza polecenie. Kody zapasowe nie są przyjmowane przy przenoszeniu.
- **Skrypty i CI.** Polecenie kończy się błędem i podaje dwa rozwiązania: uruchom raz dowolne polecenie `rdc` w terminalu interaktywnym, na przykład `rdc auth status`, i wpisz kod, albo uruchom `rdc auth login`.
- **2FA wyłączone.** Tokenu nie można przenieść. `rdc auth login` wydaje nowy.
- **Błędne kody.** 5 błędnych kodów w ciągu 15 minut blokuje przenoszenie, najpierw na 5 minut, a potem za każdym razem dwa razy dłużej, maksymalnie na 1 godzinę. Po 4 blokadach tokenu nie można przenieść aż do następnego `rdc auth login`.

Każde przeniesienie pojawia się w dzienniku aktywności portalu ze starym i nowym adresem.

## Logowanie w CLI

```bash
rdc auth login
```

Polecenie wyświetla kod i adres, na przykład `/account/authorize`. Gdy zatwierdzisz kod w przeglądarce, logowanie jest gotowe. Działa to także na maszynach bez interfejsu graficznego. W automatyzacji przekaż token przez `rdc auth login --token -` albo ustaw `REDIACC_TOKEN`.

[Magazyn konfiguracji](/pl/docs/config-storage) używa osobnego zatwierdzenia, które jest powiązane z zalogowanym kontem i wygasa po 10 minutach. [Model bezpieczeństwa](/pl/docs/security-model) wyjaśnia, kto co widzi.

## Sesje

| Sesja | Czas życia | Odnawianie |
|---|---|---|
| Dostępowa | 15 minut | Automatycznie przez sesję odświeżania |
| Odświeżania | 7 dni | Wymieniana przy każdym użyciu |
| Z podwyższonymi uprawnieniami | 10 minut | Wymaga ponownego uwierzytelnienia |

Sesje z podwyższonymi uprawnieniami chronią wrażliwe działania: zmianę hasła i adresu e-mail, konfigurację 2FA, przekazanie własności i destrukcyjne działania administratora.

## Warstwy uprawnień

![Przebieg sprawdzania uprawnień](/img/account-permission-flow.svg)

1. **Rola systemowa.** Dostęp do administracji systemem.
2. **Rola w organizacji.** Właściciel, administrator lub członek.
3. **Rola w zespole.** Administrator zespołu lub członek. Właściciele i administratorzy organizacji pomijają sprawdzanie zespołu.

Żądanie dotyczące zasobu zespołu musi przejść przez każdą warstwę, która ma zastosowanie.

## Agenci AI

`rdc` rozpoznaje każde wywołanie jako pochodzące od człowieka lub agenta na podstawie sygnałów ze środowiska i hierarchii procesów. Agenci dostają ograniczony zestaw uprawnień, a każda decyzja trafia do lokalnego dziennika audytu CLI, czyli pliku na maszynie, na której działa `rdc`. Sprawdź dziennik poleceniem `rdc config audit verify`. Pełna macierz znajduje się w [Bezpieczeństwie i zabezpieczeniach agentów AI](/pl/docs/ai-agents-safety).

## Powiązane

- [Zarządzanie kontem](/pl/docs/account-management)
- [Aktywność, sesje i ustawienia](/pl/docs/account-security-activity)
- [Logowanie jednokrotne i połączone konta](/pl/docs/single-sign-on)
- [Model bezpieczeństwa](/pl/docs/security-model)
- [Kanały wydań](/pl/docs/release-channels)
