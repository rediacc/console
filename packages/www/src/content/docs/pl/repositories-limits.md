---
title: "Limity zasobów repozytorium"
description: "Ogranicz pamięć, CPU, operacje dyskowe i liczbę procesów repozytorium oraz daj mu wolumin w pamięci RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: pl
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Limity zasobów repozytorium

Repozytorium domyślnie nie ma limitu pamięci, CPU ani I/O, więc jedno mocno obciążone repozytorium może zabrać zasoby hostowi i wszystkim innym repozytoriom na nim. Limit ogranicza repozytorium jako całość: jego kontenery, `up()` i `down()` z Rediaccfile oraz wolumin RAM.

## Ustawianie limitów

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Opcja | Znaczenie |
|---|---|
| `--memory-max` | Limit pamięci (`10G`). Po jego osiągnięciu OOM zabija jeden z kontenerów repozytorium. Nic poza repozytorium nie jest zabijane |
| `--memory-high` | Próg dławienia poniżej limitu, powyżej którego system intensywniej odzyskuje pamięć |
| `--cpu-max` | Limit CPU w rdzeniach (`4`, `2.5`) lub w procentach (`250%`) |
| `--io-max` | Limit dysku: dowolny podzbiór z `rbps=`, `wbps=` (bajty na sekundę), `riops=`, `wiops=` (operacje na sekundę) |
| `--pids-max` | Limit procesów |
| `--ram-volume` | Rozmiar woluminu RAM (patrz niżej) |
| `--clear-limits` | Usuwa wszystkie limity i wolumin RAM |
| `--force` | Pozwala ustawić limit pamięci poniżej bieżącego zużycia repozytorium |

- Wartość `max` usuwa pojedynczy limit, na przykład `--memory-max max` lub `--io-max wbps=max`.
- Zmiana obowiązuje dla działającego repozytorium bez restartu.
- Po osiągnięciu limitu zabijany jest tylko kontener z największym procesem. Pozostałe kontenery i wszystkie inne repozytoria działają dalej.
- `rdc machine status` pokazuje zużycie pamięci względem limitu, liczbę procesów zabitych przez OOM i wolumin RAM oraz wymienia każde repozytorium bez limitu pamięci.

## Kto może zmieniać limity

Kontenery repozytorium, Rediaccfile i sesje terminala nie mogą ani odczytać, ani zmienić jego limitów. Agent AI, który zmienia limity repozytorium nadrzędnego, potrzebuje `REDIACC_ALLOW_GRAND_REPO`, tak jak przy dostępie do ścieżki. Przy forku nic nie jest potrzebne.

Fork dziedziczy limity i wolumin RAM repozytorium, z którego powstał, więc fork repozytorium z limitem nigdy nie działa bez limitu.

## Wolumin RAM

`--ram-volume 8G` daje repozytorium dysk w pamięci RAM w `.ram` wewnątrz punktu montowania. Kontenery podłączają ścieżkę w nim tak jak każdą ścieżkę repozytorium, na przykład `./.ram/data:/var/lib/data`.

Jego strony liczą się do limitu pamięci, więc limit musi być co najmniej o 1 GB większy od rozmiaru woluminu. `--memory-max 10G --ram-volume 8G` jest przyjmowane, a `--memory-max 8G --ram-volume 8G` odrzucane.

| Zdarzenie | Co przepada |
|---|---|
| `repo down --unmount`, planowany restart | Wszystko, czego `down()` nie zapisze |
| Awaria, zanik zasilania, nieplanowany restart | Wszystko od ostatniego `down()` |
| Kopia zapasowa lub fork | Wolumin nie jest częścią obrazu. `up()` forka przywraca dane z ostatniego zapisu oryginału |

Gdy wolumin jest zamontowany, `up()` i `down()` otrzymują `REDIACC_RAM_DIR`. Schemat działania: w `up()` przywracaj zapisane dane do `$REDIACC_RAM_DIR` tylko wtedy, gdy brakuje `$REDIACC_RAM_DIR/.restored`, a potem utwórz ten znacznik. W `down()` zatrzymaj usługi, a następnie skopiuj dane do katalogu zapisu w repozytorium.

## Ruch wychodzący forka

`--egress <policy>` określa, do czego fork może łączyć się w sieci: `none`, `registry`, `open` lub lista hostów rozdzielona przecinkami. Obrazy forka pobiera jego własny demon Docker, ze znanych rejestrów kontenerów, przy każdej polityce poza `none`. `--egress-shells bound|exempt` decyduje, czy powłoki terminala i VS Code podlegają tym zasadom.

Fork, któremu nikt nie nadał zasad, ma `registry`: sam fork nie łączy się z niczym na zewnątrz, a tylko jego demon Docker pobiera obrazy. Aby pozwolić forkowi łączyć się na zewnątrz, podaj potrzebne adresy: `rdc repo policy set orders:test --egress api.example.com`. Jeśli program w forku sam odpytuje rejestr, na liście musi być także host tego rejestru. Fork nadal może rozwiązywać nazwy przez serwery nazw swojej maszyny, a mając token, może odczytywać metryki maszyny. `--egress none` wyłącza także rozwiązywanie nazw.

