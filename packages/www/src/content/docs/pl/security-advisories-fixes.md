---
title: "Ostrzeżenia bezpieczeństwa: sprawdzanie i naprawa"
description: "Sprawdzenie narażenia i strategie naprawy, które agent proponuje dla zagrożonego repozytorium, wpływ każdej z nich na dane oraz pytania zadawane przed forkiem próbnym."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: pl
sourceHash: "3d13867263b71051"
---

# Ostrzeżenia bezpieczeństwa: sprawdzanie i naprawa

Sprawdzenie narażenia mówi, czy repozytorium jest zagrożone. Poniższe strategie to sposoby naprawy określone dla zagrożonego repozytorium, każdy z opisaną utratą danych. Karta z pytaniem, która proponuje je w agencie, i zatwierdzanie naprawy przez administratora zespołu ([Ostrzeżenia bezpieczeństwa](/pl/docs/security-advisories#approvals)) są planowane i jeszcze niedostępne: obecnie strategię wykonuje się poleceniami `rdc`, które wymienia.

## Sprawdzenie narażenia

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Polecenie uruchamia na kontenerach test z ostrzeżenia, bez wywołania modelu. Test odczytuje wersję, wartość zmiennej środowiskowej, dopasowanie w konfiguracji lub narażenie kontenera, używając tylko plików wykonywalnych z listy dozwolonych, a wcześniej weryfikowany jest jego podpis. Każdy kontener dostaje jeden werdykt.

| Werdykt | Znaczenie |
|---|---|
| Exposed | Podatny i osiągalny |
| Vulnerable, unreachable | Podatny, ale nieosiągalny |
| Unaffected | Niepodatny |
| Unknown | Nie udało się odczytać; nigdy nie jest traktowany jako bezpieczny |

Polecenie kończy się kodem `1`, gdy nie udało się odczytać repozytorium.

## Strategie

| Strategia | Co się dzieje | Utrata danych |
|---|---|---|
| Próba na forku, potem zastosowanie na miejscu | Naprawa działa najpierw na forku, a potem, po migawce, na repozytorium. Zalecane | Brak przy powodzeniu. Wycofanie powoduje utratę późniejszych zapisów |
| Na miejscu z migawką | Migawka, zastosowanie, weryfikacja. Dla aktualizacji poprawkowych | Wycofanie powoduje utratę późniejszych zapisów |
| Naprawa na forku, potem promowanie | Fork zostaje wypromowany, a stare dane zostają jako fork zapasowy | Zapisy między utworzeniem forka a promowaniem |
| Promowanie z zamrożeniem zapisu | Zapisy zostają zamrożone, końcowy fork jest naprawiany i promowany, potem zapisy wracają | Brak. Przestój trwa tyle, co zamrożenie |
| Promowanie z nadrobieniem zmian | Zmiany od utworzenia forka są scalane przed promowaniem | Możliwa, ponieważ scalanie działa na plikach. Nie dla repozytoriów z woluminami baz danych; na razie nic tego nie wymusza |
| Blue-green przez przełączenie trasy | Ruch przełącza się na naprawiony fork i może od razu wrócić | Zapisy, których fork nie widział |
| Canary | Część ruchu, według wagi, trafia najpierw na naprawiony obraz. Tylko repozytoria klastrowe | Brak |
| Najpierw kopia zapasowa | Utwórz kopię zapasową, zastosuj na miejscu, w razie niepowodzenia przywróć | Przywrócenie powoduje utratę późniejszych zapisów |
| Ograniczenie bez aktualizacji | Zmiana konfiguracji usuwa czynnik wyzwalający | Dostępność, nie dane |
| Pominięcie, odłożenie lub akceptacja ryzyka | Stan sprawy zmienia się z podanym powodem | Brak |

## Przed forkiem próbnym

Planowane: agent będzie zadawał dwa pytania przed forkiem próbnym, zalecając najwęższy wybór, i pokaże swój prompt naprawy w czacie, tylko do odczytu, jako „Prompt od Rediacc, rewizja N”. Do tego czasu oba ustawienia wprowadza się ręcznie:

1. **Ruch wychodzący z sieci** forka: nowy fork dostaje `registry`, więc sam fork nie łączy się z niczym na zewnątrz, a tylko jego demon Docker pobiera obrazy. Sam fork nadal może rozwiązywać nazwy przez serwery nazw swojej maszyny, a `none` wyłącza także to. `rdc repo policy set <fork> --egress` ustawia `none`, `registry`, `open` lub listę hostów (fork łączy się z wymienionymi hostami), zobacz [Ruch wychodzący forka](/pl/docs/repositories-limits#fork-egress).
2. **Montowanie danych**: `rdc repo fork --read-only` uruchamia kontenery forka na widoku danych tylko do odczytu.

## Wybór

- Wybierz próbę, gdy repozytorium zawiera dane, których nie da się odtworzyć.
- Użyj zamrożenia zapisu, gdy nie może przepaść żaden zapis, a krótki przestój jest do przyjęcia.
- Zastosuj ograniczenie, gdy nie ma jeszcze wersji z poprawką.

## Powiązane

- [Ostrzeżenia bezpieczeństwa](/pl/docs/security-advisories)
- [Forki](/pl/docs/repositories)
- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
