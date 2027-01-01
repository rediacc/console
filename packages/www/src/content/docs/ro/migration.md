---
title: "Ghid de migrare"
description: "Mutați un proiect existent, cu fișierele, serviciile Docker și bazele de date, într-un depozit Rediacc criptat."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: ro
sourceHash: "4501bb7c04b05623"
---

# Ghid de migrare

Un proiect existent, de pe un server tradițional sau de pe un computer de dezvoltare, se mută într-un depozit criptat în șase pași: creați depozitul, încărcați fișierele, corectați proprietarul fișierelor, adăugați un Rediaccfile, adaptați fișierul compose și porniți serviciile. Aveți nevoie de [CLI-ul rdc](/ro/docs/installation) instalat și de un sistem pregătit prin [Configurarea sistemului](/ro/docs/setup).

Un depozit conține aplicația și datele ei. Sistemul de operare al serverului sursă nu se mută.

## Verificați mai întâi aplicația


`rdc repo import-check` verifică o aplicație acolo unde rulează azi și îi pregătește mutarea. Comanda doar citește: nu modifică nimic pe sursă, nu instalează nimic acolo și nu execută niciunul dintre pașii pe care îi afișează.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Sursa este un sistem Linux care acceptă cheia SSH din configurație. Nu are nevoie de `rdc machine setup`. Fără `-m`, comanda verifică computerul pe care rulează, iar `--path <dir>` verifică un arbore de surse.

Raportul începe cu câte o linie pentru fiecare aplicație și cu verdictul ei:

| Verdict | Semnificație |
|---------|---------|
| ready | Un depozit acceptă fișierul compose așa cum este |
| needs changes | Un depozit îl acceptă după modificările enumerate |
| needs a container first | Aplicația rulează în afara unui container sau sursa ei nu are Dockerfile |
| cannot be moved as it is | Un depozit refuză o setare folosită de aplicație sau aplicația rulează numai pe Windows |
| unknown | Ceva nu a putut fi citit, iar raportul spune ce anume |

O aplicație cu verdictul ready sau needs changes primește și o dimensiune pentru depozit, o ciornă de Rediaccfile și comenzile de mutare, în ordine. Raportul numește secretele și nu le afișează niciodată valorile. Se încheie cu ce nu a fost verificat. Cu `-o json`, un agent AI citește același raport.

O bază de date nu trebuie copiată fișier cu fișier în timp ce scrie date. Pașii opresc aplicația pentru copiere și o pornesc din nou după aceea.

Un sistem Windows nu poate fi inspectat. Comanda spune acest lucru și afișează în schimb o listă de verificare. Cu `--path`, citește proiectele .NET dintr-un arbore de surse și arată care dintre ele pot rula pe Linux.

## 1. Creați un depozit

Alegeți o dimensiune în care încap proiectul, imaginile Docker și datele containerelor.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Un depozit oprit poate fi mărit cu `rdc repo resize`, iar unul pornit cu `rdc repo expand`.

## 2. Încărcați fișierele

Montați depozitul fără să porniți serviciile, previzualizați transferul, apoi încărcați.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

La sincronizările ulterioare care trebuie să corespundă exact directorului local, adăugați `--mirror`, care șterge de pe server fișierele ce nu există local. Rulați mai întâi cu `--dry-run`. Alte opțiuni sunt în [Instrumente](/ro/docs/tools).

## 3. Corectați proprietarul fișierelor

Fișierele încărcate au ca proprietar utilizatorul local. Fișierele unui depozit au un singur proprietar comun, ca VS Code, terminalele și instrumentele să aibă același acces. Această comandă îl aplică:

```bash
rdc repo admin ownership my-project
```

Când există containere Docker, comanda detectează directoarele de date în care acestea scriu și le omite, pentru că servicii precum MariaDB sau Nextcloud își dețin fișierele sub propriii utilizatori.

- Rulați-o după încărcare.
- Rulați-o din nou după primul `repo up`, dacă directoarele de date trebuie excluse. Înainte ca vreun container să fi rulat, nu se exclude nimic, iar containerele își recreează datele la prima pornire.
- `--uid <uid>` alege alt proprietar pentru fișierele vechi. Pentru depozitele noi păstrați valoarea implicită.

## 4. Adăugați un Rediaccfile

Fișierul `Rediaccfile` din rădăcina proiectului definește cum pornesc și se opresc serviciile.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Folosiți `renet compose --`, comanda agentului Rediacc de pe sistem, niciodată `docker compose` sau `sudo docker`. Acest wrapper adaugă rețeaua gazdei, adresele separate pentru fiecare serviciu și descoperirea serviciilor, pe care se bazează depozitele, iar un `docker compose` simplu este respins la validare. `sudo` elimină și `DOCKER_HOST`, ceea ce trimite containerele la daemonul de sistem. Detaliile despre ciclul de viață sunt în [Servicii](/ro/docs/services).

## 5. Adaptați fișierul compose

Eliminați mapările `ports:` și `network_mode` și conectați serviciile după nume. Detaliile și un exemplu cu fișierul înainte și după sunt în [Migrarea fișierelor Compose](/ro/docs/migration-compose).

## 6. Porniți serviciile

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` montează depozitul, îi pornește daemonul Docker și rulează `up()` din fișierele Rediaccfile. Ca serviciile să pornească automat după o repornire a serverului, rulați `rdc repo admin autostart enable my-project`. Comanda salvează pe server o cheie, așa că oricine are drepturi root poate monta depozitul. Vedeți [Pornire automată la boot](/ro/docs/services-autostart).

## Baze de date și dependențe

La proiectele cu bază de date, de exemplu WordPress cu MariaDB sau un API cu Redis, încărcați fișierele, rulați `repo up` ca să își creeze containerele directoarele de date, apoi rulați corectarea proprietarului. O bază de date care conține deja date se oprește pe sursă înainte de copierea fișierelor ei sau se mută cu propriul instrument de export. Nu încărcați `node_modules` și instalați dependențele în `up()`.

## Depanare

| Simptom | Remediere |
|---------|-----|
| Permisiune refuzată după încărcare | Rulați `rdc repo admin ownership my-project` |
| Un container nu mai funcționează după corectarea proprietarului | Opriți cu `rdc repo down`, ștergeți directorul de date al containerului și rulați `rdc repo up`; containerul îl recreează |
| Un container nu pornește | Citiți `rdc repo logs my-project -c <container>` și verificați că serviciul a pornit prin `renet compose` |

## Pagini conexe

- [Migrarea fișierelor Compose](/ro/docs/migration-compose)
- [Servicii](/ro/docs/services)
- [Regulile Rediacc](/ro/docs/rules-of-rediacc)
- [Backup și restaurare](/ro/docs/backup-restore)
