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
sourceHash: "20ad6aa3bc16b585"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Kubernetes

Кластеры Kubernetes следуют той же модели, что и репозитории Docker. Кластер это именованный набор машин, репозиторий это пространство имён в нём, а форки копируют данные мгновенно. Работающий кластер вместе с данными можно форкнуть или перенести на другую машину или в другой дата-центр с коротким переключением. Рабочие нагрузки перезапускаются на целевой стороне, поэтому это измеряемое переключение, а не работа без простоя.

Кластер работает на [k3s](https://k3s.io/), который устанавливает и обслуживает renet.

## Понятия

| Понятие | Репозиторий Docker | Репозиторий Kubernetes |
|---|---|---|
| Среда выполнения | Изолированный Docker daemon | Пространство имён в кластере |
| Переменная окружения | `DOCKER_HOST` | `KUBECONFIG` |
| Обёртка развёртывания | `renet compose` | `renet kube` |
| Форк | Копия репозитория | Копия пространства имён и его томов |
| Копия целого места | Неприменимо | `rdc cluster fork`, `rdc cluster migrate` |

Узлы кластера регистрируются как обычные машины с именами `<cluster>-<pool>-<n>`. Команды статуса, терминала и резервного копирования работают с ними без изменений.

## Создание репозитория в кластере

Среду выполнения определяет место репозитория. Флага типа нет.

```bash
rdc repo create shop -m server-1 --size 10G     # Docker repository on a machine
rdc repo create shop --datastore prod --size 10G  # Kubernetes repository: namespace "shop" in cluster "prod"
```

Большинство команд репозитория принимают репозиторий Kubernetes и сами определяют его размещение: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` и другие. Чтобы использовать `kubectl` напрямую:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Поддержка обеих сред выполнения в Rediaccfile

Перенос репозитория между Docker и Kubernetes опирается на соглашение, а не на преобразование манифестов. Репозиторий, который предоставляет оба пути в `up()` и `down()`, свободно переносится в обе стороны. `KUBECONFIG` задан для целевого кластера, а `DOCKER_HOST` для целевой машины.

```bash
up() {
  if [ -n "$KUBECONFIG" ]; then
    renet kube apply -f manifests/
  else
    renet compose -- up -d
  fi
}
```

Репозиторий без среды выполнения назначения отклоняется после передачи данных с сообщением, называющим недостающий путь. Ничего не повреждается.

## Форк репозитория

```bash
rdc repo fork shop --tag joseph
```

Команда создаёт пространство имён `shop-joseph` в том же кластере, клонирует каждый том с копированием при записи и разворачивает рабочие нагрузки. URL форка сразу работает под wildcard-сертификатом родителя. Форки всегда копируют данные и занимают секунды независимо от объёма данных. Об URL читайте в разделе [Сеть](/ru/docs/networking).

## Форк или перенос целого кластера

Операции над целым кластером действуют на всё место со всеми его репозиториями:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to spare              # move with hot pre-copy, then a short stop-and-restart
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Копия согласована на уровне сбоя, как после отключения питания. По умолчанию форк кластера держит записи во временном наложении (`--writes local`). Передайте `--writes ceph` для долговечного клона. Целевым должен быть другой кластер, так как два кластера не могут делить один хост.

## Связанные материалы

- [Кластеры Kubernetes](/ru/docs/kubernetes-clusters): объявление, создание, масштабирование и снимки
- [Платформа Kubernetes](/ru/docs/kubernetes-platform): хранилище, дистрибутив, реестр и URL
- [Сеть](/ru/docs/networking)
- [Архитектура](/ru/docs/architecture)
