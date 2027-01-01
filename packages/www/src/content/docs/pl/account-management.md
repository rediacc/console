---
title: Zarządzanie kontem
description: Organizacje, członkowie, role i zespoły w Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: pl
sourceHash: "150de50f3b9d6cab"
---

# Zarządzanie kontem

Rejestracja konta automatycznie tworzy organizację. Organizacja to nadrzędny kontener na maszyny, repozytoria, subskrypcje i osoby zaproszone do pracy z nimi. Na konto przypada dokładnie jedna organizacja i należy do niej każdy zespół i zasób. Plany, rozliczenia i licencjonowanie opisuje strona [Subskrypcja i licencjonowanie](/pl/docs/subscription-licensing).

![Przebieg rejestracji](/img/account-registration-flow.svg)

## Organizacje

Każda organizacja ma unikalną nazwę, którą domyślnie jest adres e-mail właściciela, subskrypcję oraz domyślny zespół, do którego każdy członek dołącza automatycznie. Nowe konta zaczynają od planu Free. Region danych wybrany przy rejestracji jest stały, a pokazuje go oznaczenie regionu w portalu. Zobacz [Regiony danych](/pl/docs/data-regions).

## Limity planów

Każdy plan określa liczbę licencji w subskrypcji i wynikające z niej limity. Jedna licencja obejmuje do 5 maszyn. Sposób liczenia maszyn opisuje strona [Maszyny i klastry](/pl/docs/subscription-licensing-slots).

| Plan | Licencje | Maszyny | Rozmiar repozytorium (GB) | Konfiguracje miesięcznie | Użytkownicy | Repozytoria | Procesory na maszynę |
|---|---|---|---|---|---|---|---|
| Licencja Free | 1 | Dowolna liczba | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | od 1 do {{limit:PROFESSIONAL.floatingMax}} | 5 na licencję | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} na licencję | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | od 1 do {{limit:BUSINESS.floatingMax}} | 5 na licencję | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} na licencję | Bez limitu | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | od {{limit:ENTERPRISE.floatingMin}} | 5 na licencję | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} na licencję | Bez limitu | Bez limitu | Bez limitu |

Rozmiar repozytorium i liczba konfiguracji miesięcznie w planie Enterprise to wartości domyślne, które wycena Enterprise może podwyższyć. Ceny są na [stronie cennika](/pl/pricing).

## Członkowie i role

![Hierarchia ról](/img/account-role-hierarchy.svg)

| Rola | Uprawnienia |
|---|---|
| Właściciel | Pełna kontrola: rozliczenia, przekazanie własności, wszyscy członkowie i zespoły |
| Administrator | Zapraszanie i usuwanie członków, zarządzanie zespołami, unieważnianie tokenów API |
| Członek | Przeglądanie danych organizacji, tworzenie tokenów API, korzystanie z przypisanych zespołów |

Rozliczeniami zarządza tylko właściciel: uruchomienie planu, zmiana profilu rozliczeniowego, przejście na wyższy plan i wypowiedzenie. Wypowiedziany plan działa do końca już opłaconego okresu, a potem konto przechodzi na plan Free. Zobacz [Wypowiedzenie i odstąpienie](/pl/docs/subscription-licensing#cancelling-and-withdrawing).

### Zapraszanie członka

1. Otwórz w portalu **Organizacja > Członkowie**.
2. W sekcji **Zaproś członka** wpisz służbowy adres e-mail.
3. Wybierz **Wyślij zaproszenie**. Do czasu przyjęcia zaproszenie ma status oczekującego.

Oczekujące zaproszenia wliczają się do limitu użytkowników planu. Usunięcie członka natychmiast unieważnia jego tokeny API i tokeny magazynu konfiguracji.

## Zespoły

Zespoły wyznaczają zakres zasobów wewnątrz organizacji. Każda organizacja ma na początku jeden zespół domyślny.

![Struktura zespołów](/img/account-team-structure.svg)

| Rola w zespole | Uprawnienia |
|---|---|
| Administrator zespołu | Dodawanie i usuwanie członków zespołu |
| Członek | Korzystanie z zasobów zespołu |

Właściciele i administratorzy organizacji mają dostęp do każdego zespołu, nawet jeśli nie są jego członkami.

## Powiązane

- [Bezpieczeństwo konta i API](/pl/docs/account-security)
- [Subskrypcja i licencjonowanie](/pl/docs/subscription-licensing)
- [Certyfikaty delegacji](/pl/docs/license-chain-delegation)
- [Powiadomienia w portalu i e-mail](/pl/docs/portal-notifications)
