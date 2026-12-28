---
title: Ātrais sākums
description: Instalējiet rdc, pievienojiet serveri un palaidiet konteinerizētu pakalpojumu šifrētā repozitorijā.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: lv
sourceHash: "221846a8e7bff970"
---

# Ātrais sākums

Rediacc darbina šifrētas, izolētas konteineru vides serveros, kas pieder klientam. Repozitorijs ir viens šifrēts fails diskā; piemontēts tas kļūst par mapi ar savu Docker dēmonu un lietotnes datiem. Šī lapa ved no tīras darbstacijas līdz strādājošam pakalpojumam un tā atzarojumam.

Darbam vajag divus rīkus. `rdc` ir CLI darbstacijā. Rediacc aģents darbojas serverī, un to instalē `rdc machine setup`, tāpēc serverī ar roku nekas nav jāinstalē.

## CLI instalēšana

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` pārbauda rīku kopu un SSH atslēgu. Windows, pakotņu pārvaldnieki un Docker ir aprakstīti lapā [Instalēšana](/lv/docs/installation); servera prasības ir lapā [Prasības](/lv/docs/requirements).

## SSH atslēga komandai rdc

Serverim jāuzticas darbstacijas publiskajai atslēgai.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Servera pievienošana un iestatīšana

Ja jums ir konts, pirms servera pievienošanas izpildiet `rdc auth login` un pēc tam [`rdc vault enable`](/lv/docs/config-storage-sync). Tad konta portālā būs redzami šī datora serveri un lietotnes.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Iestatīšana noskenē resursdatora atslēgas, instalē Rediacc aģentu un izveido šifrēto datu krātuvi. Opcijas ir aprakstītas lapā [Ierīces iestatīšana](/lv/docs/setup).

## Repozitorija izveide un palaišana

1. Izveidojiet 2 GB repozitoriju. Tas tiek piemontēts, un tiek palaists tā Docker dēmons:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Parādiet veidņu sarakstu un izmantojiet vienu no tām. Lai kaut ko varētu palaist, repozitorijam vajag `docker-compose.yml` un `Rediaccfile`:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Palaidiet pakalpojumus un pēc tam pārbaudiet stāvokli:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` vajadzības gadījumā piemontē repozitoriju.

## Darbs repozitorijā

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code un terminālis atveras repozitorija smilškastē, kur `docker ps` uzskaita tikai šī repozitorija konteinerus. Tunelis pārsūta konteinera portu uz `localhost`. Failu pārsūtīšana un citas iespējas ir aprakstītas lapā [Rīki](/lv/docs/tools).

## Repozitorija atzarošana

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Atzarojums ir izolēta kopija, kurai ar oriģinālu ir kopīgi nemainītie dati, tāpēc tas ir gatavs dažās sekundēs, lai cik liels būtu repozitorijs. Tā ir droša vieta, kur izmēģināt migrāciju vai jaunināšanu. Dzēšot atzarojumu, oriģināls paliek neskarts.

## Rezerves kopēšana un pārcelšana

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Momentuzņēmumi nonāk gabalu krātuvē, un tiem vajag kontu serveri un licencētu repozitoriju. `repo push` iekopē repozitoriju citā ierīcē. Par grafikiem, glabāšanas termiņiem un atjaunošanu skatiet [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore).

## Saistītās lapas

- [Repozitoriji](/lv/docs/repositories): izmēra maiņa, atzarošana un paaugstināšana
- [Pakalpojumi](/lv/docs/services): Rediaccfile
- [Tīkls](/lv/docs/networking): domēni un TLS
- [Arhitektūra](/lv/docs/architecture): izolācijas modelis
- [Migrācijas ceļvedis](/lv/docs/migration): esoša projekta pārnešana
- [Rediacc noteikumi](/lv/docs/rules-of-rediacc): izlasiet pirms pirmās izvietošanas produkcijas vidē
- [Problēmu novēršana](/lv/docs/troubleshooting)
