---
title: Limity i przydziały
description: >-
  Zestawienie limitów, wartości maksymalnych i przydziałów dla repozytoriów,
  usług, sieci i pamięci masowej Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: pl
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Limity i przydziały

Ta strona zbiera limity, które kształtują wdrożenie. Trzy są twarde i nie zmieniają się wraz ze sprzętem: 61 usług na repozytorium, minimalne jądro Linux 6.1 oraz limit certyfikatów na domenę w Let's Encrypt. Wszystko inne jest elastyczne i rośnie razem z maszyną. Liczby zależne od planu (rozmiar repozytorium, użytkownicy, repozytoria, hostowany magazyn kopii) są na [stronie cennika](/pl/pricing).

## Usługi na repozytorium

Repozytorium może jednocześnie prowadzić do **61 usług**. Każda usługa dostaje własny prywatny adres IP, a blok adresów repozytorium ma 61 miejsc. Osiągnięcie limitu zwykle wskazuje na problem z architekturą: przenieś kontenery pomocnicze i agentów monitorowania do osobnego repozytorium albo zmniejsz liczbę niezależnych procesów.

## Repozytoria i forki

Nie ma twardego limitu repozytoriów na maszynę. Decydują dysk, RAM i procesor:

| Zasób | Wpływ |
|---|---|
| Dysk | Każde repozytorium jest zaszyfrowane i przechowywane w puli magazynu danych, a wszystkie muszą się w niej zmieścić |
| RAM | Każde działające repozytorium uruchamia własnego demona Docker i kontenery |
| CPU | Równoległe uruchamianie, kopie zapasowe i forki chwilowo zwiększają obciążenie |

Na maszynach z 32 GB RAM i 500 GB pamięci masowej działa zwykle 100 lub więcej repozytoriów. Forki też nie mają limitu. Fork współdzieli niezmienione dane ze źródłem, ma własne adresy i demona Docker, a miejsce na dysku zajmują tylko dane zapisane po jego utworzeniu.

## Rozmiar magazynu danych i repozytorium

Magazyn danych to pula o stałym rozmiarze, tworzona podczas konfiguracji maszyny. Nigdy nie rośnie sama.

- Zalecane minimum to 50 GB, a maksimum to rozmiar dysku.
- [Powiększaj pulę](/pl/docs/setup-datastore#grow-a-datastore) ręcznie. Ta z konfiguracji maszyny rośnie w trakcie używania, a dodatkowa lokalna po zatrzymaniu.
- Pula wymaga **jądra Linux 6.1 lub nowszego**.

Każde repozytorium ma maksymalny rozmiar ustawiany przy tworzeniu, domyślnie 10 GB. Zmień go ręcznie poleceniem `rdc repo resize` albo ustaw [zasady automatycznego rozmiaru](/pl/docs/repositories-storage#automatic-size-policy), aby maszyna powiększała je w trakcie działania do wyraźnie określonego pułapu. Automatycznie rosną tylko repozytoria, nigdy pula. Repozytorium zajmuje tylko tyle miejsca, ile zapisano, a polecenie [`repo trim`](/pl/docs/repositories-storage#reclaim-space-with-trim) zwraca zwolnione miejsce do puli. Przydziały mogą w sumie przekraczać rozmiar puli, więc obserwuj [raport o stanie pamięci masowej](/pl/docs/monitoring#storage-health).

## CLI

| Limit | Wartość |
|---|---|
| Równoczesne polecenia `rdc` na maszynę | Bez limitu; każde otwiera własne połączenie SSH |
| Równoległe uruchamianie repozytoriów (`repo up --all`) | Domyślnie 3, ustawiane przez `--concurrency` |
| Długość sesji `rdc` | Bez limitu czasu |

## Powiązane

- [Porty, trasy i certyfikaty](/pl/docs/limits-networking)
- [Limity i przydział kopii zapasowych](/pl/docs/limits-backups)
- [Obsługiwane systemy i ograniczenia punktów kontrolnych](/pl/docs/limits-platform)
- [Wymagania](/pl/docs/requirements)
