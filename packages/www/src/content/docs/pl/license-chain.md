---
title: "Łańcuch licencji i delegowanie"
description: "Jak Rediacc sprawia, że manipulacje przy wydawaniu licencji są wykrywalne, i jak działa delegowane podpisywanie we wdrożeniach on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: pl
sourceHash: "b022967ff67ec012"
---

# Łańcuch licencji i delegowanie

Każda licencja wydana przez serwer kont trafia do rejestru, do którego można tylko dopisywać, a każdy wpis jest kryptograficznie powiązany z poprzednim. Manipulacje, ponowne użycie starych licencji i udostępnianie licencji można wykryć na samej maszynie. Wdrożenia on-premise rozszerzają to o certyfikat delegacji, który pozwala lokalnemu serwerowi podpisywać licencje w granicach subskrypcji.

## Przed czym chroni łańcuch

- **Pominięte lub przestawione wpisy.** Numery kolejne w każdej subskrypcji tylko rosną.
- **Zmieniona historia.** Każdy wpis jest związany ze wszystkimi wcześniejszymi, więc zmiana dawnej licencji unieważnia wszystkie następne.
- **Cofnięcie serwera.** Agent Rediacc na każdym serwerze pamięta najwyższy numer, jaki widział dla każdego repozytorium, więc serwer, który cofnął się w czasie, jest odrzucany.

Maszyna odrzuca licencję, która nie przejdzie któregokolwiek z tych sprawdzeń, i podaje powód. Ponowna weryfikacja już zainstalowanej licencji jest akceptowana, więc repozytoria za każdym razem uruchamiają się normalnie.

## Co sprawdza maszyna

| Sprawdzenie | Niepowodzenie oznacza |
|---|---|
| Podpis jest prawidłowy | Licencję sfałszowano lub zmieniono |
| Numer kolejny nie jest niższy niż ostatnio widziany | Serwer cofnął łańcuch |
| Powtórzony numer kolejny ma ten sam skrót łańcucha | Rozwidlony łańcuch użył numeru drugi raz |
| Skrót łańcucha zgadza się z treścią licencji | Zmieniono wpis łańcucha |

Zapisany stan łańcucha odczytują lub przesuwają naprzód tylko operacje weryfikujące na pełnym poziomie. Uruchomienie repozytorium nigdy go nie zmienia. Zobacz [Czego wymaga każda operacja](/pl/docs/subscription-licensing-operations).

## Jak licencja jest wydawana i odnawiana

Stacja robocza prosi o licencję po uwierzytelnieniu, a serwer podpisuje ją z następnym numerem kolejnym. Odnawianie działa z maszyny, która nie przechowuje żadnych poświadczeń konta: dowodem uprawnienia jest sama zainstalowana licencja. Odnowienie zachowuje tożsamość repozytorium i otrzymuje nowe okresy ważności. Odnowienie nigdy nie jest odrzucane z powodu liczby maszyn, natomiast nowa licencja może być. Zobacz [Odnawianie licencji na maszynach](/pl/docs/subscription-licensing-renewal).

Odnowienie może zostać odrzucone z jednym z tych kodów. Odmowa pozostawia zainstalowaną licencję bez zmian.

| Kod | Znaczenie |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Podpis lub skrót łańcucha nie zgadza się z zapisem na serwerze |
| `INVALID_LICENSE_PAYLOAD` | Licencja ma nieprawidłową strukturę |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Dołączony certyfikat delegacji nie przeszedł weryfikacji, wygasł lub został unieważniony |
| `LICENSE_IDENTITY_MISMATCH` | To nie jest licencjonowana maszyna, a 40-dniowy okres karencji minął |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Subskrypcja wymaga uwagi |
| `MACHINE_REMOVED` | Maszynę usunięto z konta. Zobacz [Dlaczego odnowienie zostaje odrzucone](/pl/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Repozytorium należy do innej subskrypcji |
| `LICENSE_RENEWAL_FAILED` | Każdy inny błąd |

## Delegowanie we wdrożeniach on-premise

Serwer on-premise podpisuje licencje własnym kluczem, upoważnionym certyfikatem delegacji z nadrzędnego serwera kont. Agent Rediacc weryfikuje oba poziomy: certyfikat względem Rediacc, a następnie licencję względem certyfikatu. Maszyna odrzuca licencję, która przekracza plan, rozmiar repozytorium lub łączną liczbę wydań zapisane w certyfikacie albo jest używana po wygaśnięciu certyfikatu. Maszyny i wydania w miesiącu liczy sam serwer on-premise. Każda subskrypcja ma jeden aktywny certyfikat, a klienci zarządzają nim w portalu pod adresem **/account/delegation-certs**.

Ważność, domyślne wartości planów, zasadę jednego aktywnego certyfikatu i obsługę w portalu opisuje strona [Certyfikaty delegacji](/pl/docs/license-chain-delegation). Odnawianie offline, wykrywanie rozwidleń i audyty opisuje strona [Odnawianie i audyt bez dostępu do sieci](/pl/docs/license-chain-air-gapped).

## Powiązane

- [Certyfikaty delegacji](/pl/docs/license-chain-delegation)
- [Odnawianie i audyt bez dostępu do sieci](/pl/docs/license-chain-air-gapped)
- [Instalacja on-premise](/pl/docs/on-premise)
- [Subskrypcja i licencjonowanie](/pl/docs/subscription-licensing)
- [Kanały wydań](/pl/docs/release-channels)
