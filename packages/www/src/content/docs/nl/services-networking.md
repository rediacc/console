---
title: "Netwerk van diensten"
description: "Hoe diensten een eigen IP-adres krijgen, hoe containers elkaar op naam bereiken en hoe het herstartbeleid werkt."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: nl
sourceHash: "3cc17f5ccb1ce400"
---

# Netwerk van diensten

Elke repository krijgt een eigen privéadresbereik, en elke dienst krijgt daarin een eigen adres. Diensten in verschillende repository's kunnen dezelfde poorten zonder conflicten gebruiken en kunnen elkaar niet bereiken. Zie [Netwerken](/nl/docs/networking) voor hoe diensten via de reverse proxy beschikbaar worden.

## De dienstenkaart

`.rediacc.json` in de hoofdmap van de repository koppelt elke dienstnaam aan een **slot**, en elk slot is één adres in het bereik van de repository:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

U hoeft het bestand niet met de hand te schrijven. `rdc repo up` doorzoekt elke map met een Rediaccfile naar een compose-bestand (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` of `compose.yaml`), zet nieuwe diensten in het eerstvolgende vrije slot en bewaart het resultaat.

Eén repository bevat maximaal 61 diensten (slot 0 tot en met 60). Een slot houdt zijn adres zolang de repository bestaat, dus wijzig de toewijzing van slots niet na de deployment.

Elk adres wordt naar de Rediaccfile geëxporteerd als `{SERVICE}_IP`, met de naam in hoofdletters en koppeltekens vervangen door onderstrepingstekens: `listmonk-app` wordt `LISTMONK_APP_IP`.

## De diensten in compose gebruiken

`renet compose`, de opdracht waarmee een Rediaccfile diensten start, zet elke dienst op het hostnetwerk. Voeg `network_mode: host` niet zelf toe. Een dienst kan op `0.0.0.0` of `localhost` luisteren en komt toch op zijn eigen adres uit. Wilt u met een andere dienst verbinden, gebruik dan de **dienstnaam** daarvan. Die verwijst naar het juiste adres, ook in forks.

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

Zet `${POSTGRES_IP}` niet in verbindingsreeksen die in databases of configuratiebestanden worden opgeslagen. Het IP-adres staat dan vast in die gegevens, de isolatie van forks is verbroken en de validatie mislukt.

Forks krijgen routes onder het subdomein van de bovenliggende repository, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Eigen domeinen worden bij forks overgeslagen.

## Herstartbeleid

`restart: always`, `unless-stopped` en `on-failure` kunt u veilig in compose laten staan. Rediacc vervangt ze op de draaiende containers door `restart: no`, zodat de herstartfunctie van Docker zelf tijdens checkpoint en herstel geen container vanuit een verouderde toestand kan hervatten. De oorspronkelijke waarde wordt in `.rediacc.json` onder `services.<name>.restart_policy` opgeslagen, en een watchdog op machineniveau herstart gestopte containers volgens die waarde.

- De watchdog wacht na een stop 30 seconden, zodat hij niet ingaat tegen een beheerder die net `docker stop` heeft uitgevoerd.
- `on-failure` herstart alleen na een exitcode die niet nul is. Een nette stop (exit 0) is geen fout en blijft gestopt.
- Containers die bewust voor een koude back-up zijn gestopt, worden daarna herstart, ongeacht hun beleid.
- `docker inspect` toont altijd `no`. Het opgeslagen beleid in `.rediacc.json` is de werkelijke bedoeling.
- Een opgeslagen beleid dat verouderd is, corrigeert u door `rdc repo up` opnieuw uit te voeren. Daarbij wordt de container opnieuw aangemaakt.

## Bridge-netwerken staan uit

De Docker-daemon van een repository heeft geen bridge-netwerk. Een gewone `docker run <image>` in een shell van de repository start wel, maar de container heeft geen DNS en geen uitgaande toegang, omdat hij anders de isolatie tussen repository's zou omzeilen. Gebruik `renet compose` voor diensten. Geef voor eenmalig debuggen `--network host` mee:

```bash
docker run --rm --network host -it ubuntu bash
```

## Gerelateerd

- [Diensten](/nl/docs/services)
- [Netwerken](/nl/docs/networking)
- [Back-up en herstel](/nl/docs/backup-restore)
