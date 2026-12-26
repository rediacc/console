---
title: "Analiza śledcza: dowody z wnętrza przejętego repozytorium"
description: "Rejestruj przepływy sieciowe i otwarcia wrażliwych plików dla każdego repozytorium na wybranym poziomie rejestrowania, jako podpisane, połączone w łańcuch dowody, które przetrwają włamanie."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: pl
sourceHash: "a4fb641949a85020"
---

# Analiza śledcza

Analiza śledcza odpowiada na dwa pytania po przejęciu oprogramowania wewnątrz repozytorium: kiedy zabrano dane i które dane. Rediacc nie może załatać dziury w oprogramowaniu innej firmy, więc rejestruje dowody, które przetrwają włamanie. Kolektor na maszynie zapisuje rekordy poza repozytorium, a potem trafiają one do magazynu, którego administratorzy klienta nie mogą modyfikować. Na kontach hostowanych przez Rediacc ten magazyn jest planowany i nie jest jeszcze dostępny, więc żadne rekordy nie są tam przechowywane.

Rekordy dowodzą, ile danych wysłano, dokąd i kiedy, ale nie dowodzą ich treści. Odczytuje je [procedura reagowania na incydenty](/pl/docs/incident-response), a [raporty o incydentach](/pl/docs/incident-reports) zamieniają je w podpisane dokumenty dla organu nadzorczego.

## Co jest rejestrowane

Rejestrowanie działa osobno dla każdego repozytorium.

| Rekord | Zawartość |
|---|---|
| Przepływ sieciowy | Czas, proces, adres i port docelowy, protokół, bajty wysłane i odebrane, nazwa DNS, ASN i kraj, gdy są znane |
| Otwarcie pliku | Czas, proces i ścieżka, dla ścieżki z listy wrażliwych |
| Sygnał życia (heartbeat) | Podpisany znacznik w każdej partii, dzięki któremu zatrzymany kolektor widać jako lukę, a nie jako ciszę |

Domyślna lista wrażliwych obejmuje pliki `.env`, klucze, certyfikaty, bazy haseł i zrzuty baz danych. Repozytorium może rozszerzyć lub zastąpić tę listę. Ładunki i zawartość plików nigdy nie są rejestrowane.

## Ustaw poziom rejestrowania

Każde repozytorium ma jeden poziom. Wyższy poziom rejestruje wszystko to, co niższy.

| Poziom | Rejestrowane |
|---|---|
| `basic` | Podsumowanie co 5 minut dla każdego celu, portu i protokołu |
| `standard` | Rekord przepływu co minutę, z procesem i nazwą DNS |
| `full` | Standard oraz otwarcia plików na wrażliwych ścieżkach |

```bash
rdc forensics level mail standard
```

Poziom jest ograniczony do tego, co obejmuje plan, a plan, który nie przewiduje miejsca na analizę śledczą, niczego nie rejestruje. Analiza śledcza jest tylko dla planów płatnych, a po przejściu na wyższy plan historia zaczyna się od zera. Limit miejsca na analizę śledczą to jedna czwarta limitu magazynu kopii w planie ([Cennik](/pl/pricing)).

Repozytorium, którego ruch wychodzący gwałtownie przekroczy jego własną normę, automatycznie przechodzi na `full` na 24 godziny ([Analiza śledcza: wykrywanie](/pl/docs/forensics-detection)).

## Limit i retencja

Gdy limit jest pełny, najpierw usuwane są najstarsze rekordy. Najnowsze 7 dni jest zablokowane i nigdy nie jest usuwane. Jeśli same zablokowane rekordy przekraczają limit, nowe partie są odrzucane, a poziom spada do `basic`, gdy przewidywany napływ by się nie zmieścił. Właściciele i administratorzy są powiadamiani przy 80 procentach limitu, przy spadku do `basic` i przy odrzuceniu.

Rekordy w ramach ogłoszonego incydentu są przechowywane do 30 dni po jego zamknięciu ([Reagowanie na incydenty](/pl/docs/incident-response)).

## Integralność

Rekordy są wysyłane w partiach co 30 sekund. Każda partia jest podpisana przez maszynę i połączona łańcuchem z poprzednią, więc usunięta lub zmieniona partia przerywa łańcuch. Maszyna może dodawać rekordy, ale nie może ich nadpisywać ani usuwać. W czasie utraty łączności partie czekają lokalnie. Dzienne pliki audytu tworzą łańcuch w ten sam sposób.

`rdc forensics verify` i przycisk **Zweryfikuj dowody** na stronie dochodzenia przeliczają łańcuchy i wypisują każdą lukę lub zmianę.

## Co Rediacc może odczytać

Serwer konta odczytuje cele, porty, nazwy procesów, nazwy DNS, liczby bajtów i ścieżki wrażliwych plików, ponieważ potrzebują ich oś czasu i wykrywanie. Adresy klientów z połączeń przychodzących są przechowywane w skróconej formie i całkowicie usuwane po 30 dniach, a łańcuch nadal przechodzi weryfikację. Cele wychodzące pozostają pełne, bo to one są dowodem.

Klienci czytają rekordy w ramach dochodzenia, które wymaga planu płatnego, roli właściciela lub administratora oraz niedawnego ponownego uwierzytelnienia. Każdy wgląd trafia do dziennika audytu. Pomoc techniczna Rediacc widzi dane analizy śledczej tylko w ramach ograniczonego czasowo dostępu udzielonego przez klienta. Warunki przetwarzania zawiera [umowa powierzenia przetwarzania danych](/pl/data-processing-agreement).

## Powiązane

- [Analiza śledcza: wykrywanie](/pl/docs/forensics-detection)
- [Reagowanie na incydenty](/pl/docs/incident-response)
- [Raporty o incydentach](/pl/docs/incident-reports)
