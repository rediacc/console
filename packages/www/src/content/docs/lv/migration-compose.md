---
title: "Compose failu migrēšana"
description: "Pielāgojiet docker-compose.yml Rediacc repozitorijam: resursdatora tīkls, pakalpojumu nosaukumi un automātiska piesaiste."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: lv
sourceHash: "c83e1490d45712ec"
---

# Compose failu migrēšana

Katrs repozitorijs darbina savu Docker dēmonu, un katrs tā pakalpojums saņem savu adresi. Parastam Docker rakstītā compose failā pirms palaišanas ar `renet compose`, Rediacc aģenta komandu, kas palaiž pakalpojumus, jāizdzēš dažas rindas. Nekas nav jāpievieno.

`rdc repo import-check` uzskaita izmaiņas, kas compose failam vajadzīgas, pārbaudot to pēc noteikumiem, ko piemēro repozitorijs. Skatiet [Vispirms pārbaudiet lietotni](/lv/docs/migration#check-the-app-first).

## Pirms un pēc

Ierastais fails:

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

Repozitorija fails:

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

## Kas mainās

1. **Noņemiet `ports:` kartējumus.** Resursdatora tīkls tos neņem vērā. Lai pakalpojumu darītu pieejamu ar HTTP, pievienojiet etiķeti `rediacc.service_port`. TCP un UDP pāradresācijai izmanto `rediacc.tcp_ports` un `rediacc.udp_ports`.
2. **Noņemiet `network_mode`.** `renet compose` katram pakalpojumam iestata resursdatora tīklu.
3. **Paturiet restartēšanas politikas.** Tās apstrādā automātiski, un apturētos konteinerus atjauno uzraudzības process (watchdog).
4. **Savienojieties pēc pakalpojuma nosaukuma.** Katrs pakalpojuma nosaukums repozitorijā norāda uz pareizo adresi, piemēram, `postgres` vai `redis`. Tiešas IP adreses savienojuma virknēs, īpaši datubāzēs vai konfigurācijas failos saglabātās, pārkāpj atzarojumu izolāciju. Nosaukumi katrā atzarojumā norāda uz pareizo adresi.
5. **Piesaisti atstājiet, kā ir.** Pakalpojums var klausīties adresē `0.0.0.0` vai `localhost` un tomēr nonāk savā adresē. Portu konflikti starp repozitorijiem nevar rasties.

Pakalpojuma adrese pieejama arī kā `{SERVICE}_IP`: pakalpojuma nosaukums ar lielajiem burtiem, defises aizstātas ar pasvītrām. Pakalpojums `listmonk-app` kļūst par `LISTMONK_APP_IP`. Piesaistīt pakalpojumu tieši šai adresei nav obligāti.

## Bloķētie iestatījumi

`privileged: true`, `pid: host`, `ipc: host` un resursdatora piesaistes montējumus sistēmas ceļos noraida. Neiestatiet etiķetes, ko pievieno `renet compose`, piemēram, `rediacc.service_ip`. Ar roku iestatāmās etiķetes ir uzskaitītas lapā [Maršrutēšanas etiķetes](/lv/docs/networking-labels).

## Rezultāta pārbaude

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Ja pakalpojums nedarbojas pareizi, pārliecinieties, ka tas palaists ar `renet compose`, nevis `docker compose`.

## Saistītās lapas

- [Migrācijas ceļvedis](/lv/docs/migration)
- [Pakalpojumu tīkls](/lv/docs/services-networking) par adrešu piešķiršanu
- [Tīkls](/lv/docs/networking) par maršrutiem un domēniem
- [Rediacc noteikumi](/lv/docs/rules-of-rediacc)
