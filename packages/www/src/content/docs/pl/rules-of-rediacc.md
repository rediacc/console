---
title: "Zasady Rediacc"
description: "Konwencje, których aplikacja musi przestrzegać, aby działać w repozytorium Rediacc: Rediaccfile, compose, wdrożenie i częste błędy."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: pl
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Zasady Rediacc

Każde repozytorium działa w izolowanym środowisku z własnym demonem Docker, zaszyfrowanym woluminem i wydzielonym zakresem adresów. Aplikacja, która przestrzega zasad z tej strony, działa tam bez zmian. Sieć, pamięć masowa, migracja na żywo i bezpieczeństwo mają własne strony.

## Rediaccfile

- Każde repozytorium potrzebuje pliku `Rediaccfile`, skryptu bash z funkcjami cyklu życia.
- `up()` uruchamia usługi, a `down()` je zatrzymuje. `info()` jest opcjonalna i podaje status.
- Plik jest wczytywany poleceniem source, więc może korzystać zarówno ze zmiennych powłoki, jak i ze zmiennych środowiskowych.

| Zmienna | Opis |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Katalog główny zamontowanego repozytorium |
| `REDIACC_NETWORK_ID` | Identyfikator izolowanego środowiska repozytorium |
| `REDIACC_REPOSITORY` | GUID repozytorium |
| `{SVCNAME}_IP` | Adres usługi, z nazwą usługi pisaną wielkimi literami |

Minimalny przykład:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Używaj `renet compose`, nigdy `docker compose`.** To polecenie agenta Rediacc na maszynie. Stosuje izolację sieci, sieć hosta, adresy dla poszczególnych usług i etykiety usług.
- **Nie ustawiaj `network_mode`.** Sieć hosta jest wymuszana dla każdej usługi.
- **Nie ustawiaj etykiet, które dodaje `renet compose`**, takich jak `rediacc.service_ip`. Etykiety ustawiane ręcznie wymienia strona [Etykiety routingu](/pl/docs/networking-labels).
- **Mapowania `ports:` są ignorowane.** Dodaj `rediacc.service_port` dla trasy HTTP (usługa bez tej etykiety jej nie dostaje), a `rediacc.tcp_ports` lub `rediacc.udp_ports`, aby przekierować inne porty.
- **Nie uruchamiaj usług zwykłym `docker run`.** Taki kontener jest usuwany po ponownym uruchomieniu maszyny lub zatrzymaniu repozytorium, razem ze wszystkim, co zapisał poza woluminem Dockera. Usługi Compose uruchamiane przez `up()` są tworzone od nowa przy następnym starcie.
- **Polityki restartu są bezpieczne.** Są zarządzane automatycznie, a zatrzymane kontenery są przywracane do działania.
- **Niebezpieczne ustawienia są odrzucane.** `privileged: true`, `pid: host`, `ipc: host` i montowanie katalogów systemowych hosta kończą się błędem, zarówno w compose, jak i przez API Dockera.

W każdym kontenerze `SERVICE_IP` zawiera jego własny adres, a `REDIACC_NETWORK_ID` identyfikator środowiska repozytorium.

## Wdrożenie

| Polecenie | Efekt |
|---------|--------|
| `rdc repo up` | W razie potrzeby montuje wolumin, a potem uruchamia `up()` |
| `rdc repo down` | Uruchamia `down()`; `--unmount` dodatkowo zatrzymuje Docker aplikacji i blokuje wolumin |
| `rdc repo fork` | Tworzy izolowaną kopię z własnym GUID i środowiskiem, gotową w kilka sekund przy każdym rozmiarze, ponieważ współdzieli niezmienione dane z oryginałem |
| `rdc repo promote <fork>` | Zastępuje dane oryginału danymi forka, zachowując jego tożsamość; stare dane zostają jako fork zapasowy, a `promote` na nim cofa zmianę |

Po wdrożeniu `repo up` i `repo fork --up` wypisują wzór adresu URL dla każdej usługi oznaczonej `rediacc.service_port`. Trasy zaczynają działać kilka sekund później. Ostrzeżenie „Proxy is not running” w środowiskach deweloperskich ma charakter informacyjny.

Promowanie przetestowanego forka to bezpieczna droga aktualizacji: utwórz fork, zaktualizuj go, zweryfikuj, a potem wypromuj.

## Częste błędy

| Błąd | Zamiast tego |
|---------|---------|
| `docker compose` w pliku Rediaccfile | `renet compose` |
| `privileged: true` | Niepotrzebne. Usługa prosi o pojedyncze capabilities [etykietą lub przez `cap_add`](/pl/docs/services-privileges#capability-labels) |
| Adresy IP wpisane wprost w zapisanej konfiguracji | Nazwy usług, które w każdym forku rozwiązują się poprawnie |
| `rdc term connect -c`, aby obejść niedziałające polecenie | Zgłoś błąd poleceniem `rdc feedback report` |
| Pozostałości po usunięciu w starym stylu | `rdc machine prune <machine>` |

## Powiązane

- [Zasady sieci](/pl/docs/rules-of-rediacc-networking): adresy, trasy i pamięć masowa
- [Zasady migracji na żywo](/pl/docs/rules-of-rediacc-criu): punkty kontrolne i przywracanie
- [Zasady bezpieczeństwa](/pl/docs/rules-of-rediacc-security): szyfrowanie, piaskownica i polityki hosta
- [Usługi](/pl/docs/services)
- [Przewodnik po migracji](/pl/docs/migration)
