---
title: "Kubernetes клъстери"
description: "Деклариране, създаване, мащабиране, моментни снимки и премахване на клъстери с rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: bg
sourceHash: "cb5828c9e951fc17"
---

# Kubernetes клъстери

Клъстерът е именуван набор от пулове с възли в частна мрежа. Първо се декларира в конфигурацията, а след това се създава. Тази страница описва командите за жизнения цикъл. За модела и разклоненията вижте [Kubernetes](/bg/docs/kubernetes).

## Създаване на клъстер

1. Декларирайте клъстера и пуловете му. Все още нищо не се създава:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Описанието на пул е `name:role:count[:size]`. Ролите са `ceph`, `k8s-server`, `k8s-agent` и `hyperconverged`. Клъстерът има един управляващ сървър: ако са обявени няколко, инсталира се само първият. Хиперконвергентните възли изпълняват заедно мястото за съхранение и Kubernetes и се избират изрично, тъй като двете се конкурират за памет.

2. Създайте машините, настройте на всяка агента на Rediacc и инсталирайте компонентите, като Ceph е пръв:

   ```bash
   rdc cluster create prod
   ```

При облачните доставчици машините се създават чрез OpenTofu, както прави `rdc machine provision`. `--provider kvm` създава локален тестов клъстер (вижте [Експериментални виртуални машини](/bg/docs/experimental-vms)).

## Преглед и промяна на клъстер

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Пуловете `k8s-agent` се мащабират на място. Разширяването на пул по този начин засега работи само с `--provider kvm`. При облачен доставчик първо създайте машината и я добавете с `rdc cluster join`. Разширяването на пул `ceph` се прави директно с cephadm.

## Получаване на kubeconfig

```bash
rdc cluster kubeconfig prod
```

Kubeconfig се изтегля през SSH при нужда и се кешира локално с права само за собственика. Той никога не се записва във файла на конфигурацията.

## Моментна снимка на клъстер

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Моментната снимка обхваща всяко хранилище за данни на Ceph в един и същ момент и не спира нищо. Тя е съгласувана като след срив (crash-consistent): ако определен запис трябва да бъде включен, първо го синхронизирайте. Хранилищата за данни на локалния бекенд се показват като извън моментната снимка.

## Свързани теми

- [Kubernetes](/bg/docs/kubernetes)
- [Платформата Kubernetes](/bg/docs/kubernetes-platform)
- [Настройка на машина](/bg/docs/setup)
