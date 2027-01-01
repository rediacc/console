---
title: "Reagowanie na incydenty bezpieczeństwa"
description: "Jak Rediacc obsługuje własne incydenty bezpieczeństwa: etapowe powiadomienia klientów, pola z art. 33 ust. 3 RODO, ścieżkę zgłoszeń CRA i to, co otrzymują klienci."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: pl
sourceHash: "5872c4e2491707fc"
---

Ta strona opisuje, co się dzieje, gdy incydent bezpieczeństwa dotyczy samej firmy Rediacc, na przykład przejęcie jej własnych systemów lub aktywnie wykorzystywaną podatność w jej produktach. Incydenty wewnątrz repozytoriów klienta bada i zgłasza klient, a Rediacc dostarcza narzędzia do zbierania dowodów ([Reagowanie na incydenty](/pl/docs/incident-response)). Zgłoszenia podatności z zewnątrz są obsługiwane zgodnie z [polityką zgłaszania](/pl/docs/security-disclosure-policy).

## Etapy

Dla każdego incydentu czas zaczyna biec, gdy Rediacc się o nim dowie. Informacje są przekazywane etapami, ponieważ pełny obraz rzadko jest znany pierwszego dnia, a art. 33 ust. 4 RODO pozwala udzielać informacji sukcesywnie.

| Etap | Termin | Treść |
|---|---|---|
| Wczesne ostrzeżenie | W ciągu 24 godzin | Co wiadomo do tej pory i czy podejrzewa się działanie w złym zamiarze |
| Zgłoszenie | W ciągu 72 godzin | Charakter incydentu, wstępna ocena i podjęte środki |
| Raport końcowy | W ciągu jednego miesiąca od zgłoszenia; dla aktywnie wykorzystywanej podatności 14 dni od udostępnienia środka naprawczego lub łagodzącego | Szczegółowy opis, przyczyna źródłowa oraz zastosowane i trwające działania |

## Pola z art. 33 ust. 3

Każdy etap zawiera cztery elementy z art. 33 ust. 3 RODO:

1. Charakter naruszenia wraz z kategoriami i przybliżoną liczbą osób, których dane dotyczą, i wpisów danych.
2. Imię i nazwisko oraz dane kontaktowe punktu kontaktowego.
3. Możliwe konsekwencje.
4. Środki zastosowane lub proponowane, w tym środki zmniejszające niekorzystne skutki.

Wartość jeszcze nieznana jest tak oznaczona, z datą, do której będzie znana.

## Co otrzymują klienci

Gdy incydent dotyka organizacji:

- Każdy etap przychodzi jako powiadomienie w portalu i e-mail do właścicieli, administratorów i kontaktu ds. bezpieczeństwa. Preferencje powiadomień nie mają tu zastosowania, ponieważ są to komunikaty dotyczące bezpieczeństwa.
- Baner w portalu prowadzi do strony incydentu, która pokazuje wszystkie opublikowane etapy.
- Każdy etap udostępnia pakiet STIX 2.1 ze wskaźnikami kompromitacji dla narzędzi bezpieczeństwa.

Organizacja, której incydent nie dotyczy, nie otrzymuje nic. Właściciele i administratorzy ustawiają kontakt ds. bezpieczeństwa w portalu.

## Zgłoszenia do organów

- **RODO.** Gdy Rediacc jest podmiotem przetwarzającym, etapowe powiadomienie informuje administratora bez zbędnej zwłoki (art. 33 ust. 2), a administrator decyduje o zgłoszeniu do swojego organu. Gdy Rediacc jest administratorem, zgłasza naruszenie właściwemu organowi nadzorczemu w ciągu 72 godzin, jeżeli to wykonalne (art. 33 ust. 1).
- **Akt o cyberodporności.** Od 11 września 2026 r. art. 14 rozporządzenia (UE) 2024/2847 wymaga, aby producent zgłaszał aktywnie wykorzystywaną podatność lub poważny incydent wyznaczonemu CSIRT i ENISA przez jednolitą platformę sprawozdawczą, w tych samych krokach: 24 godziny, 72 godziny i raport końcowy. Jeden zapis incydentu zasila zarówno powiadomienie klienta, jak i zgłoszenie.

## Zgłaszanie podejrzenia incydentu

Każdy, kto podejrzewa incydent dotyczący Rediacc, w tym klient, który widzi nieoczekiwane zachowanie komponentu Rediacc, pisze na adres [security@rediacc.com](mailto:security@rediacc.com).

## Powiązane

- [Polityka zgłaszania podatności](/pl/docs/security-disclosure-policy)
- [Reagowanie na incydenty](/pl/docs/incident-response)
- [Raporty o incydentach](/pl/docs/incident-reports)
