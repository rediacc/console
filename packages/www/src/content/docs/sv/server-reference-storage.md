---
title: "Serverreferens: lagring"
description: "Datalagrens backendar på en server: lokal disk eller Ceph, vad forkar kostar på vardera och driftsättningskommandot för klusternoder."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: sv
sourceHash: "fbbb0debae14fc8c"
---

# Serverreferens: lagring

Ett datalager innehåller en maskins repositoryn. Det är antingen lokalt, på maskinens egen disk, vilket är standard, eller har ett externt Ceph-kluster som backend. Backenden väljs när datalagret skapas. Kommandon för repositoryn fungerar likadant på båda. En översikt över kommandona finns i [Serverreferens: kommandon](/sv/docs/server-reference-commands).

## Initiera ett datalager

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Alternativen och kommandona för att flytta och ta datalager ur bruk finns i [Datalager](/sv/docs/setup-datastore).

## Så skiljer sig forkarna

- **Lokalt:** varje repository forkas för sig med `rdc repo fork`.
- **Ceph:** repositoryn forkas på samma sätt, och ett helt datalager kan dessutom forkas på en gång med `rdc datastore fork {datastore} --tag {tag}`.

På båda delar en fork oförändrade data med sin källa, så den är klar på några sekunder oavsett storlek och tar extra diskutrymme först när den ändras. Modellen beskrivs i [Arkitektur](/sv/docs/architecture).

På båda backendarna krypteras varje repository med en egen nyckel. Ceph-volymen under dem krypteras inte en gång till. Nodernas minnesanvändning med Ceph som backend följer Ceph-klustrets egen inställning. En andra maskin kan ansluta samma datalager skrivskyddat, vilket passar utskalning där det mest läses.

## Ceph-paket på openSUSE Leap

På openSUSE Leap 16.0 installerar Rediacc en fastlåst version av `ceph-common` och `cephadm` från OBS-förrådet hos det ursprungliga projektet. OBS behåller bara sitt senaste bygge, så den fastlåsta versionen försvinner när OBS bygger om. För att installera från en kopia lägger du en URL på första raden i `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Spegeln måste leverera OBS-förrådet oförändrat, eftersom signaturkontrollerna förblir på. Ett förråd som har signerats på nytt nekas. Miljövariabeln `REDIACC_CEPH_ZYPPER_MIRROR` går före filen, och ett ogiltigt värde ignoreras med en rad i loggen.

## Klusternoder

Ingenting behöver skrivas på en klusternod. `rdc repo up` tillämpar filerna i repositoryts mapp `manifests/` på dess namnrymd. Om du vill använda `kubectl`, kör det på arbetsstationen med klustrets kubeconfig:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Användarens arbetsflöde beskrivs i [Kubernetes](/sv/docs/kubernetes) och styrs med `rdc cluster` och kommandona för repositoryn.

## Relaterat

- [Serverreferens](/sv/docs/server-reference)
- [Kubernetes-plattformen](/sv/docs/kubernetes-platform)
- [Konfigurera en maskin](/sv/docs/setup)
