---
title: "Dokumentacja serwera: pamięć masowa"
description: "Backendy magazynu danych na serwerze: dysk lokalny lub Ceph, koszt forków w każdym z nich i polecenie wdrożenia dla węzłów klastra."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: pl
sourceHash: "fbbb0debae14fc8c"
---

# Dokumentacja serwera: pamięć masowa

Magazyn danych przechowuje repozytoria maszyny. Jest albo lokalny, na własnym dysku maszyny (domyślnie), albo oparty na zewnętrznym klastrze Ceph. Backend wybiera się przy tworzeniu magazynu danych. Polecenia repozytoriów działają w obu tak samo. Przegląd poleceń jest w [Dokumentacji serwera: polecenia](/pl/docs/server-reference-commands).

## Zainicjuj magazyn danych

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Opcje oraz polecenia przenoszenia i wycofywania opisuje [Magazyny danych](/pl/docs/setup-datastore).

## Czym różnią się forki

- **Lokalny:** każde repozytorium forkuje się osobno przez `rdc repo fork`.
- **Ceph:** repozytoria forkuje się tak samo, a cały magazyn danych można też sforkować naraz poleceniem `rdc datastore fork {datastore} --tag {tag}`.

W obu przypadkach fork współdzieli niezmienione dane ze źródłem, więc jest gotowy w kilka sekund niezależnie od rozmiaru i zajmuje dodatkowe miejsce tylko w miarę zmian. Model opisuje [Architektura](/pl/docs/architecture).

W obu backendach każde repozytorium jest szyfrowane własnym kluczem. Wolumin Ceph pod nimi nie jest szyfrowany po raz drugi. Pamięć węzłów przy backendzie Ceph zależy od strojenia samego klastra Ceph. Druga maszyna może podłączyć ten sam magazyn danych tylko do odczytu, co pasuje do skalowania w poziomie przy przewadze odczytów.

## Pakiety Ceph w openSUSE Leap

W openSUSE Leap 16.0 Rediacc instaluje przypiętą kompilację `ceph-common` i `cephadm` ze źródłowego repozytorium OBS. OBS przechowuje tylko najnowszą kompilację, więc przypięta znika, gdy OBS przebuduje pakiety. Aby instalować z kopii, wpisz jeden adres URL w pierwszym wierszu `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Serwer lustrzany musi udostępniać repozytorium OBS bez zmian, bo kontrola podpisów pozostaje włączona. Ponownie podpisane repozytorium jest odrzucane. Zmienna środowiskowa `REDIACC_CEPH_ZYPPER_MIRROR` ma pierwszeństwo przed plikiem, a nieprawidłowa wartość jest ignorowana z wpisem w dzienniku.

## Węzły klastra

Na węźle klastra nic nie trzeba wpisywać. `rdc repo up` stosuje pliki z folderu `manifests/` repozytorium w jego przestrzeni nazw. Aby użyć `kubectl`, uruchom je na stacji roboczej z kubeconfig klastra:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Sposób pracy użytkownika opisuje [Kubernetes](/pl/docs/kubernetes), a steruje się nim przez `rdc cluster` i polecenia repozytoriów.

## Powiązane

- [Dokumentacja serwera](/pl/docs/server-reference)
- [Platforma Kubernetes](/pl/docs/kubernetes-platform)
- [Konfiguracja maszyny](/pl/docs/setup)
