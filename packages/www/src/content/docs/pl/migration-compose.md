---
title: "Migracja plików Compose"
description: "Dostosuj docker-compose.yml do repozytorium Rediacc: sieć hosta, nazwy usług i automatyczne wiązanie adresów."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: pl
sourceHash: "c83e1490d45712ec"
---

# Migracja plików Compose

Każde repozytorium ma własnego demona Docker, a każda jego usługa dostaje własny adres. Plik compose napisany dla zwykłej instalacji Dockera wymaga usunięcia kilku rzeczy, zanim zadziała z `renet compose`, czyli poleceniem agenta Rediacc, które uruchamia usługi. Niczego nie trzeba dodawać.

`rdc repo import-check` wypisuje zmiany, których wymaga plik compose, sprawdzając go według reguł stosowanych przez repozytorium. Zobacz [Najpierw sprawdź aplikację](/pl/docs/migration#check-the-app-first).

## Przed i po

Plik tradycyjny:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Plik w repozytorium:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Co się zmienia

1. **Usuń mapowania `ports:`.** Sieć hosta je ignoruje. Aby udostępnić usługę przez HTTP, dodaj etykietę `rediacc.service_port`. Przekierowanie TCP i UDP korzysta z `rediacc.tcp_ports` i `rediacc.udp_ports`.
2. **Usuń `network_mode`.** `renet compose` ustawia sieć hosta dla każdej usługi.
3. **Zostaw zasady restartu.** Są obsługiwane automatycznie, a zatrzymane kontenery przywraca watchdog.
4. **Łącz się po nazwie usługi.** Każda nazwa usługi rozwiązuje się na właściwy adres wewnątrz repozytorium, na przykład `postgres` lub `redis`. Surowe adresy IP w ciągach połączeń, zwłaszcza zapisane w bazach danych lub plikach konfiguracji, psują izolację forków. Nazwy rozwiązują się poprawnie w każdym forku.
5. **Nie zmieniaj wiązania.** Usługa może nasłuchiwać na `0.0.0.0` lub `localhost`, a i tak trafi na własny adres. Konflikty portów między repozytoriami nie mogą wystąpić.

Adres usługi jest też dostępny jako `{SERVICE}_IP`: nazwa usługi wielkimi literami, z łącznikami zastąpionymi podkreśleniami. Usługa `listmonk-app` staje się `LISTMONK_APP_IP`. Jawne wiązanie z tym adresem jest opcjonalne.

## Zablokowane ustawienia

`privileged: true`, `pid: host`, `ipc: host` i montowania bind ścieżek systemowych hosta są odrzucane. Nie ustawiaj etykiet, które wstrzykuje `renet compose`, takich jak `rediacc.service_ip`. Etykiety ustawiane ręcznie wymienia strona [Etykiety routingu](/pl/docs/networking-labels).

## Sprawdź wynik

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Jeśli usługa działa nieprawidłowo, upewnij się, że została uruchomiona przez `renet compose`, a nie przez `docker compose`.

## Powiązane

- [Przewodnik po migracji](/pl/docs/migration)
- [Sieć usług](/pl/docs/services-networking): przydzielanie adresów
- [Sieć](/pl/docs/networking): trasy i domeny
- [Zasady Rediacc](/pl/docs/rules-of-rediacc)
