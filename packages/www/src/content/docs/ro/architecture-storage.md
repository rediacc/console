---
title: Stocare și criptare
description: Cum sunt criptate depozitele în repaus cu o cheie păstrată în configurația clientului, cele două backend-uri de datastore și depozitele Kubernetes
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: ro
sourceHash: "f5d9b49f65289ae0"
---

# Stocare și criptare

Pe ambele backend-uri de stocare, fiecare depozit este criptat în repaus cu propria cheie, iar cheia este păstrată în configurația clientului. Depozitele se află într-un datastore propriu fiecărui sistem. Această pagină descrie ce protejează criptarea, cele două backend-uri de datastore și depozitele Kubernetes. Pentru arhitectura de ansamblu, consultați [Arhitectură](/ro/docs/architecture).

Depozitele sunt stocate în datastore-ul serverului (implicit `/mnt/rediacc`). Fiecare depozit:

1. Are o frază de acces generată aleatoriu, numită cheie de disc.
2. Este criptat în întregime: datele aplicației, imaginile și volumele Docker deopotrivă.
3. Este deblocat numai cât timp este montat și numai cu cheia de disc proprie.

Cheia de disc este stocată în configurația CLI și **niciodată** pe server, deci, cât timp aplicația este oprită și blocată, nimeni nu poate citi datele fără ea, nici măcar cu acces root pe server sau cu o copie a discurilor. Cât timp aplicația rulează, o persoană cu acces root pe server le poate citi. Când pornirea automată este activată, o cheie secundară rămâne pe server, astfel încât depozitul să se monteze la pornirea sistemului. Consultați [Pornirea automată](/ro/docs/services-autostart).

## Backend-uri de stocare

Backend-ul se alege o singură dată, la crearea datastore-ului.

| Backend | Unde se află datele | Forkuri |
|---|---|---|
| **Local** (implicit) | Un datastore pe discul propriu al sistemului | Gata în câteva secunde indiferent de dimensiune, spațiu suplimentar pe disc doar pe măsură ce forkul se modifică |
| **Ceph RBD** | O imagine pe un cluster Ceph extern | La fel, iar se poate crea dintr-o dată un fork al unui datastore întreg cu `rdc datastore fork` |

Ambele backend-uri oferă același model de depozit, deci comenzile `repo`, backupurile și forkurile se comportă identic. Cu Ceph, clienții găzduiți (tenants) sunt izolați unii de alții în clusterul Ceph. Fiecare depozit este criptat cu propria cheie pe ambele backend-uri. Volumul Ceph de sub ele nu este criptat a doua oară. Consultați [Configurarea sistemului](/ro/docs/setup) pentru inițializarea fiecărui backend și [Referința serverului](/ro/docs/server-reference) pentru comenzile de datastore.

## Depozite Kubernetes

Un sistem poate găzdui și **clustere**. Clusterul este containerul, iar un depozit Kubernetes este un namespace în interiorul lui.

- Un cluster, cu starea și datele sale, se poate copia prin fork și migra ca o singură unitate.
- Un depozit Kubernetes este namespace-ul `<repo>` plus volumele sale. Volumele persistente ale fiecărui depozit se copiază prin fork independent de celelalte.
- `KUBECONFIG` este injectat la fel cum este `DOCKER_HOST` pentru depozitele Docker.

`rdc cluster fork` clonează un cluster întreg, inclusiv datele, iar `rdc cluster migrate` îl mută pe alt sistem de pe aceeași stocare Ceph, cu o comutare scurtă. Consultați [Kubernetes](/ro/docs/kubernetes) pentru model, comenzi și timpii de comutare măsurați.

## Pagini conexe

- [Arhitectură](/ro/docs/architecture)
- [Configurarea sistemului](/ro/docs/setup)
- [Kubernetes](/ro/docs/kubernetes)