Fork zawiera prawdziwe dane i hasła aplikacji, dlatego ważne jest, kto może otworzyć jego sieć:

| Co | Człowiek przy terminalu | Agent AI, skrypt |
|---|---|---|
| Pojedyncze nazwy i pojedyncze adresy dla kontenerów | Tak | Tak, maksymalnie 16, chyba że człowiek ustawił `none` |
| Cały internet (`open`) lub zakres, taki jak `10.0.0.0/8` | Tak | Nie |
| Internet dla własnego terminala forka (`--egress-shells exempt`) | Tak | Tak |
| Zezwolenie na działanie mailerów, harmonogramów i workerów (`--workers run`) | Tak | Nie |
| Zamknięcie sieci, wstrzymanie workerów | Tak | Tak |

Agent może też podać adres prawdziwej usługi pocztowej. `rdc repo policy get orders:test` i `rdc machine status <machine>` pokazują, kto podał który adres i kiedy.

Nazwa musi być nazwą jednego hosta: `com`, `github.io` lub `127.1` podane przez agenta są odrzucane. Nazwa podana przez agenta otwiera najwyżej 32 adresy publiczne i co kilka minut jest sprawdzana na nowo. Zasady działają na podstawie adresów. Nazwa za współdzielonym frontendem, takim jak CDN, otwiera też pozostałe witryny, które się tam znajdują.

Fork nie ma też dostępu do reszty własnej maszyny: ani do innego repozytorium, ani do routera, ani do serwera pocztowego hosta. Aplikacja, która łączy się ze swoją publiczną nazwą, na przykład ze stroną logowania pod `auth-test.example.com`, potrzebuje tej nazwy w zasadach. Jeśli nazwa prowadzi do tej maszyny, a podał ją agent, otwierają się tylko porty 80 i 443. Maszyna za własnym routerem (NAT) nie zna swojego adresu publicznego, więc tam otwierają się wszystkie porty tego adresu. Fork może wtedy korzystać ze wszystkiego, co dowolna aplikacja na tej maszynie udostępnia publicznie w sieci WWW, łącznie z prawdziwą aplikacją.

Zasady obejmują kontenery. Terminal forka ma własne ustawienie: `--egress-shells bound`, które jest domyślne, trzyma go pod tymi samymi zasadami. Zostaw je tak, gdy w forku pracuje agent AI.

Kontener w forku używa `--network host` lub `none`. Inne sieci Docker są odrzucane, dopóki sieć forka jest ograniczona.

## Workery w forku

Fork wstrzymuje usługi, które wysyłają pocztę, uruchamiają zadania według harmonogramu lub przetwarzają kolejkę. `renet compose up` je pomija, a Docker odmawia każdego innego ich uruchomienia. Jeśli `up()` potrzebuje którejś z nich, na przykład przez `renet compose exec worker`, kończy się błędem i podaje nazwę usługi. Własne polecenie nadal można uruchomić w obrazie workera, na przykład migrację: `renet compose run worker bin/migrate`. Usługa jest rozpoznawana na dwa sposoby:

- Ma etykietę `rediacc.park`.
- Jej nazwa zawiera jako całe słowo jedno z tych: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Liczba mnoga lub liczba za słowem też się liczy, jak w `mail-worker-2` lub `webhooks`. Liczy się również `mail`, po którym następuje inne słowo, jak w `mail-sender`. Część słowa się nie liczy: `micronaut` działa dalej.

Usługa, która nie zostanie rozpoznana, nie jest wstrzymywana, nawet jeśli sama wysyła pocztę. Nadaj jej etykietę `rediacc.park`, aby ją wskazać. I odwrotnie: usługa, która ma tylko nazwę workera, na przykład broker komunikatów o nazwie `queue`, potrzebuje etykiety `rediacc.park: none`, aby wystartować.

`rdc repo policy set orders:test --workers run` pozwala im działać w tym jednym forku od jego następnego uruchomienia, a `--workers held` ponownie je wstrzymuje. Sieć forka pozostaje taka, jak mówią jego zasady, więc mailer działający przy `registry` nadal nie dosięga żadnego serwera pocztowego. Tylko człowiek przy terminalu może nakazać `run`. Polecenie odmawia agentowi AI, skryptowi i opcji `--yes`.

Na klastrze Kubernetes następne uruchomienie wznawia CronJoby i workery, które zatrzymał Rediacc. CronJob wstrzymany przez kogoś innego pozostaje wstrzymany, a polecenie go wymienia. Zasady sieciowe forka nie obejmują klastra: `--egress` nie ma wpływu na jego pody.

