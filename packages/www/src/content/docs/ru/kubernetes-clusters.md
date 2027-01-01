---
title: "Кластеры Kubernetes"
description: "Объявление, создание, масштабирование, снимки и удаление кластеров командой rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: ru
sourceHash: "cb5828c9e951fc17"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Кластеры Kubernetes

Кластер это именованный набор пулов узлов в частной сети. Сначала он объявляется в конфигурации, а затем создаётся. На этой странице описаны команды жизненного цикла. О модели и форках читайте в разделе [Kubernetes](/ru/docs/kubernetes).

## Создание кластера

1. Объявите кластер и его пулы. Пока ничего не создаётся:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Спецификация пула имеет вид `name:role:count[:size]`. Роли: `ceph`, `k8s-server`, `k8s-agent` и `hyperconverged`. У кластера один управляющий сервер: если объявлено несколько, устанавливается только первый. Гиперконвергентные узлы запускают хранилище и Kubernetes вместе и включаются только явно, поскольку они конкурируют за память.

2. Создайте машины, настройте на каждой агент Rediacc и установите компоненты, начиная с Ceph:

   ```bash
   rdc cluster create prod
   ```

Облачные провайдеры создают машины через OpenTofu, как это делает `rdc machine provision`. `--provider kvm` создаёт локальный тестовый кластер (см. [Экспериментальные ВМ](/ru/docs/experimental-vms)).

## Просмотр и изменение кластера

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Пулы `k8s-agent` масштабируются на месте. Увеличить пул таким способом пока можно только с `--provider kvm`. У облачного провайдера сначала создайте машину и добавьте её командой `rdc cluster join`. Пул `ceph` увеличивается напрямую через cephadm.

## Получение kubeconfig

```bash
rdc cluster kubeconfig prod
```

Kubeconfig загружается по SSH по запросу и кэшируется локально с правами только для владельца. В файле конфигурации он никогда не хранится.

## Снимок кластера

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Снимок охватывает каждое хранилище данных на Ceph в один момент и ничего не останавливает. Он согласован на уровне сбоя: если нужно включить конкретную запись, сначала синхронизируйте её. Хранилища данных на локальном бэкенде показываются как находящиеся вне снимка.

## Связанные материалы

- [Kubernetes](/ru/docs/kubernetes)
- [Платформа Kubernetes](/ru/docs/kubernetes-platform)
- [Настройка машины](/ru/docs/setup)
