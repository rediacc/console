---
title: "Инструменти"
description: "Синхронизирайте файлове, отваряйте терминали, пренасочвайте портове и свързвайте VS Code с машини и хранилища през SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: bg
sourceHash: "968cd9b127ce6f47"
---

# Инструменти

Тези команди покриват ежедневната работа с машини и хранилища: `repo sync` мести файлове, `term` отваря обвивки, `repo logs` и `repo exec` дават достъп до контейнерите, а `vscode` отваря редактор. Всички работят през SSH. Самоактуализацията на CLI е описана в [Инсталиране](/bg/docs/installation).

## Синхронизиране на файлове

`repo sync` използва rsync през SSH. Отдалечените пътища са спрямо точката на монтиране на хранилището.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

При качване `--local` приема няколко пътя. `--remote` и `--remote-file` се изключват взаимно, а `--remote-file` приема точно един локален файл.

| Опция | Описание |
|--------|-------------|
| `--dry-run` | Преглед на промените без прехвърляне |
| `--mirror` | Изтриване на излишните файлове в дестинацията; само когато източникът е папка |
| `--verify` | Проверка на контролните суми след прехвърлянето |
| `--exclude <patterns...>` | Пропускане на съвпадащите пътища |

## Отваряне на терминал

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Име на машина отваря обвивка на сървъра. Име на хранилище отваря обвивка в изолираната среда (sandbox) на хранилището, с `DOCKER_HOST`, насочен към собствения демон на хранилището, така че `docker ps` показва само неговите контейнери. `-c` изпълнява една команда и приключва.

## Достъп до контейнерите

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

И двете команди посочват контейнера с `-c`. `repo logs` приема също `--lines <n>` и `--timestamps`. `repo exec` приема `-i`, за да остане stdin отворен, което е нужно за обвивка, и `-u <user>`.

Състоянието на контейнерите на цяла машина се вижда с `rdc machine status server-1 --containers`.

## Пренасочване на порт

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Тунелът отваря локален порт, който води до контейнера. Без `--port` командата открива порта, когато работи само един контейнер.

## Използване на VS Code

Инсталирайте разширението [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), след което:

```bash
rdc vscode connect my-app
```

Командата намира VS Code, записва SSH конфигурацията и отваря Remote SSH прозорец с пътя на хранилището. Свързани команди:

`rdc vscode list` показва връзките, които е създала, `rdc vscode cleanup --all` ги премахва всички, `-c <name>` премахва една, а `rdc vscode check` проверява VS Code и разширението.

### VS Code в браузъра

Без локален VS Code редакторът може да се предостави от изолираната среда на хранилището и да се отвори във всеки браузър:

```bash
rdc vscode connect my-app --browser
```

Сървърът на редактора се инсталира веднъж на машината и работи в изолираната среда, така че файловото дърво и терминалът виждат точно това, което вижда хранилището. SSH тунел и URL адрес за сесията отварят браузъра. Сървърът продължава да работи след затваряне на тунела, така че повторното свързване го използва отново. Управлявайте го с `rdc vscode serve status my-app` и `rdc vscode serve stop my-app`.

| Опция | Описание |
|--------|-------------|
| `--no-open` | Извежда URL адреса, вместо да отваря браузъра |
| `--url-only` | Извежда един ред с URL адреса за скриптове и държи тунела |
| `--server-provider <id>` | `openvscode` (по подразбиране) или `code-server` |
| `--server-archive <file>` | Инсталиране от архив, който вече е на машината, без интернет |

## Свързани теми

- [Хранилища](/bg/docs/repositories)
- [CLI и агентът на сървъра](/bg/docs/cli-and-server-agent)
- [Кратка справка](/bg/docs/rdc-cheat-sheet)
- [Отстраняване на проблеми](/bg/docs/troubleshooting)