| Co dzieje się z forkiem | Jego zasady sieciowe i jego workery |
|---|---|
| Ponowny fork lub push na inną maszynę | Nowa kopia zaczyna z `registry` i `held` |
| Przeniesienie przez `rdc repo migrate` | Jedno i drugie przenosi się razem z nim. Gdy przeniesienia nie zleca człowiek, workery pozostają wstrzymane, a otwarta sieć nie przenosi się razem z nim. Jeśli człowiek ustawił jedno z nich na każdej z dwóch maszyn, liczy się węższe z ustawień |
| Promowanie | Aplikacja jest oryginałem i uruchamia swoje workery. Jej stare dane stają się forkiem z `registry` i `held` |

## Forki utworzone starszą wersją

Fork utworzony starszą wersją nie ma jeszcze zasad, a ktoś może na co dzień z nim pracować. Po aktualizacji maszyny każdy fork jest sprawdzany jeden raz:

| Fork w tym momencie | Co się dzieje |
|---|---|
| Działa | Zostaje bez zmian: otwarty, ze swoimi workerami |
| Zatrzymała go awaria lub restart i ma autostart | To samo |
| Nie działa | Przy następnym uruchomieniu dostaje `registry` i `held`, a uruchomienie informuje, że wcześniej był otwarty |
| Nie działa, a jego własna licencja lub jego wpis na maszynie mówi, że to aplikacja | Nic, chyba że jego obraz pokazuje, że został skopiowany z aplikacji. `rdc` go wymienia i pyta przy jego następnym uruchomieniu z terminala |

Maszyna po restarcie niczego nie sprawdza. Fork, który uruchamia się sam, działa jak dotąd, dopóki `rdc` nie zacznie znów pracować z tą maszyną.

Dopóki człowiek nie rozstrzygnie o takim forku, `rdc machine status` i `rdc repo list` go wymieniają. Rozstrzygnij raz:

- `rdc repo policy set orders:test --egress open --workers run` zostawia go otwartym.
- `rdc repo policy set orders:test --egress registry --workers held` zamyka go szczelnie.

## Fork czy przywrócona aplikacja

O repozytorium utworzonym przez `rdc repo fork` wiadomo, że jest forkiem. Kopia zapasowa wygląda tak samo, niezależnie od tego, czy stanie się kopią, czy samą aplikacją. Kopia zaczyna z ograniczeniami, jak fork, a z kopii zapasowej forka zawsze powstaje kopia. W przypadku kopii zapasowej aplikacji `rdc backup restore` najpierw sprawdza, czy aplikacja nadal jest na swojej maszynie:

| Aplikacja | W terminalu | W skrypcie |
|---|---|---|
| Nadal jest na swojej maszynie | Pojawia się pytanie. Enter oznacza kopię | Kopia, aby nic nie wysłało swojej poczty dwa razy |
| Nie ma jej już na tej maszynie | Pojawia się pytanie. Enter oznacza samą aplikację | Sama aplikacja |
| Jest na maszynie, która nie odpowiada | Pojawia się pytanie. Enter oznacza samą aplikację | Sama aplikacja, z ostrzeżeniem |

`--lineage fork` lub `--lineage original` rozstrzyga to z góry. Gdy maszyna nie odpowiada, konsola internetowa prosi o ten wybór, a agent AI dostaje odmowę. Agent AI może podać tylko `fork`. Sama aplikacja startuje z otwartą siecią i ze wszystkimi swoimi workerami.

Repozytorium przywrócone lub przesłane wcześniej do tagu istniejącej aplikacji, na przykład `orders:old`, może być jednym albo drugim. Dopóki ktoś nie powie, czym jest, zachowuje swoją sieć i swoje workery, a każde uruchomienie wypisuje ostrzeżenie. Powiedz to raz:

- `rdc repo policy set orders:old --lineage original` dla prawdziwej aplikacji.
- `rdc repo policy set orders:old --lineage fork` dla kopii.

Tylko człowiek przy terminalu może to powiedzieć. Polecenie odmawia agentowi AI, skryptowi i opcji `--yes`, i wtedy niczego nie zmienia. Nazwanie go kopią pozwala też agentom AI zmieniać je lub usuwać jak każdy inny fork, dlatego polecenie pyta, zanim to zrobi.

Wcześniej człowiek może także ograniczyć jego sieć przez `--egress`. To, co ustawiono dla forka, obowiązuje nadal, gdy maszyna straci swój zapis o tym: fork, który wstrzymywał swoje workery, wstrzymuje je dalej.

`rdc machine status <machine>` pokazuje zasady każdego forka, czy jego workery działają oraz kto i kiedy to ustalił. Wymienia każde repozytorium, które wciąż czeka na odpowiedź. Te reguły obowiązują dla tego, co jest zlecane przez `rdc`. Kto jest rootem na maszynie, nie jest nimi związany, więc dostęp roota należy się tylko osobom, które mogą o tym decydować.

## Powiązane

- [Repozytoria](/pl/docs/repositories)
- [Pamięć masowa i rozmiar repozytorium](/pl/docs/repositories-storage)
- [Usługi](/pl/docs/services)
