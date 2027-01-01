---
title: "Licencjonowanie on-premise"
description: "Jak certyfikat delegacji licencjonuje serwer on-premise oraz jak ten certyfikat zastosować, odnowić i co zrobić w razie problemów."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: pl
sourceHash: "1b2e28f4417b433d"
---

# Licencjonowanie on-premise

Serwer on-premise wydaje licencje na miejscu na podstawie certyfikatu delegacji podpisanego przez serwer nadrzędny. Certyfikat upoważnia własny klucz podpisujący serwera i utrzymuje go w limitach planu subskrypcji. Konstrukcję kryptograficzną opisuje strona [Łańcuch licencji i delegowanie](/pl/docs/license-chain). Ta strona opisuje codzienną obsługę.

## Jedna subskrypcja, jedna instalacja

Subskrypcja ma najwyżej jeden aktywny certyfikat delegacji. Każda instalacja egzekwuje limity na podstawie własnego lokalnego rejestru, więc drugi certyfikat zwielokrotniłby limit bez możliwości uzgodnienia rejestrów. Każde osobne środowisko, na przykład testowe (staging), do odtwarzania po awarii lub w innym regionie, wymaga własnej subskrypcji. Próba utworzenia drugiego aktywnego certyfikatu jest odrzucana. Komunikat wskazuje istniejący certyfikat i daje wybór: odnowić go (łańcuch zostaje zachowany) albo unieważnić i utworzyć od nowa (łańcuch zaczyna się od początku).

## Skąd bierze się certyfikat

Instalacja generuje klucze podpisujące na maszynie, a zalogowane konto wydaje certyfikat dla dokładnie tego klucza. Do instalacji potrzebne jest logowanie z prawem wydawania certyfikatów delegacji. Jeśli logowanie jest starsze albo członek nie ma tego uprawnienia, pojawia się polecenie, aby ponownie uruchomić `rdc auth login` jako właściciel lub administrator z 2FA. Certyfikaty można też tworzyć w portalu, na stronie **Certyfikaty**. Dla maszyn bez połączenia z serwerem kont zobacz [On-premise: offline i CLI](/pl/docs/on-premise-offline).

## Wymiana lub odnowienie certyfikatu

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Polecenie przekazuje certyfikat działającemu serwerowi, który go weryfikuje i odpowiada. Serwer z wychodzącym połączeniem HTTPS do serwera kont odnawia certyfikat automatycznie, gdy zbliża się koniec ważności, używając tokenu utworzonego podczas instalacji wyłącznie do odnawiania. Przy nieudanym odnowieniu serwer zachowuje bieżący certyfikat do jego wygaśnięcia i ponawia próbę później.

## Gdy certyfikat jest odrzucany

Serwer odrzuca certyfikat przy starcie, gdy ma on nieprawidłową strukturę, został wydany dla innego klucza albo nie został podpisany przez Rediacc. Serwer odkłada go wtedy na bok, działa dalej i nie podpisuje żadnych licencji: na żądanie licencji odpowiada 503 `DELEGATION_CERT_REFUSED`, a `rdc server status` pokazuje `cert REFUSED (reason)`. Status pokazuje też poziom bezpłatny, ale w tym stanie serwer może tylko przekazywać żądania bezpłatnych licencji do Rediacc, co wymaga połączenia z internetem. Aby to naprawić, uruchom `rdc server cert apply` z prawidłowym certyfikatem.

Wygasły certyfikat pozostaje wczytany, ale serwer nie podpisuje nim żadnych licencji. Na żądanie licencji odpowiada 503 `DELEGATION_CERT_EXPIRED`. Maszyny odrzucają także licencje wydane wcześniej na podstawie tego samego certyfikatu. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` i zaplanowane kopie zapasowe zatrzymują się do czasu zastosowania prawidłowego certyfikatu i odnowienia licencji. `repo up`, `repo exec`, `repo down` i autostart po restarcie nadal działają, a uruchomione usługi pracują dalej.

| Powód | Przyczyna |
|---|---|
| `malformed` | Plik nie jest prawidłowym certyfikatem |
| `bad-signature` | Nie został podpisany skonfigurowanym kluczem nadrzędnym |
| `wrong-key` | Wydany dla innego klucza niż klucz tego serwera |
| `expired` | Jego ważność już upłynęła |
| `not-newer` | Nie jest nowszy od obowiązującego certyfikatu |
| `other-subscription` | Należy do innej subskrypcji |
| `chain-ahead`, `chain-fork` | Nie zgadza się z lokalnym rejestrem wydań serwera |
| `no-upstream-key` | Serwer nie ma klucza nadrzędnego do weryfikacji |

## Właściwości bezpieczeństwa

Model delegacji chroni przed sfałszowanymi licencjami (serwer podpisuje tylko w limitach planu), współdzieleniem certyfikatu między wdrożeniami (odnowiony certyfikat pasuje tylko do łańcucha serwera, który o niego poprosił), obchodzeniem limitów przez wiele instalacji (jeden certyfikat na subskrypcję) i cofnięciem łańcucha. Token odnawiania pozwala wyłącznie na odnawianie.

Nie chroni przed wyciekiem klucza prywatnego serwera on-premise, którym można podpisywać licencje do wygaśnięcia certyfikatu. W takim przypadku unieważnij certyfikat, wydaj nowy dla nowego klucza i traktuj licencje podpisane starym kluczem jako podejrzane. Podstawą zaufania jest nadrzędny klucz główny.

## Powiązane

- [Instalacja on-premise](/pl/docs/on-premise)
- [On-premise: offline i CLI](/pl/docs/on-premise-offline)
- [Łańcuch licencji i delegowanie](/pl/docs/license-chain)
- [Subskrypcja i licencjonowanie](/pl/docs/subscription-licensing)
