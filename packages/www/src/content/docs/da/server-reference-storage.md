---
title: "Serverreference: lagerplads"
description: "Backends til datastores på en server: lokal disk eller Ceph, hvad forks koster på hver, og udrulningskommandoen for noder i klynger."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: da
sourceHash: "fbbb0debae14fc8c"
---

# Serverreference: lagerplads

En datastore indeholder en maskines repositories. Den er enten lokal på maskinens egen disk, hvilket er standard, eller bygget på en ekstern Ceph-klynge. Backenden vælges, når datastoren oprettes. Kommandoer til repositories opfører sig ens på begge. Se [Serverreference: kommandoer](/da/docs/server-reference-commands) for en oversigt over kommandoerne.

## Initialiser en datastore

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Valgmulighederne og kommandoerne til at flytte og nedlægge står i [Datastores](/da/docs/setup-datastore).

## Forskellen på forks

- **Lokal:** hvert repository forkes for sig med `rdc repo fork`.
- **Ceph:** repositories forkes på samme måde, og en hel datastore kan også forkes på én gang med `rdc datastore fork {datastore} --tag {tag}`.

På begge deler en fork uændrede data med sin kilde, så den er klar på få sekunder uanset størrelsen og optager kun ekstra diskplads, efterhånden som den ændres. Se [Arkitektur](/da/docs/architecture) om modellen.

På begge backends er hvert repository krypteret med sin egen nøgle. Ceph-volumenet under dem krypteres ikke en gang til. Nodernes hukommelse på Ceph-backenden følger Ceph-klyngens egen indstilling. En anden maskine kan tilknytte den samme datastore skrivebeskyttet, hvilket passer til horisontal skalering, hvor der mest læses.

## Ceph-pakker på openSUSE Leap

På openSUSE Leap 16.0 installerer Rediacc en fastlåst build af `ceph-common` og `cephadm` fra upstream-repositoryet på OBS. OBS beholder kun sin nyeste build, så den fastlåste forsvinder, når OBS bygger på ny. For at installere fra en kopi skal du sætte én URL på første linje i `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Spejlet skal levere OBS-repositoryet uændret, fordi signaturkontrollen forbliver slået til. Et repository, der er signeret på ny, afvises. Miljøvariablen `REDIACC_CEPH_ZYPPER_MIRROR` tilsidesætter filen, og en ugyldig værdi ignoreres med en linje i loggen.

## Noder i klynger

Der skal ikke skrives noget på en node i klyngen. `rdc repo up` anvender filerne i repositoryets mappe `manifests/` på dets namespace. Vil du bruge `kubectl`, så kør det på arbejdsstationen med klyngens kubeconfig:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Brugerens arbejdsgang står i [Kubernetes](/da/docs/kubernetes) og styres med `rdc cluster` og kommandoerne til repositories.

## Relateret

- [Serverreference](/da/docs/server-reference)
- [Kubernetes-platformen](/da/docs/kubernetes-platform)
- [Opsætning af maskiner](/da/docs/setup)
