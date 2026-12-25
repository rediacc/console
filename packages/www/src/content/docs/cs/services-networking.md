---
title: "Sítě služeb"
description: "Jak služby dostávají vlastní IP adresy, jak se kontejnery navzájem najdou podle názvu a jak se chovají pravidla restartování."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: cs
sourceHash: "3cc17f5ccb1ce400"
---

# Sítě služeb

Každý repozitář dostane vlastní soukromý rozsah adres a každá služba v něm vlastní adresu. Služby v různých repozitářích mohou bez konfliktů používat stejné porty a navzájem na sebe nedosáhnou. Jak se služby zpřístupňují přes reverzní proxy, popisuje stránka [Síť](/cs/docs/networking).

## Mapa služeb

Soubor `.rediacc.json` v kořeni repozitáře přiřazuje každému názvu služby **slot** a každý slot je jedna adresa v rozsahu repozitáře:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Soubor nemusíte psát ručně. `rdc repo up` v každém adresáři s Rediaccfile hledá soubor compose (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` nebo `compose.yaml`), nové služby přidá do dalšího volného slotu a výsledek uloží.

Jeden repozitář pojme až 61 služeb (sloty 0 až 60). Slot si svou adresu drží po celou dobu existence repozitáře, proto po nasazení přiřazení slotů neměňte.

Každá adresa se exportuje do Rediaccfile jako `{SERVICE}_IP`, s názvem velkými písmeny a pomlčkami nahrazenými podtržítky: z `listmonk-app` je `LISTMONK_APP_IP`.

## Použití služeb v compose

`renet compose`, příkaz, kterým Rediaccfile spouští služby, nastaví každé službě síť hostitele. `network_mode: host` ručně nepřidávejte. Služba může naslouchat na `0.0.0.0` nebo `localhost` a přesto skončí na své vlastní adrese. K jiné službě se připojujte pomocí jejího **názvu služby**, který se přeloží na správnou adresu, a to i ve forcích.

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

Nevkládejte `${POSTGRES_IP}` do připojovacích řetězců uložených v databázích nebo konfiguračních souborech. Natrvalo by se tím uložila konkrétní IP adresa, porušila by se izolace forků a ověření selže.

Forky dostávají trasy pod subdoménou původního repozitáře, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Vlastní domény se u forků nepoužijí.

## Pravidla restartování

`restart: always`, `unless-stopped` a `on-failure` můžete v compose bez obav ponechat. Rediacc je na běžících kontejnerech nahrazuje hodnotou `restart: no`, aby Docker svým vlastním restartem nemohl během vytváření a obnovení checkpointu spustit kontejner ze zastaralého stavu. Původní hodnota se ukládá v `.rediacc.json` pod `services.<name>.restart_policy` a hlídací proces na úrovni stroje podle ní restartuje zastavené kontejnery.

- Hlídací proces po zastavení čeká 30 sekund, aby nešel proti obsluze, která právě spustila `docker stop`.
- `on-failure` restartuje jen po nenulovém návratovém kódu. Čisté zastavení (kód 0) není selhání a kontejner zůstane zastavený.
- Kontejnery záměrně zastavené kvůli studené záloze se potom restartují bez ohledu na své pravidlo.
- `docker inspect` vždy ukazuje `no`. Skutečný záměr je uložené pravidlo v `.rediacc.json`.
- Zastaralé uložené pravidlo opravíte novým spuštěním `rdc repo up`, které kontejner vytvoří znovu.

## Sítě typu bridge jsou vypnuté

Démon Docker repozitáře nemá žádnou síť bridge. Obyčejný `docker run <image>` v shellu repozitáře se spustí, ale kontejner nemá DNS ani odchozí přístup, protože by jinak obcházel izolaci mezi repozitáři. Pro služby používejte `renet compose`. Pro jednorázové ladění přidejte `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Související

- [Služby](/cs/docs/services)
- [Síť](/cs/docs/networking)
- [Zálohování a obnova](/cs/docs/backup-restore)
