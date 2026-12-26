---
title: "Servera uzziņa"
description: "Kur atrodas repozitoriju faili, kuri fona pakalpojumi uztur repozitoriju darbību un ikdienas uzdevumi Rediacc serverī."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: lv
sourceHash: "8a22892414c7dfef"
---

# Servera uzziņa

Šajā lapā aprakstīts, ko Rediacc serveris piedāvā, kad uzdevumam vajag vairāk par ikdienas `rdc` komandām: kur atrodas repozitoriju faili, kas uztur repozitoriju darbību un kā veikt biežākos uzdevumus. Lielāko daļu darba veic no darbstacijas ar `rdc`. Par kopējo uzbūvi skatiet [Arhitektūra](/lv/docs/architecture), bet par abām Rediacc daļām [CLI un servera aģents](/lv/docs/cli-and-server-agent).

## Mapju izkārtojums

Datu krātuvē ir visi ierīces repozitoriji, pēc noklusējuma mapē `/mnt/rediacc`. Repozitorija faili ir nolasāmi tikai tad, kad tas ir piemontēts, un čaula, kas atvērta ar `rdc term connect my-app`, sākas tā iekšienē. Katram pakalpojumam ir sava mape:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker attēli, sējumi un konteineru dati arī glabājas repozitorijā, tāpēc tie ir šifrēti kopā ar to un ceļo ar to rezerves kopijās un atzarojumos.

## Systemd pakalpojumi

Rediacc aģents darbojas ierīcē kā fona pakalpojumi, un normālā darbā tam uzmanība nav jāpievērš. Tie:

- Katram piemontētam repozitorijam darbina vienu izolētu Docker dēmonu.
- Uztur reversā starpniekservera maršrutus sinhronus ar palaistajiem konteineriem.
- Startējot sistēmu, piemontē automātiski palaižamos repozitorijus un ik pēc dažām minūtēm restartē tos, kas apstājušies.

`rdc machine status server-1` tos parāda, bet `rdc machine health server-1` ziņo par pakalpojumu, kas nedarbojas. Pēc atjaunināšanas `rdc machine restart-services server-1` pārceļ tos uz jauno versiju. Skatiet [Automātiska palaišana pēc ierīces ieslēgšanas](/lv/docs/services-autostart).

## Biežākie uzdevumi

### Komandas izpilde konteinerā

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Pakalpojumu izveide no jauna pēc konfigurācijas izmaiņām

Darbstacijā vēlreiz izpildiet `rdc repo up`:

```bash
rdc repo up my-app
```

Mainītie konteineri tiek izveidoti no jauna. Repozitorija čaulā `renet compose -- up -d`, kas izpildīta mapē ar `docker-compose.yml`, dara to pašu vienam pakalpojumam.

### Kurš dēmons darbina konteineru

```bash
rdc machine status server-1
```

Atskaitē uzskaitīts katrs repozitorijs ar tā konteineriem. `rdc repo status my-app` parāda tikai vienu repozitoriju.

### Repozitorija izveide un palaišana

1. Izveidojiet to. Repozitoriji pēc noklusējuma ir šifrēti:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Pievienojiet repozitorijam `docker-compose.yml` un `Rediaccfile`.
3. Palaidiet to:

   ```bash
   rdc repo up my-app
   ```

## Padomi

- Palaidiet compose no mapes, kurā ir `docker-compose.yml`.
- Pēc izvietošanas nekad nemainiet pakalpojuma adreses vietu (slot) failā `.rediacc.json`.
- Laiku pa laikam izpildiet `rdc machine prune server-1 --dry-run`, lai atrastu pamestus resursus.
- Pirms riskantām izmaiņām izveidojiet rezerves kopijas momentuzņēmumu (`rdc backup snapshot`).
- Zaudējot repozitorija paroli, zaudē tā datus.

## Saistītās lapas

- [Servera uzziņa: komandas](/lv/docs/server-reference-commands)
- [Servera uzziņa: krātuve](/lv/docs/server-reference-storage)
- [Tīkls](/lv/docs/networking)
- [Hub](/lv/docs/hub)
