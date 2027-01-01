---
title: "Referința serverului: stocare"
description: "Tipurile de datastore de pe un server: disc local sau Ceph, cât costă forkurile pe fiecare și comanda de implementare pentru nodurile de cluster."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: ro
sourceHash: "fbbb0debae14fc8c"
---

# Referința serverului: stocare

Un datastore păstrează depozitele unui sistem. Este fie local, pe discul propriu al sistemului (varianta implicită), fie bazat pe un cluster Ceph extern. Tipul este ales la crearea datastore-ului. Comenzile pentru depozite se comportă la fel în ambele cazuri. Pentru prezentarea comenzilor, vedeți [Referința serverului: comenzi](/ro/docs/server-reference-commands).

## Inițializarea unui datastore

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Opțiunile și comenzile de mutare și scoatere din uz se află în [Configurarea sistemului: datastore](/ro/docs/setup-datastore).

## Cum diferă forkurile

- **Local:** fiecare depozit se ramifică separat cu `rdc repo fork`.
- **Ceph:** depozitele se ramifică în același fel, iar un datastore întreg poate fi și el ramificat deodată cu `rdc datastore fork {datastore} --tag {tag}`.

În ambele cazuri, un fork împarte datele nemodificate cu sursa, deci este gata în câteva secunde indiferent de dimensiune și ocupă spațiu suplimentar pe disc doar pe măsură ce se modifică. Vedeți [Arhitectură](/ro/docs/architecture) pentru model.

În ambele variante, fiecare depozit este criptat cu propria cheie. Volumul Ceph de sub ele nu este criptat a doua oară. În varianta Ceph, memoria nodurilor depinde de reglajele clusterului Ceph. Un al doilea sistem poate atașa același datastore numai pentru citire, ceea ce este potrivit pentru extinderea sarcinilor în care predomină citirea.

## Pachetele Ceph pe openSUSE Leap

Pe openSUSE Leap 16.0, Rediacc instalează o versiune fixată de `ceph-common` și `cephadm` din depozitul OBS al proiectului de origine. OBS păstrează doar cea mai nouă versiune, așa că cea fixată dispare când OBS reconstruiește pachetele. Pentru a instala dintr-o copie, puneți un URL pe prima linie din `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Copia trebuie să servească depozitul OBS nemodificat, deoarece verificarea semnăturilor rămâne activă. Un depozit semnat din nou este refuzat. Variabila de mediu `REDIACC_CEPH_ZYPPER_MIRROR` are prioritate față de fișier, iar o valoare nevalidă este ignorată cu un rând în jurnal.

## Nodurile de cluster

Pe un nod de cluster nu trebuie tastat nimic. `rdc repo up` aplică fișierele din folderul `manifests/` al depozitului în namespace-ul acestuia. Pentru a folosi `kubectl`, rulați-l pe stația de lucru cu kubeconfig-ul clusterului:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Fluxul de lucru al utilizatorului este descris în [Kubernetes](/ro/docs/kubernetes) și se bazează pe `rdc cluster` și pe comenzile pentru depozite.

## Pagini conexe

- [Referința serverului](/ro/docs/server-reference)
- [Platforma Kubernetes](/ro/docs/kubernetes-platform)
- [Configurarea sistemului](/ro/docs/setup)
