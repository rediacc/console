---
title: "Referința serverului"
description: "Unde sunt fișierele depozitelor, ce servicii de fundal țin depozitele pornite și sarcinile zilnice pe un server Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: ro
sourceHash: "8a22892414c7dfef"
---

# Referința serverului

Această pagină arată ce oferă un server Rediacc atunci când o sarcină cere mai mult decât comenzile `rdc` de zi cu zi: unde sunt fișierele depozitelor, ce ține depozitele pornite și cum se fac sarcinile uzuale. Cele mai multe operațiuni se fac de pe o stație de lucru, cu `rdc`. Pentru arhitectura generală, vedeți [Arhitectură](/ro/docs/architecture), iar pentru cele două părți ale Rediacc, [CLI și agentul de pe server](/ro/docs/cli-and-server-agent).

## Structura directoarelor

Datastore-ul conține toate depozitele de pe sistem, implicit în `/mnt/rediacc`. Fișierele unui depozit pot fi citite numai cât timp este montat, iar un shell deschis cu `rdc term connect my-app` pornește în interiorul lui. Fiecare serviciu are propriul director:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Imaginile Docker, volumele și datele containerelor sunt stocate tot în depozit, deci sunt criptate odată cu el și îl însoțesc în backupuri și forkuri.

## Servicii systemd

Agentul Rediacc rulează pe sistem ca servicii de fundal și nu cere atenție în funcționarea normală. Acestea:

- Rulează câte un daemon Docker izolat pentru fiecare depozit montat.
- Țin rutele reverse proxy-ului sincronizate cu containerele pornite.
- Montează la boot depozitele cu pornire automată și, la fiecare câteva minute, repornesc orice astfel de depozit care s-a oprit.

`rdc machine status server-1` le afișează, iar `rdc machine health server-1` raportează un serviciu care nu rulează. După o actualizare, `rdc machine restart-services server-1` le trece pe noua versiune. Vedeți [Pornire automată](/ro/docs/services-autostart).

## Sarcini uzuale

### Executarea unei comenzi într-un container

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Recrearea serviciilor după o modificare de configurație

Rulați din nou `rdc repo up` de pe stația de lucru:

```bash
rdc repo up my-app
```

Containerele modificate sunt recreate. În shell-ul unui depozit, `renet compose -- up -d`, rulat din directorul care conține `docker-compose.yml`, face același lucru pentru un singur serviciu.

### Aflarea daemonului care rulează un container

```bash
rdc machine status server-1
```

Raportul listează fiecare depozit cu containerele lui. `rdc repo status my-app` îl restrânge la un singur depozit.

### Crearea și pornirea unui depozit

1. Creați-l. Depozitele sunt criptate implicit:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Adăugați în depozit `docker-compose.yml` și un `Rediaccfile`.
3. Porniți-l:

   ```bash
   rdc repo up my-app
   ```

## Sfaturi

- Rulați compose din directorul care conține `docker-compose.yml`.
- Nu schimbați niciodată, după implementare, slotul de adresă al unui serviciu din `.rediacc.json`.
- Rulați din când în când `rdc machine prune server-1 --dry-run`, ca să găsiți resursele rămase.
- Faceți un instantaneu de backup înainte de modificări riscante (`rdc backup snapshot`).
- Dacă pierdeți parola unui depozit, pierdeți și datele lui.

## Pagini conexe

- [Referința serverului: comenzi](/ro/docs/server-reference-commands)
- [Referința serverului: stocare](/ro/docs/server-reference-storage)
- [Rețea](/ro/docs/networking)
- [Hub](/ro/docs/hub)
