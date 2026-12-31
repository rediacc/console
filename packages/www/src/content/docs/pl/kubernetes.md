---
title: "Kubernetes"
description: "Uruchamiaj Kubernetes w tym samym modelu repozytoriów co Docker: repozytorium to przestrzeń nazw, a działający klaster można sforkować lub przenieść razem z danymi."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: pl
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Klastry Kubernetes działają w tym samym modelu co repozytoria Docker. Klaster to nazwany zestaw maszyn, repozytorium to przestrzeń nazw w jego wnętrzu, a forki kopiują dane natychmiast. Działający klaster razem z danymi można sforkować albo przenieść na inną maszynę korzystającą z tej samej pamięci Ceph, z krótkim przełączeniem. Obciążenia uruchamiają się ponownie w miejscu docelowym, więc jest to przełączenie o mierzalnym czasie, a nie brak przestoju. Przeniesienie na klaster z inną pamięcią Ceph jest eksperymentalne: polecenie to obsługuje, ale nie zostało to sprawdzone od początku do końca.

Klaster działa na [k3s](https://k3s.io/), instalowanym i zarządzanym przez Rediacc.

## Pojęcia

| Pojęcie | Repozytorium Docker | Repozytorium Kubernetes |
|---|---|---|
| Środowisko działania | Izolowany demon Docker | Przestrzeń nazw w klastrze |
| Zmienna środowiskowa | `DOCKER_HOST` | `KUBECONFIG` |
| Sposób wdrażania | `renet compose` w pliku Rediaccfile | Pliki w `manifests/`, stosowane przez `rdc repo up` |
| Fork | Kopia repozytorium | Kopia przestrzeni nazw i jej woluminów |
| Kopia całego środowiska | Nie dotyczy | `rdc cluster fork`, `rdc cluster migrate` |

Węzły klastra są rejestrowane jako zwykłe maszyny o nazwach `<cluster>-<pool>-<n>`. Polecenia statusu i terminala działają na nich bez zmian. Kopie zapasowe w magazynie obejmują tylko repozytoria Docker: repozytoria w klastrze nie są uwzględniane.

## Utwórz repozytorium w klastrze

O środowisku działania decyduje miejsce, w którym znajduje się repozytorium. Nie ma opcji określającej typ.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Większość poleceń dotyczących repozytoriów przyjmuje repozytorium Kubernetes i sama ustala jego położenie: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` i inne. Aby używać `kubectl` bezpośrednio:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Wdrażanie w klastrze

`rdc repo up` stosuje każdy plik z folderu `manifests/` repozytorium w jego przestrzeni nazw, a potem uruchamia `up()` z pliku Rediaccfile. Podfoldery nie są odczytywane. Rediaccfile nie potrzebuje żadnego polecenia dla manifestów:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` jest ustawiona w obu funkcjach, a `DOCKER_HOST` nie. Rediaccfile zawierający `renet compose` jest w klastrze odrzucany, więc jeden Rediaccfile nie może obsłużyć zarówno maszyny, jak i klastra. Rediacc nie przekształca pliku compose w manifesty.

## Sforkuj repozytorium

```bash
rdc repo fork orders --tag joseph
```

Tworzy to przestrzeń nazw `orders-joseph` w tym samym klastrze, kopiuje każdy wolumin i wdraża obciążenia. Z tokenem Cloudflare adres URL forka działa od razu z certyfikatem wildcard oryginału. Forki zawsze kopiują dane i powstają w kilka sekund, niezależnie od rozmiaru danych. Adresy URL opisuje strona [Sieć](/pl/docs/networking).

## Sforkuj lub przenieś cały klaster

Operacje na całym klastrze obejmują klaster razem ze wszystkimi jego repozytoriami:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kopia jest spójna tak jak po awarii, czyli jak po odcięciu zasilania. Domyślnie fork klastra przechowuje zapisy w tymczasowej nakładce (`--writes local`). Aby uzyskać trwały klon, podaj `--writes ceph`. Celem forka musi być inny klaster, ponieważ dwa klastry nie mogą dzielić jednego hosta.

## Powiązane

- [Klastry Kubernetes](/pl/docs/kubernetes-clusters): deklaracja, udostępnianie, skalowanie i migawki
- [Platforma Kubernetes](/pl/docs/kubernetes-platform): pamięć masowa, dystrybucja, rejestr i adresy URL
- [Sieć](/pl/docs/networking)
- [Architektura](/pl/docs/architecture)
