---
title: "Monitorowanie: naprawa"
description: "Zastosuj bezpieczne poprawki problemów wykrytych na maszynie i w repozytoriach, ustaw okno konserwacji i napraw kolizje wyzwań ACME."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: pl
sourceHash: "c839e2225723c3cc"
---

# Monitorowanie: naprawa

`rdc machine health` tylko raportuje. `rdc machine repair` zajmuje się wykrytymi problemami, które mają bezpieczną poprawkę, a potem ponownie sprawdza maszynę. Każda poprawka najpierw potwierdza, że problem nadal występuje, więc drugie uruchomienie informuje, że nie ma nic do zrobienia.

## Uruchamianie naprawy

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Uruchom z `--dry-run`, aby wypisać, co zostałoby wykonane.
2. Uruchom bez tej opcji, aby zastosować poprawki dozwolone domyślnie.
3. Przeczytaj wynik ponownej kontroli na końcu. Kod wyjścia to `0`, gdy nic nie zostało, `1`, gdy zostają ostrzeżenia lub pozycje tylko dla operatora, i `2`, gdy zostaje problem o wadze błędu lub krytyczny albo poprawka się nie powiodła. Naprawa nigdy nie kończy się kodem `3`.

Każde działanie jest zapisywane w dzienniku maszyny pod znacznikiem `rediacc-repair` i wymienione w tablicy `actions` w `--output json`.

## Klasy poprawek

| Klasa | Zachowanie |
|---|---|
| `auto-safe` | Wykonywana domyślnie |
| `auto-with-backup` | Wykonywana tylko z `--with-backup`, po udanej migawce; nieudana migawka anuluje poprawkę |
| `operator-only` | Nigdy nie jest wykonywana. Polecenie wypisuje, co uruchomić ręcznie |

Wszystko, co usuwa nazwane dane lub generuje koszty, ma klasę `operator-only`.

| Problem | Poprawka |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, a potem usunięcie zatrzymanych kontenerów, osieroconych woluminów i nieużywanych obrazów |
| `container.unhealthy`, `container.restart-loop` | Restart kontenera |
| Usługa Rediacc nadal działa w zastąpionej wersji (kod kończy się na `.binary.replaced`) | Restart usług repozytorium, których to dotyczy (tylko w oknie konserwacji) |
| `cert.expiry.near` | Restart proxy, aby ponowiło odnowienie |
| `acme.challenge.cname-shared` | Dodanie rekordu kotwicy ACME (poniżej) |
| `repo.health.warning`, `repo.health.error` | Uruchomienie `repair()` repozytorium |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Wypisane jako polecenie do uruchomienia |

Problemy bez poprawki, takie jak błędy SMART, temperatura, pamięć i nieudana weryfikacja kopii zapasowej, są tylko raportowane. Czyszczenie nigdy nie narusza katalogów domowych użytkowników Hub.

## Okno konserwacji

Niektóre poprawki działają tylko w oknie konserwacji maszyny, zapisanym jako `HH:MM-HH:MM` w UTC (może przechodzić przez północ). Maszyna bez okna nigdy nie uruchamia ich sama.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` pozwala ręcznie uruchomić poprawki przeznaczone tylko dla okna.

## Naprawa repozytorium

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Polecenie uruchamia funkcje `repair()` zadeklarowane w Rediaccfile ([Usługi](/pl/docs/services)), z tymi samymi klasami. `repair()` bez deklaracji ma klasę `operator-only` i działa tylko po potwierdzeniu lub z `--yes`. Potem stan jest sprawdzany ponownie, a kod wyjścia zależy od końcowego poziomu: `0` w porządku lub brak kontroli, `1` ostrzeżenie, `2` błąd lub nieudana naprawa.

## Kolizje wyzwań ACME

Rekord DNS z symbolem wieloznacznym będący CNAME sprawia, że każda nazwa `_acme-challenge.<host>` wskazuje jego cel, więc odnowienia certyfikatów ze sobą kolidują. Poprawka dodaje przy każdej kolidującej nazwie rekord TXT o wartości `rediacc-acme-anchor`, używając tokenu Cloudflare z proxy, a potem restartuje proxy. Istniejące rekordy nigdy nie są zmieniane. Poprawka jest wykonywana też podczas `rdc machine infra push`.

Jeśli delegacja jest celowa, na przykład `_acme-challenge.mail.example.com` wskazuje inną strefę, wpisz nazwę certyfikatu w `ACME_DELEGATED_NAMES` w pliku `config.env` proxy. Wpisane nazwy nigdy nie dostają kotwicy ani nie są raportowane. Bez działającego tokenu Cloudflare delegacja pozostawia wynik w klasie `operator-only`. Gdy kontrola nie może rozwiązać nazwy, raportuje `acme.challenge.unknown` jako ostrzeżenie.

## Powiązane

- [Monitorowanie](/pl/docs/monitoring)
- [Usługi](/pl/docs/services)
- [Repozytoria](/pl/docs/repositories)
