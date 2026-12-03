---
title: "Установка"
description: "Установка, обновление и откат CLI rdc в Linux, macOS и Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: ru
sourceHash: "eb7deb7b51ab8f8d"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Установка

`rdc` это единственный инструмент, который устанавливается вручную, и он работает на рабочей станции. Серверный бинарный файл `renet` загружается командой `rdc machine setup`. Выберите один из способов установки ниже, затем проверьте результат командой `rdc --version`.

## Скрипт установки

Linux и macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Бинарный файл попадает в `$HOME/.local/bin`. Если этого каталога нет в `PATH`, добавьте его в профиль оболочки.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Бинарный файл попадает в `%LOCALAPPDATA%\rediacc\bin`, а установщик предлагает добавить его в `PATH`.

## Менеджеры пакетов

Все репозитории находятся в `releases.rediacc.com/<format>/<channel>/`. Замените `stable` на `edge` для канала edge.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, совместимые с RHEL)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** требует Node.js 24.15 или новее:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Эти менеджеры пакетов устанавливают только CLI. Серверные операционные системы перечислены в разделе [Требования](/ru/docs/requirements); Rocky и Alma 10 запускают CLI, но не как серверы.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Теги: `:stable` (также `:latest`), `:edge` и `:<version>` для неизменяемой фиксации.

## Обновление и откат

| Задача | Команда |
|------|---------|
| Обновить | `rdc update` |
| Проверить без установки | `rdc update --check-only` |
| Показать версию, канал и состояние | `rdc update --status` |
| Вернуться к предыдущей версии | `rdc update --rollback` |

## Каналы выпусков

`stable` получает выпуск после семи дней на `edge`; `edge` получает каждое слияние в main. Предварительные сборки используют канал `pr-N`. Канал одинаково применяется к скриптам установки, репозиториям пакетов, тегам Docker и `rdc update`. Компромиссы описаны в разделе [Каналы выпусков](/ru/docs/release-channels).

Скрипты установки по умолчанию используют `edge` либо канал, уже сохранённый в существующей конфигурации. Чтобы выбрать другой канал, задайте переменную в оболочке, запускающей скрипт:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

CLI, установленный с сайта предварительного просмотра запроса на слияние, автоматически настраивается на этот просмотр: обновления и команды учётной записи следуют каналу и серверу `pr-N`.

## Обновления удалённого бинарного файла

Команды, которые изменяют машину, например развёртывания, резервное копирование и `rdc machine setup`, сначала устанавливают на неё подходящий `renet`. Когда бинарный файл меняется, сервер маршрутов перезапускается за одну-две секунды. Маршруты продолжают работать по последней конфигурации, существующие соединения не затрагиваются, а контейнеры приложений остаются нетронутыми. Команды только для чтения никогда не заменяют бинарный файл и выводят предупреждение, если версии различаются.

Чтобы пропустить перезапуск, используйте `--skip-router-restart` или `REDIACC_SKIP_ROUTER_RESTART=1`.

## Связанные материалы

- [Требования](/ru/docs/requirements)
- [Быстрый старт](/ru/docs/quick-start)
- [Каналы выпусков](/ru/docs/release-channels)
- [Инструменты](/ru/docs/tools)
