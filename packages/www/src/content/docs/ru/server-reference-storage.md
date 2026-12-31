---
title: "Справочник по серверу: хранилище"
description: "Бэкенды хранилища данных на сервере: локальный диск или Ceph, во что обходятся форки на каждом и команда развёртывания для узлов кластера."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: ru
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Справочник по серверу: хранилище

Хранилище данных содержит репозитории машины. Оно либо локальное, на собственном диске машины (вариант по умолчанию), либо основано на внешнем кластере Ceph. Бэкенд выбирается при создании хранилища данных. Команды репозиториев ведут себя одинаково на обоих. Обзор команд описан в разделе [Справочник по серверу: команды](/ru/docs/server-reference-commands).

## Инициализация хранилища данных

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Параметры, а также команды переноса и вывода из работы описаны в разделе [Настройка машины: хранилища данных](/ru/docs/setup-datastore).

## Чем различаются форки

- **Local:** каждый репозиторий форкается отдельно командой `rdc repo fork`.
- **Ceph:** репозитории форкаются так же, а кроме того всё хранилище данных можно форкнуть разом командой `rdc datastore fork {datastore} --tag {tag}`.

В обоих случаях форк разделяет неизменённые данные с источником, поэтому он готов за секунды при любом размере и занимает дополнительный диск только по мере изменений. О модели читайте в разделе [Архитектура](/ru/docs/architecture).

На обоих бэкендах каждый репозиторий зашифрован собственным ключом. Том Ceph под ними второй раз не шифруется. В бэкенде Ceph память узла зависит от настройки самого кластера Ceph. Вторая машина может подключить то же хранилище данных только для чтения, что подходит для масштабирования с преобладанием чтения.

## Пакеты Ceph в openSUSE Leap

В openSUSE Leap 16.0 Rediacc устанавливает зафиксированную сборку `ceph-common` и `cephadm` из вышестоящего репозитория OBS. OBS хранит только последнюю сборку, поэтому зафиксированная пропадает при пересборке OBS. Чтобы установить из копии, поместите один URL в первую строку `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Зеркало должно отдавать репозиторий OBS без изменений, потому что проверки подписей остаются включёнными. Репозиторий, подписанный заново чужим ключом, отклоняется. Переменная окружения `REDIACC_CEPH_ZYPPER_MIRROR` переопределяет файл, а недопустимое значение игнорируется с записью в журнал.

## Узлы кластера

На узле кластера ничего набирать не нужно. `rdc repo up` применяет файлы из папки `manifests/` репозитория в его пространстве имён. Чтобы пользоваться `kubectl`, запускайте его на рабочей станции с kubeconfig кластера:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Пользовательский сценарий описан в разделе [Kubernetes](/ru/docs/kubernetes) и выполняется через `rdc cluster` и команды репозитория.

## Связанные материалы

- [Справочник по серверу](/ru/docs/server-reference)
- [Платформа Kubernetes](/ru/docs/kubernetes-platform)
- [Настройка машины](/ru/docs/setup)
