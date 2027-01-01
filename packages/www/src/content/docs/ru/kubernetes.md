---
title: "Kubernetes"
description: "Работа с Kubernetes по той же модели репозиториев, что и с Docker: репозиторий это пространство имён, а работающий кластер можно форкнуть или перенести вместе с данными."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: ru
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Кластеры Kubernetes следуют той же модели, что и репозитории Docker. Кластер это именованный набор машин, репозиторий это пространство имён в нём, а форки копируют данные мгновенно. Работающий кластер вместе с данными можно форкнуть или перенести на другую машину в том же хранилище Ceph с коротким переключением. Рабочие нагрузки перезапускаются на целевой стороне, поэтому это измеряемое переключение, а не работа без простоя. Перенос в кластер на другом хранилище Ceph является экспериментальным: команда его поддерживает, но его работа от начала до конца не подтверждена.

Кластер работает на [k3s](https://k3s.io/), который устанавливает и обслуживает Rediacc.

## Понятия

| Понятие | Репозиторий Docker | Репозиторий Kubernetes |
|---|---|---|
| Среда выполнения | Изолированный Docker daemon | Пространство имён в кластере |
| Переменная окружения | `DOCKER_HOST` | `KUBECONFIG` |
| Чем развёртывается | `renet compose` в Rediaccfile | Файлы в `manifests/`, которые применяет `rdc repo up` |
| Форк | Копия репозитория | Копия пространства имён и его томов |
| Копия целого места | Неприменимо | `rdc cluster fork`, `rdc cluster migrate` |

Узлы кластера регистрируются как обычные машины с именами `<cluster>-<pool>-<n>`. Команды статуса и терминала работают с ними без изменений. Резервные копии в хранилище охватывают только репозитории Docker: репозитории в кластере не входят.

## Создание репозитория в кластере

Среду выполнения определяет место репозитория. Флага типа нет.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Большинство команд репозитория принимают репозиторий Kubernetes и сами определяют его размещение: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` и другие. Чтобы использовать `kubectl` напрямую:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Развёртывание в кластере

`rdc repo up` применяет все файлы из папки `manifests/` репозитория в его пространстве имён, а затем выполняет `up()` из Rediaccfile. Вложенные папки не читаются. Для манифестов в Rediaccfile не нужна никакая команда:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` задан в обеих функциях, а `DOCKER_HOST` нет. Rediaccfile, содержащий `renet compose`, в кластере отклоняется, поэтому один Rediaccfile не может обслуживать и машину, и кластер. Rediacc не превращает файл compose в манифесты.

## Форк репозитория

```bash
rdc repo fork orders --tag joseph
```

Команда создаёт пространство имён `orders-joseph` в том же кластере, копирует каждый том и разворачивает рабочие нагрузки. С токеном Cloudflare URL форка сразу работает под wildcard-сертификатом родителя. Форки всегда копируют данные и занимают секунды независимо от объёма данных. Об URL читайте в разделе [Сеть](/ru/docs/networking).

## Форк или перенос целого кластера

Операции над целым кластером действуют на всё место со всеми его репозиториями:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Копия согласована на уровне сбоя, как после отключения питания. По умолчанию форк кластера держит записи во временном наложении (`--writes local`). Передайте `--writes ceph` для долговечного клона. Целью форка должен быть другой кластер, так как два кластера не могут делить один хост.

## Связанные материалы

- [Кластеры Kubernetes](/ru/docs/kubernetes-clusters): объявление, создание, масштабирование и снимки
- [Платформа Kubernetes](/ru/docs/kubernetes-platform): хранилище, дистрибутив, реестр и URL
- [Сеть](/ru/docs/networking)
- [Архитектура](/ru/docs/architecture)
