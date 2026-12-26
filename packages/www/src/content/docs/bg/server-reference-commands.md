---
title: "Справочник за сървъра: команди"
description: "Командите на rdc за хранилища, compose, демони, прокси, състояние, контролни точки и поддръжка на сървър и няколкото команди, изпълнявани на самия сървър."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: bg
sourceHash: "7cddf6671a5237c9"
---

# Справочник за сървъра: команди

Всяка задача на сървъра има команда `rdc`, която се изпълнява от работната станция, управлява данните за достъп и намира машината. Няколко команди се изпълняват на самия сървър, в Rediaccfile или в root обвивка, отворена с `rdc term connect`. Изпълнете която и да е команда с `--help`, за да видите всички флагове. За работните процеси вижте [Справочник за сървъра](/bg/docs/server-reference).

## Хранилища

| Задача | Команда |
|---|---|
| Списък | `rdc repo list -m server-1` |
| Подробности | `rdc repo status my-app` |
| Създаване | `rdc repo create my-app -m server-1 --size 2G` |
| Стартиране (монтиране, после `up()`) | `rdc repo up my-app` |
| Спиране (`down()`) | `rdc repo down my-app` |
| Разклоняване (готово за секунди, независимо от размера) | `rdc repo fork my-app --tag {tag}` |
| Увеличаване по време на работа | `rdc repo expand my-app --size 4G` |
| Изтриване с всички данни | `rdc repo delete my-app` |

## Compose и Docker

В Rediaccfile функциите `up()` и `down()` стартират и спират услугите с `renet compose`, команда на агента на Rediacc на сървъра:

```bash
renet compose -- up -d
renet compose -- down
```
От работната станция четете дневници и изпълнявайте команди в контейнер с `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```
Изпълнявайте compose от папката, която съдържа `docker-compose.yml`.

## Състояние

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```
## Демони

Всяко хранилище има собствен Docker демон, който се стартира и спира заедно с хранилището:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```
## Прокси

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```
На сървъра `sudo renet proxy status`, `sudo renet proxy routes` и `sudo renet proxy health` показват проксито, маршрутите му и тяхното състояние. Маршрутите идват от етикетите на контейнерите. Вижте [Мрежа](/bg/docs/networking).

## Контролни точки

Контролната точка запазва състоянието на работещите контейнери, така че разклонение или възстановяване да ги продължи оттам, където са били. Направете такава при разклоняване:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```
При първото `rdc repo up` разклонението продължава запазените процеси. Образът на паметта се възстановява само когато върху диска не се е изпълнявало нищо, откакто е бил създаден. В противен случай приложението стартира от своя диск и rdc съобщава това. Вижте [Правила за миграция на живо](/bg/docs/rules-of-rediacc-criu).

## Резервни копия

Използвайте `rdc backup snapshot` и `rdc repo push` или `rdc repo pull`. Те управляват данните за достъп и намират машините. Вижте [Резервни копия и възстановяване](/bg/docs/backup-restore).

## Поддръжка

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```
## Изолирана файлова система

Сесиите на обвивката, отворени в хранилище с `rdc term connect my-app` или `rdc vscode connect my-app`, са ограничени до файловете на това хранилище. Ограничението се прилага от сървъра и няма нищо за конфигуриране.

## Hub

`renet hub` инсталира и управлява среди за отделните потребители на сървъра. Вижте [Hub](/bg/docs/hub).

## Свързани теми

- [Справочник за сървъра](/bg/docs/server-reference)
- [Справочник за сървъра: съхранение](/bg/docs/server-reference-storage)
- [CLI и агентът на сървъра](/bg/docs/cli-and-server-agent)
