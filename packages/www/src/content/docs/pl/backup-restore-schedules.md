---
title: "Zaplanowane kopie zapasowe"
description: "Definiuj nazwane strategie kopii zapasowych, przypisuj je do maszyn, wdrażaj jako harmonogramy na maszynie oraz uruchamiaj, sprawdzaj i anuluj kopie."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: pl
sourceHash: "936f111711ac67ed"
---

# Zaplanowane kopie zapasowe

Strategia to nazwany harmonogram z trybem kopii zapasowej, opcjonalnym limitem przepustowości, filtrami repozytoriów i zasadami retencji. Strategie przypisuje się do maszyn, a wdrożenie zamienia przypisane strategie w zaplanowane timery na maszynie.

Typowa konfiguracja to cogodzinna gorąca strategia dla każdego oryginalnego repozytorium i cotygodniowa zimna dla repozytoriów, które potrzebują [migawek spójnych z aplikacją](/pl/docs/backup-restore-cold). Wspólne komórki są przechowywane raz.

## Zdefiniuj strategię

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Opcja | Działanie |
|--------|--------|
| `--destination <name>` | Etykieta miejsca docelowego. Dodaj `--target <storeId>`, aby wybrać magazyn, zobacz [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations) |
| `--cron <expression>` | Harmonogram, na przykład `"0 2 * * *"` |
| `--mode <hot\|cold>` | Tryb kopii zapasowej |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Limity wysyłania, odczytu z dysku i CPU. `none` kasuje dwa ostatnie |
| `--include <repos>`, `--exclude <repos>` | Filtry rozdzielone przecinkami. Ustawienie jednego kasuje drugi, a `none` kasuje filtr |
| `--include-forks`, `--no-include-forks` | Tworzy kopie zapasowe także forków każdego repozytorium objętego strategią. Domyślnie wyłączone |
| `--retention <spec>` | Na przykład `last=7,daily=7,weekly=4,monthly=6`. `none` usuwa zasady. O tym, których aplikacji dotyczą, zobacz [Określanie zasad](/pl/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Zobacz [Kopie zapasowe klasy krytycznej](/pl/docs/backup-restore-critical) |
| `--enable`, `--disable` | Włącza lub wyłącza strategię |

Nieznane nazwy są odrzucane przy zapisie strategii.

Strategie wyświetlisz i sprawdzisz poleceniami `rdc backup strategy list` i `rdc backup strategy show <name>`. Usuń poleceniem `rdc backup strategy remove <name>`, dodaj `--unbind`, aby usunąć ją z każdej maszyny, albo `--destination <name>`, aby usunąć tylko jedno miejsce docelowe.

## Oryginały i forki

Strategia tworzy kopie zapasowe oryginałów. Fork to kopia do pracy, więc jego kopia zapasowa jest opcjonalna. Bez `--include` strategia obejmuje wszystko w magazynie danych z wyjątkiem forków zapisanych w konfiguracji. Repozytorium, którego konfiguracja nie zna, pozostaje objęte.

| Zakres kopii | Użyj |
|------------|-----|
| Jeden oryginał | `--include orders` |
| Jeden fork | `--include orders:test` |
| Oryginał i jego forki | `--include 'orders:*'` |
| Wszystkie forki | `--include-forks` |

`--include` ogranicza strategię do nazw, które wymienia. Aby dodać jeden fork do strategii obejmującej wszystko, nadaj forkowi cel przez `--repo-rpo orders:test=24h` albo użyj drugiej strategii. `--exclude orders` pomija oryginał, a `--exclude 'orders:*'` także jego forki.

Utworzenie, usunięcie lub promowanie forka przez rdc na komputerze aktualizuje wdrożony harmonogram. Harmonogram pozostaje bez zmian po poleceniu wykonanym przez usługę hostowaną, w czasie trwania kopii zapasowej oraz gdy timery nie wskazują żadnego serwera kont. rdc wtedy o tym informuje, a `rdc backup schedule -m server-1` go aktualizuje. Po promowaniu oryginał zachowuje swoje kopie zapasowe, teraz z promowanymi danymi.

Gdy w konfiguracji oryginał zostanie usunięty lub fork zmieni nazwę, fork może stać się oryginałem, który timery nadal pomijają. `rdc backup status` wymienia taką aplikację i kończy się kodem 1.

Harmonogram wdrożony przez rdc 4.0.1 tworzy kopie zapasowe także forków. Po aktualizacji uruchom raz `rdc backup schedule -m server-1` z konfiguracji, z której go wdrożono. Polecenie najpierw wypisuje oryginały, które pozostają, i forki, które zostają pominięte, a `--dry-run` wypisuje to samo bez wprowadzania zmian. Forki, których kopie zapasowe powstawały do tej pory, są wymienione w ostrzeżeniu wraz z identyfikatorami, ponieważ inna konfiguracja może mieć któryś z nich jako oryginał. Już zapisane migawki nie są usuwane.

Przed użyciem `--include-forks` zaktualizuj rdc na każdym komputerze, który korzysta z tej samej konfiguracji: rdc 4.0.1 usuwa to ustawienie przy zapisie konfiguracji.

## Przypisz i wdróż

Strategia nieprzypisana do żadnej maszyny nigdy nie jest wdrażana. Przypisanie zmienia tylko lokalną konfigurację, więc maszyna pozostaje nienaruszona do wdrożenia.

1. Przypisz: `rdc backup strategy bind hourly-hot --machine server-1`. Cofniesz to przez `unbind`.
2. Podgląd: `rdc backup schedule -m server-1 --dry-run`. Wypisuje każdą strategię jako `created`, `updated`, `unchanged` lub `removed`.
3. Wdróż: `rdc backup schedule -m server-1`. Uruchom ponownie po każdej zmianie strategii lub przypisania. Po wyłączeniu lub odpięciu ostatniej strategii polecenie usuwa timery z maszyny. Dopóki go nie uruchomisz, działają one dalej. Najpierw pyta, ponieważ zatrzymuje to wszystkie zaplanowane kopie zapasowe na tej maszynie, a timery z innej konfiguracji mogą wyglądać tak samo. Skrypt potwierdza to opcją `--adopt-origin`.

Wdrożenie dotyka tylko harmonogramów, których treść się zmieniła, więc powtórzenie nic nie robi. Jeśli trwa kopia zapasowa dla strategii, która ma się zmienić, wdrożenie zatrzymuje się z podpowiedzią, aby ją anulować lub podać `--force`, które stosuje zmianę przy następnym wyzwoleniu timera bez przerywania uruchomienia. `--reset-failed` po udanym wdrożeniu czyści na maszynie zapis wcześniejszych nieudanych uruchomień i domyślnie jest wyłączone, aby wcześniejsze błędy były widoczne dla alertów.

Wdrożenie porównuje nowe timery z tymi na maszynie. Wymienia każdy oryginał, którego kopie zapasowe powstawałyby rzadziej, wraz z najdłuższą przerwą lub liczbą kopii w tygodniu, przed zmianą i po niej. Kilka kopii w ciągu godziny liczy się jako jedna. Człowiek otrzymuje o tym informację i wdrożenie jest kontynuowane, a agent AI otrzymuje odmowę. Godzina ustawiona na samej maszynie za pomocą `systemctl edit` nadal obowiązuje i nie jest porównywana.


## Uruchamiaj, sprawdzaj i anuluj

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` uruchamia kopię zapasową od razu, nawet gdy nie wdrożono żadnych timerów. `status` pokazuje timery, ostatnie wyniki i po jednym wierszu na miejsce docelowe oraz wymienia każde repozytorium, którego własna kopia zapasowa się zatrzymała. Fork, którego nie obejmuje żaden harmonogram, jest wymieniony jako opcjonalny i nie jest traktowany jako wykryty problem. Pomiń nazwę strategii, aby objąć wszystkie.

## Trzymaj duże repozytoria z dala od częstych strategii

Duże repozytorium, które można w całości odtworzyć, albo takie, którego kopia trwałaby dłużej niż odstęp, powinno trafić do cotygodniowej strategii przez `--include`, bo przekroczenie czasu pomija wszystkie wyzwolenia timera w jego trakcie ([Zimne migawki](/pl/docs/backup-restore-cold)). Często wystarczy kopia samych źródeł.

## Miejsce w puli i przerwy

Każde uruchomienie pracuje na chwilowej migawce magazynu danych, więc dane są spójne, choć repozytoria nadal zapisują. Do końca uruchomienia ta migawka blokuje współdzielone bloki, więc usuwanie i [przycinanie](/pl/docs/repositories-storage#reclaim-space-with-trim) zwalniają mniej miejsca. [Raport o stanie pamięci masowej](/pl/docs/monitoring#storage-health) pokazuje, ile jest zablokowane. Zatrzymanie lub restart przerywa przesyłanie, a następne uruchomienie kontynuuje od już zapisanych komórek.

## Powiązane

- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations)
- [Retencja i pamięć masowa](/pl/docs/backup-restore-retention)
