---
title: "Odnawianie i audyt bez dostępu do sieci"
description: "Odnów certyfikat delegacji bez dostępu wychodzącego, wykryj współdzielone certyfikaty i skonfiguruj e-mail dla serwerów lokalnych."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: pl
sourceHash: "e0bfa479a963d287"
---

# Odnawianie i audyt bez dostępu do sieci

Instalacja on-premise bez wychodzącego dostępu HTTPS odnawia certyfikat delegacji przez podpisany plik przenoszony ręcznie.

## Odnów certyfikat offline

1. Na stronie administratora instalacji lokalnej wybierz **Download renewal request**. Plik zawiera bieżącą pozycję lokalnego łańcucha i jest podpisany przez instalację.
2. Przenieś plik na maszynę z dostępem do portalu, na nośniku USB lub zaszyfrowanym e-mailem.
3. W portalu pod adresem **/account/delegation-certs** wybierz **Upload renewal request** i wskaż plik.
4. Pobierz nowy certyfikat i przenieś go z powrotem na serwer lokalny.
5. Prześlij go na stronie administratora instalacji lokalnej.

Serwer nadrzędny odrzuca żądanie, które ma więcej niż 7 dni, zostało podpisane innym kluczem niż aktywny certyfikat albo nie ma aktywnego certyfikatu do odnowienia. Żądanie odrzucone z powodu niezgodności łańcucha oznacza wykryte rozwidlenie (poniżej). Odrzucone żądanie pozostawia obecny certyfikat bez zmian.

Instalacja wydaje licencje także wtedy, gdy plik jest w drodze. Po przesłaniu nowego certyfikatu instalacja go przyjmuje, jeśli nawiązuje do znanego punktu w lokalnym rejestrze. Certyfikat, który wyprzedza lokalny łańcuch albo jest z nim niezgodny, zostaje odrzucony z `chain-ahead` lub `chain-fork`. Nie trzeba wstrzymywać zapisów.

## Wykrywanie rozwidleń
<!-- proof: fork-at-renewal -->

Dwa serwery działające na jednym certyfikacie budują dwa różne łańcuchy. Odnowiony certyfikat wskazuje pozycję łańcucha serwera, który o niego poprosił, a serwer, którego własny łańcuch nie zgadza się z tą pozycją, odrzuca go z `chain-ahead` lub `chain-fork`. Serwer nadrzędny odrzuca odnowienie z `CHAIN_FORK_DETECTED`, gdy zgłoszona pozycja przeczy licencji, którą sam wydał dla tej subskrypcji. Nie widzi licencji wydawanych przez serwer lokalny, więc nie zauważy każdego współdzielonego certyfikatu.

## Audyt na żądanie
<!-- proof: daily-check -->

Między odnowieniami nie ma automatycznego audytu. Jeśli łańcuch budzi wątpliwości, pomoc techniczna Rediacc może porównać pozycje łańcucha od klienta z własnym zapisem. Odpowiedzią jest „poprawny” albo pierwszy numer sekwencji, w którym oba się różnią.

## Transport e-mail

Serwer lokalny wysyła e-maile dotyczące kont (linki do logowania, resetowanie hasła, powiadomienia o bezpieczeństwie) jednym z dwóch transportów, wybieranym przy starcie zmienną `EMAIL_TRANSPORT`.

| Transport | Ustawienia |
|---|---|
| `ses` (domyślny) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Działa każdy serwer SMTP, na przykład Exchange, Postfix, SendGrid lub Mailgun. Szablony są identyczne dla obu transportów.

## Powiązane

- [Certyfikaty delegacji](/pl/docs/license-chain-delegation)
- [Łańcuch licencji i delegowanie](/pl/docs/license-chain)
- [Instalacja on-premise](/pl/docs/on-premise)
