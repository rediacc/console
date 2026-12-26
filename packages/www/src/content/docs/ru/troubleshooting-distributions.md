---
title: "Устранение неполадок: дистрибутивы"
description: "Решение проблем с отказами SELinux и AppArmor, ошибками менеджеров пакетов и отсутствующим модулем ядра на поддерживаемых серверных ОС."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: ru
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Устранение неполадок: дистрибутивы

Поддерживаемые серверные ОС: Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 и Oracle Linux 10 ([Требования](/ru/docs/requirements)). Они различаются политикой безопасности и менеджером пакетов. В большинстве случаев настройка проходит без изменений, а исключения разобраны ниже.

## Отказы SELinux

В Fedora 43 и Oracle Linux 10 SELinux работает в принудительном режиме. Настройка не устанавливает собственную политику. Если настройка завершается отказами в доступе, найдите их в журнале аудита:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Если в отказе указан путь к файлу, восстановите метку командой `restorecon -v /path`, а SELinux не отключайте. Чтобы временно исключить или подтвердить влияние SELinux, выполните `sudo setenforce 0`, а когда метка исправлена, `sudo setenforce 1`.

## Отказы AppArmor

В Ubuntu 24.04 и openSUSE Leap 16.0 работает AppArmor. Если контейнер заблокирован, поищите отказ:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Сервис, который блокируется профилем, может указать `security_opt: [apparmor=unconfined]` в своём compose-файле. Тогда он работает без этой защиты, поэтому делайте так только там, где ничто другое не помогает. См. [Правила Rediacc](/ru/docs/rules-of-rediacc).

## Ошибки менеджера пакетов

| ОС | Ошибка | Решение |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Кэш ненадолго отстал. Повторите `apt-get update` примерно через 15 секунд |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Устарели метаданные репозитория. Выполните `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Один раз выполните `sudo zypper refresh rediacc` |

## Не хватает модуля ядра

В RHEL 10, Rocky Linux 10 и AlmaLinux 10 команда `rdc machine setup` останавливается с сообщением, в котором есть `failed to load` и `module`. Отсутствует модуль ядра, который нужен Rediacc для хранилища.

Штатное ядро RHEL 10 поставляется без этого модуля: это решение дистрибутива, а не сбой Rediacc. Используйте Oracle Linux 10: его ядро Unbreakable Enterprise Kernel по умолчанию его включает. См. [Требования](/ru/docs/requirements).

## Связанные материалы

- [Устранение неполадок](/ru/docs/troubleshooting)
- [Требования](/ru/docs/requirements)
