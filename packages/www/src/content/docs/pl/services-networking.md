---
title: "Sieć usług"
description: "Jak usługi otrzymują własne adresy IP, jak kontenery łączą się ze sobą po nazwie i jak działają zasady restartu."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: pl
sourceHash: "3cc17f5ccb1ce400"
---

# Sieć usług

Każde repozytorium otrzymuje własny prywatny zakres adresów, a każda usługa własny adres w tym zakresie. Usługi w różnych repozytoriach mogą używać tych samych portów bez konfliktów, ale nie mogą się ze sobą łączyć. Jak usługi są udostępniane przez reverse proxy, opisuje strona [Sieć](/pl/docs/networking).

## Mapa usług

Plik `.rediacc.json` w katalogu głównym repozytorium przypisuje każdej nazwie usługi **slot**, a każdy slot to jeden adres w zakresie repozytorium:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Pliku nie trzeba pisać ręcznie. `rdc repo up` przeszukuje każdy katalog z plikiem Rediaccfile w poszukiwaniu pliku compose (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` lub `compose.yaml`), dodaje nowe usługi do następnego wolnego slotu i zapisuje wynik.

Jedno repozytorium mieści do 61 usług (sloty od 0 do 60). Slot zachowuje swój adres przez cały okres istnienia repozytorium, więc po wdrożeniu nie zmieniaj przypisania slotów.

Każdy adres jest przekazywany do Rediaccfile jako `{SERVICE}_IP`, z nazwą wielkimi literami i łącznikami zamienionymi na podkreślenia: `listmonk-app` staje się `LISTMONK_APP_IP`.

## Używanie usług w compose

`renet compose`, polecenie, którym Rediaccfile uruchamia usługi, ustawia sieć hosta dla każdej usługi. Nie dodawaj ręcznie `network_mode: host`. Usługa może nasłuchiwać na `0.0.0.0` lub `localhost`, a i tak znajdzie się pod własnym adresem. Aby połączyć się z inną usługą, użyj jej **nazwy usługi**, która jest rozwiązywana na właściwy adres, także w forkach.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Nie wstawiaj `${POSTGRES_IP}` do ciągów połączeń przechowywanych w bazach danych ani w plikach konfiguracji. Zapisuje to na stałe surowy adres IP, łamie izolację forków i nie przechodzi walidacji.

Forki otrzymują trasy pod subdomeną oryginału: `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Domeny własne są dla forków pomijane.

## Zasady restartu

`restart: always`, `unless-stopped` i `on-failure` można bezpiecznie zostawić w compose. Rediacc zastępuje je w działających kontenerach przez `restart: no`, aby własny restart Dockera nie wznowił kontenera z nieaktualnego stanu podczas tworzenia punktu kontrolnego i przywracania. Pierwotna wartość jest zapisana w `.rediacc.json` pod `services.<name>.restart_policy`, a watchdog na poziomie maszyny restartuje zatrzymane kontenery zgodnie z nią.

- Watchdog czeka 30 sekund po zatrzymaniu, aby nie walczyć z operatorem, który właśnie wykonał `docker stop`.
- `on-failure` restartuje tylko po wyjściu z kodem innym niż zero. Czyste zatrzymanie (kod 0) nie jest błędem i kontener pozostaje zatrzymany.
- Kontenery zatrzymane celowo na potrzeby zimnej kopii zapasowej są potem uruchamiane ponownie niezależnie od zasad.
- `docker inspect` zawsze pokazuje `no`. Faktycznie obowiązuje zasada zapisana w `.rediacc.json`.
- Nieaktualną zapisaną zasadę poprawisz, uruchamiając ponownie `rdc repo up`, które tworzy kontener od nowa.

## Sieć bridge jest wyłączona

Demon Docker w repozytorium nie ma sieci bridge. Zwykłe `docker run <image>` w powłoce repozytorium uruchomi kontener, ale bez DNS i bez dostępu wychodzącego, ponieważ inaczej omijałby on izolację między repozytoriami. Do usług używaj `renet compose`. Przy doraźnym debugowaniu podaj `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Powiązane

- [Usługi](/pl/docs/services)
- [Sieć](/pl/docs/networking)
- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
