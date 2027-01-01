---
title: Pornire rapidă
description: Instalați rdc, adăugați un server și rulați un serviciu containerizat într-un depozit criptat.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: ro
sourceHash: "221846a8e7bff970"
---

# Pornire rapidă

Rediacc rulează medii de containere criptate și izolate pe serverele deținute de client. Un depozit este un singur fișier criptat pe disc; când este montat, devine un director cu propriul daemon Docker și cu datele aplicației. Această pagină vă duce de la o stație de lucru nouă la un serviciu în funcțiune și un fork al lui.

Sunt implicate două instrumente. `rdc` este CLI-ul de pe stația de lucru. Agentul Rediacc rulează pe server și este instalat de `rdc machine setup`, deci nu instalați nimic manual pe server.

## Instalarea CLI-ului

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` verifică instrumentele necesare și cheia SSH. Windows, managerii de pachete și Docker sunt descrise în [Instalare](/ro/docs/installation); cerințele pentru server sunt în [Cerințe](/ro/docs/requirements).

## O cheie SSH pentru rdc

Serverul trebuie să aibă încredere în cheia publică a stației de lucru.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Adăugarea și configurarea serverului

Dacă aveți un cont, rulați `rdc auth login` și apoi [`rdc vault enable`](/ro/docs/config-storage-sync) înainte de a adăuga un server. Portalul contului va afișa apoi serverele și aplicațiile acestui calculator.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Configurarea scanează cheile gazdei, instalează agentul Rediacc și creează datastore-ul criptat. Opțiunile sunt descrise în [Configurarea sistemului](/ro/docs/setup).

## Crearea și pornirea unui depozit

1. Creați un depozit de 2 GB. Acesta este montat, iar daemonul său Docker pornește:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Listați șabloanele și aplicați unul. Un depozit are nevoie de un `docker-compose.yml` și un `Rediaccfile` înainte ca ceva să poată porni:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Porniți serviciile, apoi verificați starea:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` montează depozitul când este nevoie.

## Lucrul în interiorul depozitului

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code și terminalul se deschid în sandboxul depozitului, unde `docker ps` listează numai containerele acestui depozit. Tunelul redirecționează un port al containerului către `localhost`. Transferul de fișiere și alte opțiuni sunt descrise în [Instrumente](/ro/docs/tools).

## Crearea unui fork al depozitului

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Un fork este o copie izolată care partajează datele neschimbate cu originalul, deci este gata în câteva secunde oricât de mare ar fi depozitul. Este un loc sigur pentru a testa o migrare sau o actualizare. Ștergerea forkului lasă originalul neatins.

## Backup și mutare

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Instantaneele ajung în spațiul de fragmente (chunk store) și necesită un server de conturi și un depozit cu licență. `repo push` copiază un depozit pe alt sistem. Consultați [Backup și restaurare](/ro/docs/backup-restore) pentru programări, păstrare și restaurări.

## Pagini conexe

- [Depozite](/ro/docs/repositories) pentru redimensionare, fork și promovare
- [Servicii](/ro/docs/services) pentru Rediaccfile
- [Rețea](/ro/docs/networking) pentru domenii și TLS
- [Arhitectură](/ro/docs/architecture) pentru modelul de izolare
- [Ghidul de migrare](/ro/docs/migration) pentru a muta un proiect existent
- [Regulile Rediacc](/ro/docs/rules-of-rediacc) înainte de prima implementare în producție
- [Depanare](/ro/docs/troubleshooting)
