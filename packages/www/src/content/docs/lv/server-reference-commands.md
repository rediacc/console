---
title: "Servera uzziņa: komandas"
description: "rdc komandas repozitorijiem, compose, dēmoniem, starpniekserverim, statusam, kontrolpunktiem un uzturēšanai serverī, kā arī dažas komandas, ko izpilda pašā serverī."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: lv
sourceHash: "7cddf6671a5237c9"
---

# Servera uzziņa: komandas

Katram servera uzdevumam ir `rdc` komanda, ko izpilda no darbstacijas. Tā izmanto vajadzīgos piekļuves datus un pati nosaka ierīci. Dažas komandas izpilda pašā serverī, failā Rediaccfile vai root čaulā, ko atver ar `rdc term connect`. Visus karodziņus parāda `--help`. Darbplūsmas skatiet lapā [Servera uzziņa](/lv/docs/server-reference).

## Repozitoriji

| Uzdevums | Komanda |
|---|---|
| Saraksts | `rdc repo list -m server-1` |
| Informācija | `rdc repo status my-app` |
| Izveidot | `rdc repo create my-app -m server-1 --size 2G` |
| Palaist (piemontēt, tad `up()`) | `rdc repo up my-app` |
| Apturēt (`down()`) | `rdc repo down my-app` |
| Atzarot (gatavs dažās sekundēs neatkarīgi no lieluma) | `rdc repo fork my-app --tag {tag}` |
| Palielināt darbības laikā | `rdc repo expand my-app --size 4G` |
| Dzēst ar visiem datiem | `rdc repo delete my-app` |

## Compose un Docker

Failā Rediaccfile `up()` un `down()` palaiž un aptur pakalpojumus ar `renet compose`, kas ir Rediacc aģenta komanda serverī:

```bash
renet compose -- up -d
renet compose -- down
```

No darbstacijas lasiet žurnālus un izpildiet komandas konteinerā ar `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Compose izpildiet no direktorija, kurā ir `docker-compose.yml`.

## Statuss

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Dēmoni

Katram repozitorijam ir savs Docker dēmons, ko palaiž un aptur kopā ar repozitoriju:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Starpniekserveris

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Serverī `sudo renet proxy status`, `sudo renet proxy routes` un `sudo renet proxy health` ziņo par starpniekserveri, tā maršrutiem un to stāvokli. Maršruti rodas no konteineru etiķetēm. Skatiet [Tīkls](/lv/docs/networking).

## Kontrolpunkti

Kontrolpunkts saglabā strādājošu konteineru stāvokli, lai atzarojums vai atjaunošana tos varētu atsākt no vietas, kur tie bija. Izveidojiet to atzarošanas laikā:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Atzarojums atsāk saglabātos procesus pirmajā `rdc repo up`. Atmiņas attēlu atjauno tikai tad, ja kopš tā uzņemšanas diskā nekas nav darbināts. Citādi lietotne startē no sava diska, un rdc par to paziņo. Skatiet [Noteikumi migrācijai darbības laikā](/lv/docs/rules-of-rediacc-criu).

## Rezerves kopijas

Lietojiet `rdc backup snapshot` un `rdc repo push` vai `rdc repo pull`. Tās pārvalda piekļuves datus un nosaka ierīci. Skatiet [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore).

## Uzturēšana

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Failu sistēmas smilškaste

Čaulas sesijas, kas atvērtas repozitorijā ar `rdc term connect my-app` vai `rdc vscode connect my-app`, var piekļūt tikai šī repozitorija failiem. Ierobežojumu piemēro serveris, un nekas nav jākonfigurē.

## Hub

`renet hub` instalē un pārvalda katra lietotāja vides serverī. Skatiet [Hub](/lv/docs/hub).

## Saistītās lapas

- [Servera uzziņa](/lv/docs/server-reference)
- [Servera uzziņa: krātuve](/lv/docs/server-reference-storage)
- [CLI un servera aģents](/lv/docs/cli-and-server-agent)
