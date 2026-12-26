---
title: "Raporty o incydentach: etapowe, podpisane i weryfikowalne"
description: "Generuj wczesne ostrzeżenie, zgłoszenie i raport końcowy o incydencie jako JSON, STIX 2.1 lub PDF, podpisane i weryfikowalne, z polami przypisanymi do NIS2 i RODO."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: pl
sourceHash: "e5e95424f08100dd"
---

# Raporty o incydentach

Ogłoszony incydent ([Reagowanie na incydenty](/pl/docs/incident-response)) daje trzy kolejne raporty do złożenia w organie nadzorczym. Raporty są planowane i na kontach hostowanych przez Rediacc nie są jeszcze dostępne. Rediacc generuje dokumenty na podstawie dowodów. Ocena, czy incydent jest poważny lub podlega zgłoszeniu, należy do klienta i każdy raport o tym informuje. Rediacc nie składa niczego w imieniu klienta.

## Etapy

Każdy etap przejmuje sekcje z poprzedniego.

| Etap | Termin | Dodaje |
|---|---|---|
| Wczesne ostrzeżenie | 24 godziny od powzięcia wiedzy | Nagłówek, oś czasu, wskaźniki naruszenia, podejrzenie działania w złej wierze i wpływ transgraniczny |
| Zgłoszenie | 72 godziny od powzięcia wiedzy | Wstępną ocenę, wpływ na dane i techniki ATT&CK |
| Raport końcowy | Jeden miesiąc kalendarzowy od zgłoszenia | Przyczynę źródłową i działania ograniczające skutki |

Raport końcowy następuje po zgłoszeniu, więc najpierw wygeneruj zgłoszenie. Każdy fakt podaje, skąd jest znany: zaobserwowany w dowodach, wpisany przez klienta lub wywnioskowany. Fakt wywnioskowany ma poziom pewności i uzasadnienie. Ocenę, kategorie danych, państwa członkowskie, przypuszczalną przyczynę, podjęte działania, punkt kontaktowy i techniki wpisuje się na stronie incydentu przed wygenerowaniem raportu.

## Wygeneruj raport

Tam, gdzie raporty są dostępne, tworzy się je w ten sposób:

1. Otwórz stronę incydentu i wypełnij dane klienta dla danego etapu.
2. Pobierz etap w potrzebnym formacie albo uruchom:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` działa tylko razem z `--stage`, a domyślną wartością jest `json`. Nazwa pliku pochodzi od identyfikatora raportu.

| Format | Zastosowanie |
|---|---|
| JSON | Forma podstawowa, którą można zweryfikować |
| STIX 2.1 | Pakiet wskaźników dla narzędzi analizy zagrożeń |
| PDF | Czytelny dokument z zastrzeżeniem, kodem QR i skrótem raportu w każdej stopce |

Raporty PDF są dostępne we wszystkich językach witryny.

## Zweryfikuj raport

Każdy raport jest podpisany, więc każda zmiana po podpisaniu zostanie wykryta. Istnieją trzy sposoby sprawdzenia:

- **Strona weryfikacji.** Kod QR w pliku PDF otwiera `/account/verify/report/<id>`. Sprawdzenie odbywa się w przeglądarce i nic nie jest przesyłane. Plik JSON jest sprawdzany w całości. Plik PDF można tylko dopasować do skrótu raportu, więc zweryfikuj plik JSON, z którego powstał.
- **CLI.** Dla raportu JSON:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Polecenie kończy się kodem `1`, gdy treść lub podpis się nie zgadzają.
- **Pieczęć dowodów.** W każdym raporcie znajduje się wynik **Zweryfikuj dowody** dla danego okna czasowego.

## Mapa pól

Pola raportu są przypisane do art. 23 ust. 4 NIS2 i art. 33 ust. 3 RODO, więc treść przenosi się bez ponownego przepisywania. Wzór DORA dla poważnego incydentu (rozporządzenie wykonawcze (UE) 2025/302, załącznik I) to osobny zestaw raportów z własnymi numerowanymi polami i nie jest tworzony na podstawie etapów NIS2. Na przykład czas powzięcia wiedzy odpowiada art. 23 ust. 4 lit. a NIS2 i art. 33 ust. 1 RODO, a chronologia art. 23 ust. 4 lit. d i art. 33 ust. 3 lit. a. Pole, które nie ma odpowiednika w danym reżimie, wyjaśnia dlaczego.

## Czego raport nie stwierdza

- Zapisy przepływów dowodzą ilości i celu, a nie treści.
- Ocena, czy incydent jest poważny lub podlega zgłoszeniu, należy do klienta.

## Powiązane

- [Reagowanie na incydenty](/pl/docs/incident-response)
- [Analiza śledcza](/pl/docs/forensics)
- [Reagowanie na incydenty bezpieczeństwa](/pl/docs/security-incident-response)
