---
title: "Riešenie problémov: Docker"
description: "Opravte kontajnery na nesprávnom démone Docker, kontajnery bez siete a démon repozitára, ktorý zlyháva po aktualizácii agenta Rediacc."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: sk
sourceHash: "baaa161ad9ff5978"
---

# Riešenie problémov: Docker

Každý repozitár má vlastného démona Docker, izolovaného od hostiteľa aj od ostatných repozitárov. Väčšina prekvapení s Dockerom vzniká tým, že príkazy idú nesprávnemu démonovi, alebo z tejto izolácie.

## Príkazy Docker používajú nesprávny démon

Každý repozitár má vlastného démona Docker. Príkazy Docker spúšťajte cez shell repozitára, ktorý vyberie správny démon:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Kontajnery, ktoré sa objavia vo vlastnom Dockeri hostiteľa, zvyčajne pochádzajú zo `sudo docker` v súbore Rediaccfile. `sudo` zahodí prostredie, ktoré vyberá démona repozitára, a Rediacc toto volanie zablokuje. Odstráňte `sudo`: funkcie v súbore Rediaccfile už bežia s oprávneniami, ktoré potrebujú.

## Vnútri `docker run` nie je sieť

Kontajner spustený obyčajným `docker run` v shelli repozitára nemá smerovateľnú sieť, takže `apt update`, `pip install` a `curl` zlyhajú na DNS. Je to zámer: repozitáre sú od seba izolované a služby spustené cez `renet compose` dostanú vlastné adresy. Jednorazovému kontajneru pridajte `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Pre produkčné služby použite súbor Rediaccfile ([Služby](/sk/docs/services)).

## Démon zlyháva po aktualizácii agenta Rediacc

Konfigurácia Dockera v repozitári sa zostavuje nanovo pri každom spustení, takže žiadna migrácia nie je potrebná. Reštartujte démony repozitárov na nainštalovanú verziu, po jednom repozitári. Reštartujú sa tým kontajnery každého repozitára:

```bash
rdc machine restart-services server-1 --include-docker
```

Ak niektorý repozitár stále zlyháva, zastavte ho, znova spustite a potom si prečítajte zistenia o stroji:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Súvisiace

- [Riešenie problémov](/sk/docs/troubleshooting)
- [Služby](/sk/docs/services)
