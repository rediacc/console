---
title: "Araçlar"
description: "Dosyaları eşitleyin, terminaller açın, bağlantı noktalarını tünelleyin ve VS Code'u makinelere ve depolara SSH üzerinden bağlayın."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: tr
sourceHash: "968cd9b127ce6f47"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Araçlar

Şu komutlar, makineler ve depolar üzerindeki günlük işi kapsar: `repo sync` dosyaları taşır, `term` kabuklar açar, `repo logs` ve `repo exec` konteynerlere ulaşır ve `vscode` bir düzenleyici açar. Hepsi SSH üzerinden çalışır. CLI kendini güncelleme [Kurulum](/tr/docs/installation) sayfasındadır.

## Dosyaları eşitleme

`repo sync`, SSH üzerinden rsync kullanır. Uzak yollar depo bağlama noktasına göredir.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local`, yüklemede birkaç yol kabul eder. `--remote` ve `--remote-file` birbirini dışlar ve `--remote-file` tam olarak bir yerel dosya alır.

| Seçenek | Açıklama |
|--------|-------------|
| `--dry-run` | Aktarmadan değişiklikleri önizler |
| `--mirror` | Hedefteki fazla dosyaları siler; yalnızca dizin kaynakları |
| `--verify` | Aktarımdan sonra sağlama toplamlarını doğrular |
| `--exclude <patterns...>` | Eşleşen yolları atlar |

## Terminal açma

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Bir makine adı sunucuda bir kabuk açar. Bir depo adı, `DOCKER_HOST` deponun kendi daemon'una ayarlı olarak depo sandbox'ının içinde bir kabuk açar; böylece `docker ps` yalnızca onun konteynerlerini listeler. `-c` tek bir komut çalıştırır ve çıkar.

## Konteynerlere ulaşma

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

İki komut da konteyneri `-c` ile adlandırır. `repo logs` ayrıca `--lines <n>` ve `--timestamps` alır. `repo exec`, bir kabuğun ihtiyaç duyduğu stdin'i açık tutmak için `-i` ve `-u <user>` alır.

Bir makinedeki konteyner durumu `rdc machine status server-1 --containers` çıktısından gelir.

## Bağlantı noktası yönlendirme

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tünel, konteynere ulaşan yerel bir bağlantı noktası açar. `--port` olmadan komut, çalışan tek bir konteynerin bağlantı noktasını algılar.

## VS Code kullanma

[Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) uzantısını kurun, ardından:

```bash
rdc vscode connect my-app
```

Komut VS Code'u bulur, SSH yapılandırmasını yazar ve depo yolunda bir Remote SSH penceresi açar. İlgili komutlar:

`rdc vscode list` oluşturduğu bağlantıları gösterir, `rdc vscode cleanup --all` hepsini kaldırır, `-c <name>` ise tek bir bağlantıyı kaldırır ve `rdc vscode check` VS Code'u ve uzantıyı doğrular.

### Tarayıcıda VS Code

Yerel VS Code olmadan, düzenleyiciyi depo sandbox'ının içinden sunun ve herhangi bir tarayıcıda açın:

```bash
rdc vscode connect my-app --browser
```

Düzenleyici sunucusu makineye bir kez kurulur ve sandbox içinde çalışır; böylece dosya ağacı ve terminal, deponun gördüğünü tam olarak görür. Bir SSH tüneli ve oturum başına bir URL tarayıcıyı açar. Sunucu, tünel kapandıktan sonra da çalışmaya devam eder; bu yüzden yeniden bağlanma onu yeniden kullanır. Onu `rdc vscode serve status my-app` ve `rdc vscode serve stop my-app` ile yönetin.

| Seçenek | Açıklama |
|--------|-------------|
| `--no-open` | Tarayıcıyı açmak yerine URL'yi yazdırır |
| `--url-only` | Betikler için tek bir URL satırı yazdırır ve tüneli tutar |
| `--server-provider <id>` | `openvscode` (varsayılan) veya `code-server` |
| `--server-archive <file>` | İnternet olmadan, makinede zaten bulunan bir tar arşivinden kurar |

## İlgili sayfalar

- [Depolar](/tr/docs/repositories)
- [CLI ve sunucu ajanı](/tr/docs/cli-and-server-agent)
- [Kopya Kağıdı](/tr/docs/rdc-cheat-sheet)
- [Sorun Giderme](/tr/docs/troubleshooting)
