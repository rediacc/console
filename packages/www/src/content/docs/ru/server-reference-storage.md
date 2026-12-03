---
title: "Справочник по серверу: хранилище"
description: "Бэкенды хранилища данных на сервере: локальный BTRFS или Ceph RBD, как работают форки в каждом и renet kube для узлов кластера."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: ru
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Справочник по серверу: хранилище

Хранилище данных содержит репозитории машины. Оно либо локальное (файловая система BTRFS на диске машины, вариант по умолчанию), либо основано на внешнем кластере Ceph через образ RBD. Бэкенд выбирается при инициализации хранилища данных. Команды репозиториев ведут себя одинаково на обоих. Обзор команд описан в разделе [Справочник по серверу: команды](/ru/docs/server-reference-commands).

## Инициализация хранилища данных

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## Чем различаются форки

- **Local:** форк это reflink BTRFS образа репозитория.
- **Ceph:** форк это снимок RBD, защищённый и клонированный. Создайте его на уровне хранилища данных командой `renet datastore fork --parent {image} --tag {tag}`.

Оба варианта используют копирование при записи и выполняются за постоянное время независимо от объёма данных. О модели читайте в разделе [Архитектура](/ru/docs/architecture).

В бэкенде Ceph нет шифрования отдельных образов, поэтому память узла зависит от настройки daemon Ceph. Второй клиент может подключить тот же образ только для чтения с локальным наложением с копированием при записи, что подходит для масштабирования с преобладанием чтения.

## Пакеты Ceph в openSUSE Leap

В openSUSE Leap 16.0 `renet ceph install` устанавливает зафиксированную сборку `ceph-common` и `cephadm` из вышестоящего репозитория OBS. OBS хранит только последнюю сборку, поэтому зафиксированная пропадает при пересборке OBS. Чтобы установить из копии, поместите один URL в первую строку `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Зеркало должно отдавать репозиторий OBS без изменений, потому что проверки подписей остаются включёнными. Репозиторий, подписанный заново чужим ключом, отклоняется. Переменная окружения `REDIACC_CEPH_ZYPPER_MIRROR` переопределяет файл, а недопустимое значение игнорируется с записью в журнал.

## Узлы кластера

На узле кластера `renet kube` это аналог `renet compose`. Он задаёт `KUBECONFIG` и применяет манифесты или чарты Helm из `up()` в Rediaccfile:

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

Пользовательский сценарий описан в разделе [Kubernetes](/ru/docs/kubernetes) и выполняется через `rdc cluster` и команды репозитория.

## Связанные материалы

- [Справочник по серверу](/ru/docs/server-reference)
- [Платформа Kubernetes](/ru/docs/kubernetes-platform)
- [Настройка машины](/ru/docs/setup)
