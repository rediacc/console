---
title: Greita pradžia
description: Įdiekite rdc, pridėkite serverį ir paleiskite konteinerinę paslaugą šifruotoje saugykloje.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: lt
sourceHash: "221846a8e7bff970"
---

# Greita pradžia

Rediacc paleidžia šifruotas, izoliuotas konteinerių aplinkas klientui priklausančiuose serveriuose. Saugykla yra vienas šifruotas failas diske; prijungta ji tampa aplanku su savo Docker demonu ir programos duomenimis. Šiame puslapyje nuo naujo darbo kompiuterio pereinama iki veikiančios paslaugos ir jos atšakos.

Naudojami du įrankiai. `rdc` yra CLI darbo kompiuteryje. Rediacc agentas veikia serveryje ir įdiegiamas komanda `rdc machine setup`, todėl serveryje nieko nereikia diegti patiems.

## CLI įdiegimas

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` patikrina įrankių rinkinį ir SSH raktą. Apie Windows, paketų tvarkytuves ir Docker žr. [Diegimas](/lt/docs/installation); serverio reikalavimai pateikti puslapyje [Reikalavimai](/lt/docs/requirements).

## SSH raktas įrankiui rdc

Serveris turi pasitikėti darbo kompiuterio viešuoju raktu.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Serverio pridėjimas ir sąranka

Jei turite paskyrą, prieš pridėdami serverį įvykdykite `rdc auth login`, o tada [`rdc vault enable`](/lt/docs/config-storage-sync). Po to paskyros portale matysite šio kompiuterio serverius ir programas.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Sąranka nuskaito serverio SSH raktus (host key), įdiegia Rediacc agentą ir sukuria šifruotą duomenų talpyklą. Parinktys aprašytos puslapyje [Įrenginio sąranka](/lt/docs/setup).

## Saugyklos sukūrimas ir paleidimas

1. Sukurkite 2 GB saugyklą. Ji prijungiama, ir paleidžiamas jos Docker demonas:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Peržiūrėkite šablonus ir pritaikykite vieną. Prieš ką nors paleidžiant, saugyklai reikia `docker-compose.yml` ir `Rediaccfile`:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Paleiskite paslaugas ir patikrinkite būseną:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` prireikus prijungia saugyklą.

## Darbas saugyklos viduje

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code ir terminalas atsiveria saugyklos smėliadėžėje, kur `docker ps` rodo tik šios saugyklos konteinerius. Tunelis persiunčia konteinerio prievadą į `localhost`. Apie failų perdavimą ir kitas parinktis žr. [Įrankiai](/lt/docs/tools).

## Saugyklos atšakos kūrimas

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Atšaka yra izoliuota kopija, nepakeistus duomenis besidalijanti su originalu, todėl ji paruošiama per kelias sekundes, kad ir kokia didelė būtų saugykla. Joje saugu išbandyti duomenų perkėlimą ar atnaujinimą. Ištrynus atšaką, originalas lieka nepaliestas.

## Atsarginė kopija ir perkėlimas

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Momentinės kopijos siunčiamos į fragmentų duomenų saugyklą (chunk store), ir joms reikia paskyrų serverio bei licencijuotos saugyklos. `repo push` nukopijuoja saugyklą į kitą įrenginį. Apie tvarkaraščius, saugojimo trukmę ir atkūrimą žr. [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore).

## Susiję puslapiai

- [Saugyklos](/lt/docs/repositories): dydžio keitimas, atšakos ir atšakos pavertimas pagrindine (promote)
- [Paslaugos](/lt/docs/services): apie Rediaccfile
- [Tinklas](/lt/docs/networking): domenai ir TLS
- [Architektūra](/lt/docs/architecture): izoliacijos modelis
- [Perkėlimo vadovas](/lt/docs/migration): kaip perkelti esamą projektą
- [Rediacc taisyklės](/lt/docs/rules-of-rediacc): prieš pirmąjį gamybinį diegimą
- [Trikčių šalinimas](/lt/docs/troubleshooting)
