---
title: "Datastore-uri"
description: "Dimensionați, măriți și alegeți un backend pentru spațiul de stocare care conține depozitele criptate."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: ro
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Datastore-uri

Un datastore este spațiul de stocare de pe un sistem care conține depozitele lui criptate. `rdc machine setup` creează implicit un datastore local, pe discul propriu al serverului. Acest backend se potrivește aproape oricărei implementări pe un singur sistem și nu are nevoie de nimic în afara serverului.

## Dimensionarea datastore-ului

`--datastore-size` la `rdc machine setup` primește un procent din discul disponibil (`95%`, valoarea implicită) sau o dimensiune absolută, de exemplu `50G` sau `1T`. Depozitele sunt dimensionate separat, la `repo create`, și pot crește în timp ce rulează, deci nu este nevoie de supraprovizionare.

Verificați spațiul liber de pe un sistem:

```bash
rdc machine status server-1 --system
```

## Mărirea unui datastore

Un datastore local suplimentar, adică unul pe care îl afișează `rdc datastore list`, se redimensionează offline. Opriți depozitele lui, detașați-l, redimensionați-l și atașați-l din nou:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Dacă o redimensionare este întreruptă, rulați din nou aceeași comandă. Ea termină ce a rămas.

Un datastore pe Ceph doar crește, și crește cât timp este atașat. Rulați comanda următoare pe sistemul care îl ține:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Datastore-ul creat de `rdc machine setup` nu este în acea listă. Măriți-l în timp ce este în uz, pe sistemul însuși:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Volumele depozitelor din datastore se măresc separat, cu `rdc repo expand` (depozit pornit) sau `rdc repo resize` (depozit oprit).

## Ceph pentru stocare partajată

Pentru stocare partajată sau scalabilă orizontal, creați în schimb datastore-ul pe un cluster Ceph extern. Datastore-ul se află pe o imagine de bloc Ceph (RBD), poate fi mutat între sisteme, iar forkurile pe el sunt la fel de rapide ca pe un datastore local.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Opțiune | Descriere |
|--------|-------------|
| `--backend <type>` | `local` (pe discul propriu al sistemului, rămâne pe sistem) sau `rbd` (Ceph, poate fi mutat între sisteme) |
| `--pool <name>` | Pool-ul Ceph, implicit `rbd` |
| `--image <name>` | Numele imaginii RBD, implicit numele datastore-ului |
| `--cluster <name>` | Leagă datastore-ul de un cluster Kubernetes; datastore-ul conține atunci numai depozite Kubernetes |

Configurația păstrează numai numele pool-ului și al imaginii. Keyring-urile Ceph rămân pe sisteme.

## Crearea unui depozit într-un datastore anume

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Mutarea sau retragerea unui datastore

| Sarcină | Comandă |
|------|---------|
| Afișarea stării | `rdc datastore status <datastore>` |
| Atașarea la alt sistem | `rdc datastore attach <datastore> --to <machine>` |
| Preluarea de la un sistem care nu mai există | `rdc datastore attach <datastore> --to <machine> --force` |
| Detașarea de la sistem | `rdc datastore detach <datastore>` |
| Fork al unui datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Ștergere | `rdc datastore delete <datastore>` |

Un datastore pe Ceph aparține unui singur sistem la un moment dat. `--force` îi taie sistemului vechi accesul la stocare, iar când acesta revine, lasă datastore-ul în pace. Pentru aceasta este nevoie de o versiune actuală pe fiecare sistem care folosește datastore-ul: actualizați fiecare sistem cu `rdc machine setup <machine>` și reporniți-l o dată. O versiune mai veche nu știe al cui este datastore-ul și îl poate monta a doua oară, ceea ce distruge datele. De asemenea, folosește o singură conexiune Ceph pentru toate datastore-urile ei, așa că, dacă i se taie accesul la unul, se opresc și celelalte.

Când niciun sistem nu este notat ca proprietar, este posibil ca datastore-ul să fi fost folosit ultima dată de o versiune mai veche, iar `--force` singur este refuzat. Adăugați `--old-machine-is-gone` numai când acel sistem rămâne oprit sau nu mai pornește niciodată versiunea lui veche. Un fork nu poate fi preluat de la un sistem care nu mai există: faceți un fork nou al datastore-ului său părinte.

Cheia Ceph a fiecărui sistem are nevoie de drepturile `mon 'profile rbd'` și `osd 'profile rbd pool=<pool>'`. Cu o cheie mai restrânsă, un datastore rămâne detașat după o repornire, iar `--force` este refuzat.

## Pagini conexe

- [Configurarea sistemului](/ro/docs/setup), pentru configurarea în trei comenzi
- [Arhitectură](/ro/docs/architecture), pentru comparația dintre cele două backenduri
- [Kubernetes](/ro/docs/kubernetes), pentru clustere și volume persistente
- [Depozite](/ro/docs/repositories), pentru crearea și redimensionarea depozitelor
