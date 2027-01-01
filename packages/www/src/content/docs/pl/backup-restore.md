---
title: "Kopie zapasowe i przywracanie"
description: "Zapisuj migawki zaszyfrowanych repozytoriów w magazynie fragmentów, gdzie przesyłane są tylko zmienione komórki i każda migawka przywraca się bezpośrednio, albo trzymaj kopię na innej maszynie."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: pl
sourceHash: "0d2da61a5cca09fd"
---

# Kopie zapasowe i przywracanie

Rediacc tworzy kopie zapasowe zaszyfrowanych repozytoriów i przywraca je na tej samej lub na innej maszynie. Maszynę opuszczają tylko zaszyfrowane dane, a do ich przywrócenia potrzebny jest klucz dysku repozytorium z konfiguracji.

Istnieją dwie niezależne ścieżki. Repozytorium zabezpieczone jedną z nich nie jest zabezpieczone drugą.

| Ścieżka | Polecenie | Zastosowanie |
|------|---------|-----|
| Migawki w magazynie fragmentów | `rdc backup snapshot` | Historia, do której można wracać. Główna ścieżka |
| Kopia na innej maszynie | `rdc repo push`, `rdc repo pull` | Bieżący stan na sprzęcie pod twoją bezpośrednią kontrolą. Bez konta w chmurze |

## Utwórz migawkę

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Pierwsze uruchomienie przesyła każdą zapisaną komórkę. Kolejne przesyłają tylko komórki, których magazyn jeszcze nie ma, a każda migawka przywraca się bezpośrednio, bez łańcucha przyrostów. Migawki wymagają serwera kont osiągalnego z maszyny oraz repozytorium objętego licencją; bez nich polecenie jest odrzucane, także z `--dry-run`. Zobacz [Migawki](/pl/docs/backup-restore-snapshots).

## Przywracanie

`rdc backup restore` zamienia kopię zapasową w działające repozytorium. To samo polecenie działa dla magazynu fragmentów i dla kopii, którą push zostawił na maszynie.

**Pierwsza zasada odtwarzania:** Nigdy nie pracuj na jedynej kopii klienta. Najpierw zrób kopię i przywracaj w nowe miejsce.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Wyświetl pełne identyfikatory migawek poleceniem `rdc backup manifests my-app -o json`; tabela pokazuje ich skróconą postać. Lista zawiera też migawki forków tego repozytorium oraz migawki z maszyn, na których było ono wcześniej; przy każdej migawce podane są repozytorium i maszyna.
2. Wybierz moment w czasie opcją `--at`, która przyjmuje identyfikator migawki lub czas w formacie RFC 3339. Dla czasu wybierana jest najnowsza migawka tego repozytorium z tej maszyny, wykonana w tej chwili lub wcześniej, a czas, przed którym nie ma żadnej migawki, jest odrzucany. Zanim przywracanie cokolwiek odczyta, informuje, z jakiego repozytorium, maszyny i czasu pochodzi migawka. Jeśli migawka należy do innego repozytorium, na przykład forka, najpierw pyta, a bez terminala przerywa działanie.
3. Nazwij wynik opcją `--as`. Przywrócenie pod nową nazwą niczego nie nadpisuje, a istniejąca już nazwa jest odrzucana.
4. Dodaj `--up`, aby wdrożyć repozytorium po przesłaniu.

Zanim cokolwiek zostanie umieszczone na miejscu, przywracanie próbnie otwiera złożony obraz kluczem dysku z konfiguracji. Jeśli się to nie uda, nic nie trafia na miejsce, a pobrane dane czekają na ponowną próbę. `--allow-unopenable` pozwala umieścić obraz sprzed zmiany klucza dysku.

Sekrety przechowywane w Rediacc nie wracają wraz z przywróceniem: pomiń `--up`, ustaw je ponownie poleceniem `rdc repo secret set <repo> --key <KEY> --value - --current ""`, a potem uruchom repozytorium poleceniem `rdc repo up <repo>`. Zobacz [Sekrety repozytorium](/pl/docs/repositories-secrets).

