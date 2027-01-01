---
title: "Referenční příručka serveru: úložiště"
description: "Backendy datového úložiště na serveru: místní disk nebo Ceph, kolik na nich stojí forky a příkaz nasazení pro uzly clusteru."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: cs
sourceHash: "fbbb0debae14fc8c"
---

# Referenční příručka serveru: úložiště

Datové úložiště obsahuje repozitáře stroje. Je buď místní, na vlastním disku stroje, což je výchozí, nebo na externím clusteru Ceph. Backend se volí při vytvoření datového úložiště. Příkazy pro repozitáře se na obou chovají stejně. Přehled příkazů najdete v [Referenční příručce serveru: příkazy](/cs/docs/server-reference-commands).

## Inicializace datového úložiště

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Volby a příkazy pro přesun a vyřazení popisuje [Datová úložiště](/cs/docs/setup-datastore).

## Jak se liší forky

- **Místní:** každý repozitář se forkuje samostatně pomocí `rdc repo fork`.
- **Ceph:** repozitáře se forkují stejně a navíc lze najednou forkovat celé datové úložiště pomocí `rdc datastore fork {datastore} --tag {tag}`.

V obou případech fork sdílí nezměněná data se zdrojem, takže je připravený během sekund bez ohledu na velikost a další místo na disku zabírá jen v rozsahu změn. Model popisuje [Architektura](/cs/docs/architecture).

Na obou backendech je každý repozitář šifrovaný vlastním klíčem. Svazek Ceph pod nimi se podruhé nešifruje. Paměť uzlu u backendu Ceph se řídí vlastním laděním clusteru Ceph. Stejné datové úložiště může druhý stroj připojit jen pro čtení, což se hodí pro horizontální rozšíření s převahou čtení.

## Balíčky Ceph na openSUSE Leap

Na openSUSE Leap 16.0 instaluje Rediacc připnuté sestavení `ceph-common` a `cephadm` z upstreamového repozitáře OBS. OBS uchovává jen nejnovější sestavení, takže připnuté zmizí, když OBS provede nové sestavení. Chcete-li instalovat z kopie, uveďte jednu URL na prvním řádku souboru `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Zrcadlo musí poskytovat repozitář OBS beze změn, protože kontrola podpisů zůstává zapnutá. Znovu podepsaný repozitář se odmítne. Proměnná prostředí `REDIACC_CEPH_ZYPPER_MIRROR` má přednost před souborem a neplatná hodnota se ignoruje se záznamem v protokolu.

## Uzly clusteru

Na uzlu clusteru není potřeba nic psát. `rdc repo up` aplikuje soubory ve složce `manifests/` repozitáře do jeho namespace. Chcete-li použít `kubectl`, spusťte ho na pracovní stanici s kubeconfigem clusteru:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Postup pro uživatele popisuje [Kubernetes](/cs/docs/kubernetes). Používá příkazy `rdc cluster` a příkazy pro repozitáře.

## Související

- [Referenční příručka serveru](/cs/docs/server-reference)
- [Platforma Kubernetes](/cs/docs/kubernetes-platform)
- [Nastavení stroje](/cs/docs/setup)
