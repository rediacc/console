---
title: Snel aan de slag
description: Installeer rdc, voeg een server toe en draai een dienst in een container in een versleutelde repository.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: nl
sourceHash: "221846a8e7bff970"
---

# Snel aan de slag

Rediacc draait versleutelde, geïsoleerde containeromgevingen op servers die van de klant zijn. Een repository is één versleuteld bestand op schijf; wanneer ze is aangekoppeld, wordt ze een map met een eigen Docker-daemon en applicatiegegevens. Deze pagina brengt u van een nieuw werkstation naar een draaiende dienst en een fork daarvan.

U werkt met twee programma's. `rdc` is de CLI op het werkstation. De Rediacc-agent draait op de server en wordt door `rdc machine setup` geïnstalleerd, dus u installeert niets handmatig op de server.

## De CLI installeren

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` controleert de benodigde programma's en de SSH-sleutel. Windows, pakketbeheerders en Docker worden behandeld in [Installatie](/nl/docs/installation); de eisen aan de server staan in [Vereisten](/nl/docs/requirements).

## rdc een SSH-sleutel geven

De server moet de openbare sleutel van het werkstation vertrouwen.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## De server toevoegen en inrichten

Hebt u een account, voer dan `rdc auth login` en daarna [`rdc vault enable`](/nl/docs/config-storage-sync) uit voordat u een server toevoegt. Het accountportaal toont daarna de servers en apps van deze computer.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

De setup scant de hostsleutels, installeert de Rediacc-agent en maakt de versleutelde datastore aan. De opties staan in [Machine instellen](/nl/docs/setup).

## Een repository aanmaken en starten

1. Maak een repository van 2 GB aan. Ze wordt aangekoppeld en haar Docker-daemon start:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Bekijk de sjablonen en pas er een toe. Een repository heeft een `docker-compose.yml` en een `Rediaccfile` nodig voordat er iets kan starten:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Start de diensten en controleer daarna de toestand:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` koppelt de repository aan als dat nodig is.

## Werken in de repository

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code en de terminal openen in de sandbox van de repository, waar `docker ps` alleen de containers van deze repository toont. De tunnel stuurt een containerpoort door naar `localhost`. Bestandsoverdracht en meer opties staan in [Tools](/nl/docs/tools).

## De repository forken

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Een fork is een geïsoleerde kopie die ongewijzigde gegevens met het origineel deelt. De fork is dus binnen seconden klaar, hoe groot de repository ook is. Het is een veilige plek om een migratie of upgrade te testen. Het verwijderen van de fork laat het origineel ongemoeid.

## Back-up maken en verplaatsen

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Snapshots gaan naar de chunkopslag. Daarvoor zijn een accountserver en een repository met licentie nodig. `repo push` kopieert een repository naar een andere machine. Zie [Back-up en herstel](/nl/docs/backup-restore) voor planningen, bewaartermijnen en herstel.

## Gerelateerd

- [Repository's](/nl/docs/repositories) voor het wijzigen van de grootte, forken en promoveren
- [Diensten](/nl/docs/services) voor de Rediaccfile
- [Netwerken](/nl/docs/networking) voor domeinen en TLS
- [Architectuur](/nl/docs/architecture) voor het isolatiemodel
- [Migratiegids](/nl/docs/migration) om een bestaand project over te zetten
- [Regels van Rediacc](/nl/docs/rules-of-rediacc) vóór de eerste deployment naar productie
- [Problemen oplossen](/nl/docs/troubleshooting)