| Opcja | Działanie |
|------|--------|
| `--from <storeId>` | Odczyt z jednego wskazanego magazynu, bez przechodzenia do innego. Zobacz [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations) |
| `--any-stream` | Z `--at` wyświetla także kopie zapasowe forków i innych maszyn i pyta, której użyć. Bez terminala polecenie kończy się po wyświetleniu listy, a z identyfikatorem migawki opcja potwierdza, że chodzi o inne repozytorium |
| `--path <file-or-dir>` | Przywraca tylko tę ścieżkę, razem z `--at` |
| `--to <dir>` | Z `--path` wskazuje, gdzie ją umieścić |
| `--no-seed` | Pobiera każdy fragment z magazynu, co dowodzi, że magazyn da się odczytać |
| `--salvage` | Kontynuuje mimo utraconych fragmentów, razem z `--as`. Zobacz [Weryfikacja i naprawa](/pl/docs/backup-restore-verify) |

[Magazyn konfiguracji](/pl/docs/config-storage) przywraca klucz dysku na nowej maszynie.

Kopię zapasową otwiera tylko klucz dysku jej repozytorium, a konto nigdy nie ma go w czytelnej postaci. Klucz dysku znajduje się w konfiguracji stacji roboczej, na której utworzono repozytorium.

- **Z magazynem konfiguracji.** Uruchom `rdc auth login`, potem `rdc vault enable`, dodaj nową maszynę i przywróć. Magazyn otwiera klucz odblokowujący lub kod odzyskiwania.
- **Bez niego.** Skopiuj plik konfiguracji ze starej stacji roboczej lub jego kopię zapasową do katalogu konfiguracji i wskaż go opcją `--config <name>`. Gdy nie została żadna kopia tego pliku, nikt nie otworzy kopii zapasowych. `rdc vault enable` temu zapobiega, o ile uruchomiono je przed utratą.

## Retencja

Serwer usuwa stare migawki zgodnie z zasadami retencji dla każdej linii repozytorium. Zadeklaruj je poleceniem `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Reguły, podglądy i opóźnione usuwanie opisuje strona [Retencja i pamięć masowa](/pl/docs/backup-restore-retention).

## Hostowany magazyn kopii

Strona Pamięć masowa w portalu pod adresem `/account/backup-storage` pokazuje wykorzystanie hostowanego magazynu kopii względem przydziału w planie oraz repozytoria, które go używają. Maszyna z licencją Free nie ma hostowanej kopii zapasowej. Po przekroczeniu przydziału istniejące kopie są zachowywane, a nowe przesyłanie jest zablokowane, dopóki wykorzystanie nie spadnie lub plan nie zostanie powiększony.

## W tym dziale

- [Migawki](/pl/docs/backup-restore-snapshots): jak działają, koszt i ograniczenia.
- [Zimne migawki](/pl/docs/backup-restore-cold): uruchomienia spójne z punktu widzenia aplikacji.
- [Kopie między maszynami](/pl/docs/backup-restore-machine-copy): push, pull i migracja.
- [Retencja i pamięć masowa](/pl/docs/backup-restore-retention): zasady, opóźnione usuwanie, wykorzystanie.
- [Weryfikacja i naprawa](/pl/docs/backup-restore-verify): poziomy weryfikacji, sprawdzenie klucza dysku, odzyskiwanie danych z uszkodzonych kopii.
- [Kopie zapasowe klasy krytycznej](/pl/docs/backup-restore-critical): cele, hooki, rozmiar komórki.
- [Zaplanowane kopie zapasowe](/pl/docs/backup-restore-schedules): strategie i timery.

## Powiązane

- [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations)
- [Pobieranie kopii zapasowych](/pl/docs/backup-download)
- [Czyszczenie](/pl/docs/pruning)
