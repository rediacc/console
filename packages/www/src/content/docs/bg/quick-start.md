---
title: Бърз старт
description: Инсталирайте rdc, добавете сървър и пуснете контейнеризирана услуга в криптирано хранилище.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: bg
sourceHash: "221846a8e7bff970"
---

# Бърз старт

Rediacc поддържа криптирани, изолирани контейнерни среди на собствените сървъри на клиента. Хранилището е един криптиран файл на диска. Когато се монтира, то става папка със собствен Docker демон и с данните на приложението. Тази страница ви води от нова работна станция до работеща услуга и нейно разклонение.

Инструментите са два. `rdc` е CLI на работната станция. Агентът на Rediacc работи на сървъра и се инсталира с `rdc machine setup`, така че на сървъра не инсталирате нищо ръчно.

## Инсталиране на CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` проверява инструментите и SSH ключа. Инсталирането в Windows, с пакетен мениджър и с Docker е описано в [Инсталиране](/bg/docs/installation), а изискванията към сървъра са в [Изисквания](/bg/docs/requirements).

## SSH ключ за rdc

Публичният ключ на работната станция трябва да е добавен на сървъра като доверен.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Добавяне и настройване на сървъра

Ако имате акаунт, преди да добавите сървър, изпълнете `rdc auth login` и след това [`rdc vault enable`](/bg/docs/config-storage-sync). Тогава порталът на акаунта ще показва сървърите и приложенията на този компютър.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Настройването сканира хост ключовете, инсталира агента на Rediacc и създава криптираното хранилище за данни. Опциите са описани в [Настройка на машина](/bg/docs/setup).

## Създаване и стартиране на хранилище

1. Създайте хранилище от 2 GB. То се монтира и неговият Docker демон стартира:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Изведете шаблоните и приложете един. За да може нещо да стартира, в хранилището трябва да има `docker-compose.yml` и `Rediaccfile`:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Стартирайте услугите, след което проверете състоянието:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` монтира хранилището, когато е нужно.

## Работа в хранилището

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code и терминалът се отварят в изолираната среда на хранилището, където `docker ps` показва само контейнерите на това хранилище. Тунелът пренасочва порт на контейнер към `localhost`. Прехвърлянето на файлове и другите опции са описани в [Инструменти](/bg/docs/tools).

## Разклоняване на хранилището

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Разклонението е изолирано копие, което споделя непроменените данни с оригинала, затова е готово за секунди, колкото и голямо да е хранилището. В него можете безопасно да изпробвате миграция или надграждане. Изтриването на разклонението не засяга оригинала.

## Резервно копие и преместване

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Моментните снимки се записват в мястото за съхранение на блокове. За тях са нужни сървър за акаунти и лицензирано хранилище. `repo push` копира хранилище на друга машина. Вижте [Резервни копия и възстановяване](/bg/docs/backup-restore) за графиците, срока на съхранение и възстановяването.

## Свързани теми

- [Хранилища](/bg/docs/repositories) за промяна на размера, разклоняване и повишаване
- [Услуги](/bg/docs/services) за Rediaccfile
- [Мрежа](/bg/docs/networking) за домейни и TLS
- [Архитектура](/bg/docs/architecture) за модела на изолация
- [Ръководство за миграция](/bg/docs/migration), за да пренесете съществуващ проект
- [Правилата на Rediacc](/bg/docs/rules-of-rediacc) преди първото продукционно внедряване
- [Отстраняване на проблеми](/bg/docs/troubleshooting)
