---
title: "Serverreferentie"
description: "Waar de bestanden van repository's staan, welke achtergronddiensten repository's draaiende houden en alledaagse taken op een Rediacc-server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: nl
sourceHash: "8a22892414c7dfef"
---

# Serverreferentie

Deze pagina behandelt wat een Rediacc-server biedt wanneer een taak meer vraagt dan de alledaagse `rdc`-opdrachten: waar de bestanden van repository's staan, wat repository's draaiende houdt en hoe u veelvoorkomende taken uitvoert. Het meeste werk doet u vanaf een werkstation met `rdc`. Zie [Architectuur](/nl/docs/architecture) voor het ontwerp als geheel, en [De CLI en de serveragent](/nl/docs/cli-and-server-agent) voor de twee delen van Rediacc.

## Mappenstructuur

De datastore bevat alle repository's op de machine, standaard op `/mnt/rediacc`. De bestanden van een repository zijn alleen leesbaar zolang ze is aangekoppeld, en een shell die u met `rdc term connect my-app` opent, start daarbinnen. Elke dienst heeft een eigen map:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker-images, volumes en containergegevens staan ook in de repository, dus ze worden mee versleuteld en gaan mee in back-ups en forks.

## Systemd-diensten

De Rediacc-agent draait als achtergronddiensten op de machine en vraagt bij normaal gebruik geen aandacht. Deze diensten:

- Draaien per aangekoppelde repository één geïsoleerde Docker-daemon.
- Houden de routes van de reverse proxy gelijk met de draaiende containers.
- Koppelen bij het opstarten de repository's met autostart en herstarten elke paar minuten elke autostartrepository die is uitgevallen.

`rdc machine status server-1` toont ze, en `rdc machine health server-1` meldt een dienst die niet draait. Na een upgrade zet `rdc machine restart-services server-1` ze over op de nieuwe versie. Zie [Autostart](/nl/docs/services-autostart).

## Veelvoorkomende taken

### Een opdracht in een container uitvoeren

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Diensten opnieuw aanmaken na een configuratiewijziging

Voer `rdc repo up` opnieuw uit vanaf het werkstation:

```bash
rdc repo up my-app
```

Gewijzigde containers worden opnieuw aangemaakt. In een shell van de repository doet `renet compose -- up -d`, uitgevoerd in de map met `docker-compose.yml`, hetzelfde voor één dienst.

### Uitzoeken welke daemon een container draait

```bash
rdc machine status server-1
```

Het rapport toont elke repository met haar containers. `rdc repo status my-app` beperkt het tot één repository.

### Een repository aanmaken en starten

1. Maak de repository aan. Repository's zijn standaard versleuteld:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Voeg `docker-compose.yml` en een `Rediaccfile` toe aan de repository.
3. Start die:

   ```bash
   rdc repo up my-app
   ```

## Tips

- Voer compose uit vanuit de map die `docker-compose.yml` bevat.
- Wijzig na de deployment nooit het adresslot van een dienst in `.rediacc.json`.
- Voer af en toe `rdc machine prune server-1 --dry-run` uit om achtergebleven resources te vinden.
- Maak vóór riskante wijzigingen een back-upsnapshot (`rdc backup snapshot`).
- Wie het wachtwoord van een repository verliest, verliest haar gegevens.

## Gerelateerd

- [Serverreferentie: opdrachten](/nl/docs/server-reference-commands)
- [Serverreferentie: opslag](/nl/docs/server-reference-storage)
- [Netwerken](/nl/docs/networking)
- [Hub](/nl/docs/hub)
