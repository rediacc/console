---
title: "Reagowanie na incydenty: zbadaj, ogłoś i zabezpiecz dowody"
description: "Otwórz dochodzenie dotyczące repozytorium lub maszyny, zweryfikuj dowody, ogłoś incydent, aby je zamrozić i uruchomić terminy 24 godzin i 72 godzin, i wyeksportuj je za pomocą rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: pl
sourceHash: "6d60d39c552007d6"
---

# Reagowanie na incydenty

Ta procedura dotyczy incydentu w repozytoriach klienta. Korzysta z danych opisanych na stronie [Analiza śledcza](/pl/docs/forensics). Na kontach hostowanych przez Rediacc te dane są planowane i nie są jeszcze dostępne. Incydenty w systemach samego Rediacc opisuje strona [Reagowanie na incydenty bezpieczeństwa](/pl/docs/security-incident-response).

## Dostęp

Dochodzenie wymaga płatnego planu i roli właściciela lub administratora. Otwarcie dochodzenia wymaga niedawnego ponownego uwierzytelnienia. Dochodzenie pozostaje potem otwarte przez 60 minut. Każdy wgląd jest zapisywany w dzienniku audytu. Pomoc techniczna Rediacc widzi dane tylko na podstawie zezwolenia wydanego przez klienta, które trwa najwyżej 7 dni i można je cofnąć w każdej chwili.

Odczyt przez CLI wymaga zakresu `forensics:read`, a ogłoszenie i zamknięcie wymagają `incident:manage`. Właściciele i administratorzy otrzymują oba zakresy po zatwierdzeniu w portalu, w przeglądarce, w sesji z podwyższonymi uprawnieniami.

## Przeczytaj oś czasu

**Dochodzenie** w portalu najpierw prosi o wybór aplikacji lub serwera oraz czasu. Lista oznacza każdą aplikację i każdy serwer, które nie wysłały żadnych zapisów. Strona aplikacji i strona serwera mają przycisk **Dochodzenie**, który prowadzi prosto do ich osi czasu.

Strona **Dochodzenie** łączy dane jednego repozytorium lub maszyny w oś czasu zdarzeń audytu, uruchomień, przepływów sieciowych, otwarć plików i anomalii, dla okresu do 31 dni. Odcinek bez dowodów pojawia się jako wiersz luki z nazwą maszyny i powodem. Te same dane są dostępne z CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` i `--until` przyjmują moment w formacie ISO 8601 lub przedział liczony wstecz od teraz, na przykład `90m`, `24h` lub `7d`. Domyślny okres to ostatnie 24 godziny.

## Zweryfikuj dowody

**Zweryfikuj dowody** przelicza w przeglądarce łańcuchy skrótów dla danego okresu i wymienia każdą lukę i zmianę. Dowody większe niż 2 GiB są za duże dla przeglądarki, więc zweryfikuj je z katalogu:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Polecenie kończy się kodem `1`, gdy znajdzie lukę lub zmianę. `--machine-key` podaje 64-znakowy klucz maszyny spoza katalogu i można go powtarzać.

## Ogłoś incydent

Ogłoszenie zamraża dowody: incydent jest zapisywany wraz z okresem, osobą ogłaszającą i momentem powzięcia wiedzy, okres jest chroniony przed usunięciem, z repozytorium powstaje fork jako migawka z etykietą `incident-<id>`, a rejestrowanie przełącza się na `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

W momencie powzięcia wiedzy ruszają trzy terminy. Moment ten można ustawić na wcześniejszy niż ogłoszenie, ale nigdy na późniejszy:

| Termin | Kiedy upływa |
|---|---|
| Wczesne ostrzeżenie | 24 godziny po powzięciu wiedzy |
| Zgłoszenie | 72 godziny po powzięciu wiedzy |
| Raport końcowy | Jeden miesiąc kalendarzowy po zgłoszeniu |

`rdc incident status [id]` pokazuje każdy termin jako oczekujący, upływający w ciągu 6 godzin, przekroczony lub dotrzymany.

Jeśli krok na maszynie się nie powiedzie, zapis zostaje zachowany, polecenie kończy się kodem `1` i podaje polecenie, które powtarza tylko nieudane kroki:

```bash
rdc incident declare mail --resume <id>
```

`--resume` zachowuje pierwotny okres i moment powzięcia wiedzy, dlatego wyklucza `--since`, `--until` i `--aware-at`.

## Wyeksportuj dowody

```bash
rdc incident export <id> --out ./incident-evidence
```

Eksport zawiera zapis incydentu, oś czasu i surowe pliki dowodów. Podczas eksportu weryfikowane są łańcuchy, a wynik trafia do `verification.json`. Polecenie kończy się kodem `1`, gdy dowody wykazują lukę lub zmianę. Z opcją `--stage` zapisuje zamiast tego podpisany raport ([Raporty o incydentach](/pl/docs/incident-reports)).

## Zamknij incydent

```bash
rdc incident close <id>
```

Ochrona dowodów kończy się 30 dni po zamknięciu.

## Powiązane

- [Analiza śledcza](/pl/docs/forensics)
- [Raporty o incydentach](/pl/docs/incident-reports)
- [Reagowanie na incydenty bezpieczeństwa](/pl/docs/security-incident-response)
