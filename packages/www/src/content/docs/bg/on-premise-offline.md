---
title: "Локална инсталация без интернет и CLI"
description: "Инсталирайте сървъра на машина без връзка с интернет и инсталирайте и актуализирайте CLI от локалния сървър."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: bg
sourceHash: "80255c0fef27d0d8"
---

# Локална инсталация без интернет и CLI

Изолираните от интернет машини се инсталират от подписан пакет, изграден другаде. Щом сървърът работи, CLI може да се инсталира от него и да се настрои да се актуализира от него. За стандартната инсталация вижте [Локална инсталация](/bg/docs/on-premise).

## Инсталиране на машина без връзка

1. На машина с достъп до интернет изградете пакета:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Командата извежда пръстов отпечатък на подписващия. Пренесете го до изолираната страна по път, различен от пакета.

2. Преместете пакета на работната станция, която има достъп до машината, и стартирайте инсталацията:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Инсталацията проверява пакета, не се свързва с нищо външно и спира на стъпката за лицензиране. Тя записва файл със заявка за сертификат. Без интернет работи само `--tls byo`.

3. На машина с връзка, на която сте влезли, издайте сертификата:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Пуснете отново инсталацията от стъпка 2 с `--cert cert.json`.

Актуализирайте по същия начин, с `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Инсталиране на CLI от сървъра

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Скриптът изтегля CLI от сървъра, чете от сървъра канала за актуализации и записва конфигурация по подразбиране, която сочи към него. След това `rdc update` проверява сървъра. Не е нужна променлива за канала.

Без достъп до интернет задайте и адреса на изданията, за да идват актуализациите от сървъра, а не от публичния CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Работа с няколко сървъра

Именуваните конфигурации държат средите разделени. Всяка пази свой адрес на сървъра за акаунти и свой API токен, така че смяната на конфигурацията сменя целия контекст.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Променливи

| Променлива | Използва се от | Предназначение |
|---|---|---|
| `REDIACC_SERVER_URL` | Скрипта за инсталация | Адрес на сървъра за акаунти |
| `REDIACC_RELEASES_URL` | Скрипта за инсталация и модула за актуализации | Адрес на изданията. По подразбиране: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Скрипта за инсталация | Замества канала за актуализации, разпознат от сървъра |
| `REDIACC_ACCOUNT_SERVER` | CLI | Замества сървъра за акаунти за всички команди |
| `REDIACC_UPDATE_CHANNEL` | CLI | Замества канала за `rdc update` |

CLI научава от самия сървър публичния ключ за криптиране, минималната поддържана версия на CLI и канала за актуализации, затова е нужен само адресът на сървъра.

## Свързани теми

- [Локална инсталация](/bg/docs/on-premise)
- [Лицензиране при локална инсталация](/bg/docs/on-premise-licensing)
- [Канали за издания](/bg/docs/release-channels)
