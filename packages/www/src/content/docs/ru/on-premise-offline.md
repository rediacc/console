---
title: "Локальная установка без сети и CLI"
description: "Установка сервера на машину без доступа в сеть и установка и обновление CLI с локального сервера."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: ru
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Локальная установка без сети и CLI

Машины без доступа в сеть устанавливаются из подписанного набора, собранного в другом месте. Когда сервер работает, с него можно установить CLI и настроить обновление с него. Стандартная установка описана в разделе [Локальная установка](/ru/docs/on-premise).

## Установка на машину без доступа в сеть

1. На машине с доступом в интернет соберите набор:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Команда выводит отпечаток подписанта. Передайте его на сторону без сети другим путём, не вместе с набором.

2. Перенесите набор на рабочую станцию, которая видит машину, и запустите установку:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Установка проверяет набор, ничего не вызывает у вышестоящей стороны и останавливается на шаге лицензирования. Она записывает файл запроса сертификата. Без сети работает только `--tls byo`.

3. На машине с сетью и выполненным входом выпустите сертификат:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Повторите установку из шага 2 с `--cert cert.json`.

Обновляйте так же: `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Установка CLI с сервера

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Скрипт скачивает CLI с сервера, читает канал обновлений с сервера и записывает конфигурацию по умолчанию, указывающую на него. Затем `rdc update` обращается к серверу. Переменная канала не нужна.

Без доступа в интернет также задайте расположение выпусков, чтобы обновления приходили с сервера, а не с публичной CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Работа с несколькими серверами

Именованные конфигурации разделяют среды. Каждая хранит собственный URL сервера учётных записей и токен API, поэтому переключение конфигураций переключает весь контекст.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Переменные

| Переменная | Где используется | Назначение |
|---|---|---|
| `REDIACC_SERVER_URL` | Скрипт установки | URL сервера учётных записей |
| `REDIACC_RELEASES_URL` | Скрипт установки, средство обновления | Endpoint выпусков. По умолчанию: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Скрипт установки | Переопределить канал обновлений, определённый по серверу |
| `REDIACC_ACCOUNT_SERVER` | CLI | Переопределить сервер учётных записей для всех команд |
| `REDIACC_UPDATE_CHANNEL` | CLI | Переопределить канал для `rdc update` |

CLI узнаёт открытый ключ шифрования сервера, минимальную поддерживаемую версию CLI и канал обновлений у самого сервера, поэтому нужен только URL сервера.

## Связанные материалы

- [Локальная установка](/ru/docs/on-premise)
- [Лицензирование локальной установки](/ru/docs/on-premise-licensing)
- [Каналы выпусков](/ru/docs/release-channels)
