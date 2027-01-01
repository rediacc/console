---
title: "Problēmu novēršana: Docker"
description: "Ko darīt, ja konteineri ir nepareizajā Docker dēmonā, konteineram nav tīkla vai repozitorija dēmons nedarbojas pēc Rediacc aģenta jaunināšanas."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: lv
sourceHash: "baaa161ad9ff5978"
---

# Problēmu novēršana: Docker

Katrs repozitorijs darbina savu Docker dēmonu, izolētu no resursdatora un citiem repozitorijiem. Lielākā daļa Docker pārsteigumu rodas tāpēc, ka komanda nonāk pie nepareizā dēmona, vai šīs izolācijas dēļ.

## Docker komandas izmanto nepareizo dēmonu

Katram repozitorijam ir savs Docker dēmons. Docker komandas izpildiet repozitorija čaulā, kas izvēlas pareizo dēmonu:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Konteineri, kas parādās resursdatora paša Docker, parasti rodas no `sudo docker` failā Rediaccfile. `sudo` atmet vidi, kas izvēlas repozitorija dēmonu, un Rediacc šo izsaukumu bloķē. Noņemiet `sudo`: Rediaccfile funkcijas jau darbojas ar vajadzīgajām privilēģijām.

## `docker run` konteinerā nav tīkla

Konteineram, ko repozitorija čaulā palaiž ar parastu `docker run`, nav maršrutējama tīkla, tāpēc `apt update`, `pip install` un `curl` neizdodas DNS dēļ. Tā ir iecerēts: repozitoriji ir izolēti cits no cita, un ar `renet compose` palaistie pakalpojumi saņem savas adreses. Vienreizējam konteineram pievienojiet `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Produkcijas vides pakalpojumiem lietojiet Rediaccfile ([Pakalpojumi](/lv/docs/services)).

## Dēmons nedarbojas pēc Rediacc aģenta jaunināšanas

Repozitorija Docker konfigurāciju katrā palaišanā izveido no jauna, tāpēc migrācija nav vajadzīga. Restartējiet repozitoriju dēmonus pa vienam, lai tie izmantotu instalēto versiju. Tiek restartēti arī katra repozitorija konteineri:

```bash
rdc machine restart-services server-1 --include-docker
```

Ja viens repozitorijs joprojām nedarbojas, apturiet un palaidiet to, tad izlasiet ierīces konstatējumus:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Saistītās lapas

- [Problēmu novēršana](/lv/docs/troubleshooting)
- [Pakalpojumi](/lv/docs/services)
