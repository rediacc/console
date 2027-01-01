---
title: "Klastry Kubernetes"
description: "Deklaruj, twórz, skaluj i usuwaj klastry oraz rób ich migawki za pomocą rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: pl
sourceHash: "cb5828c9e951fc17"
---

# Klastry Kubernetes

Klaster to nazwany zestaw pul węzłów w sieci prywatnej. Najpierw deklarujesz go w konfiguracji, a potem tworzysz jego maszyny. Ta strona opisuje polecenia cyklu życia. Model i forki opisuje strona [Kubernetes](/pl/docs/kubernetes).

## Tworzenie klastra

1. Zadeklaruj klaster i jego pule. Na tym etapie nie powstają jeszcze żadne maszyny:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Specyfikacja puli ma postać `name:role:count[:size]`. Role to `ceph`, `k8s-server`, `k8s-agent` i `hyperconverged`. Klaster ma jeden serwer sterujący: z kilku zadeklarowanych instalowany jest tylko pierwszy. Węzły hiperkonwergentne obsługują jednocześnie pamięć masową i Kubernetes i trzeba je wybrać jawnie, ponieważ oba rywalizują o pamięć operacyjną.

2. Utwórz maszyny, skonfiguruj na każdej agenta Rediacc i zainstaluj komponenty, najpierw Ceph:

   ```bash
   rdc cluster create prod
   ```

U dostawców chmury maszyny powstają przez OpenTofu, tak jak przy `rdc machine provision`. `--provider kvm` tworzy lokalny klaster testowy (zobacz [Eksperymentalne maszyny wirtualne](/pl/docs/experimental-vms)).

## Przeglądanie i zmienianie klastra

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Pule `k8s-agent` można skalować w miejscu. Powiększanie puli w ten sposób działa na razie tylko z `--provider kvm`. U dostawcy chmurowego najpierw utwórz maszynę i dodaj ją poleceniem `rdc cluster join`. Pulę `ceph` powiększa się bezpośrednio narzędziem cephadm.

## Pobieranie kubeconfig

```bash
rdc cluster kubeconfig prod
```

Plik kubeconfig jest pobierany przez SSH na żądanie i przechowywany lokalnie z uprawnieniami tylko dla właściciela. Nigdy nie jest zapisywany w pliku konfiguracji.

## Migawka klastra

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Migawka obejmuje w jednej chwili wszystkie magazyny danych oparte na Ceph i niczego nie zatrzymuje. Jest spójna na poziomie awarii: jeśli konkretny zapis ma się w niej znaleźć, najpierw wymuś jego zapisanie na dysku (sync). Magazyny danych z backendem lokalnym są wymienione jako nieobjęte migawką.

## Powiązane

- [Kubernetes](/pl/docs/kubernetes)
- [Platforma Kubernetes](/pl/docs/kubernetes-platform)
- [Konfiguracja maszyny](/pl/docs/setup)
