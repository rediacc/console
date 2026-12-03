---
title: "Hub Yapılandırması"
description: "Hub ortamlarını etiketlerle yapılandırın: rotalar, konteyner şablonları, kullanıcı başına Docker, limitler, kancalar, kontrol noktaları ve geçici mod."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: tr
sourceHash: "04a64f2a1b7f01d3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub Yapılandırması

Hub'ın tüm davranışı, Hub servisindeki etiketlerle ayarlanır. Gizli değerler `hub/.env` içine aittir, asla etiketlere değil. Kurulum için bkz. [Hub](/en/docs/hub).

## Rotalar

`rediacc.hub.route.<prefix>=<port>`, `<prefix>.<domain>` adresini kullanıcının konteynerindeki bir bağlantı noktasına eşler.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Her önek ayrıca Hub bağlantı noktasına işaret eden bir Traefik yönlendiricisi gerektirir.

## Konteyner şablonu

| Etiket | Anlamı | Varsayılan |
|---|---|---|
| `rediacc.hub.image` | Konteyner imajı | `--container-image` bayrağı |
| `rediacc.hub.command` | `bash -c` uyumlu başlangıç komutu | yok |
| `rediacc.hub.user` | Konteyner kullanıcısı, root olmayan önerilir | `vscode` |
| `rediacc.hub.workspace` | Çalışma alanı bağlama noktası | `/workspace` |
| `rediacc.hub.shm_size` | Bayt cinsinden paylaşılan bellek | 1 GB |
| `rediacc.hub.docker` | `per-user`, her kullanıcıya özel bir Docker daemon'u verir | yok |

Komut, konteynerin loopback IP'si için `__SERVICE_IP__` (veya `${SERVICE_IP}`) kullanabilir. `__` biçimi, compose tarafından erken genişletmeyi önler.

## Kullanıcı başına Docker

`rediacc.hub.docker=per-user` ile her kullanıcı, konteynerinde `/var/run/docker.sock` olarak bulunan özel bir `dockerd` alır. Kullanıcılar ayrıcalıklı konteyner veya Docker-in-Docker olmadan `docker build` ve `docker run` çalıştırır; diğer kullanıcıların konteynerlerini veya imajlarını göremez. Veri kökü oturumlar arasında kalıcıdır; bu yüzden önbelleğe alınmış imajlar boşta kontrol noktalarından sağ çıkar.

## Limitler

| Etiket | Örnek | Uygulandığı yer |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 çekirdek) | Konteyner ve kullanıcının daemon'u |
| `rediacc.hub.limits.memory` | `8G` | Konteyner ve kullanıcının daemon'u |

## Birden fazla şablon

Kullanıcılar oturum açarken `https://code.example.com/_hub/login?template=python` ile bir şablon seçer. Sonraki bir oturum açmada şablonu değiştirmek konteyneri yeniden oluşturur. Şablonlar, alanları `image`, `command` ve `user` olan `rediacc.hub.templates.<name>.<field>` ile tanımlanır. `rediacc.hub.template` varsayılanı adlandırır.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Düz `rediacc.hub.image` ve `rediacc.hub.command` etiketleri örtük varsayılan şablonu tanımlar.

## Yaşam döngüsü kancaları

Kancalar konteynerde, konteyner kullanıcısı olarak çalışır.

| Etiket | Ne zaman çalışır |
|---|---|
| `rediacc.hub.hook.on_create` | Konteyner ilk oluşturulduktan sonra |
| `rediacc.hub.hook.checkpoint.pre_dump` | Bir kontrol noktasından önce, kontrol noktasına alınamayan süreçleri (X sunucusu, dbus) durdurmak için |
| `rediacc.hub.hook.checkpoint.post_restore` | Bir geri yüklemeden sonra, onları yeniden başlatmak için |

## Kontrol noktası ve boşta zaman aşımı

Hub'ı `--checkpoint` ve sıfırdan farklı bir `--idle-timeout` ile başlatın. Boştaki konteynerler bu durumda kontrol noktasına alınır ve kullanıcının daemon'u durur. Bir sonraki oturum açma, açık dosyaları, süreçleri ve terminal oturumlarını saniyeler içinde geri yükler. Bir kullanıcı için art arda üç kontrol noktası hatasından sonra Hub, o kullanıcının konteynerini durdurup yeniden oluşturmaya geri döner. `--idle-timeout=0` konteynerleri süresiz çalışır tutar.

## Geçici mod

`rediacc.hub.mode=ephemeral`, demolar, eğitim veya CI için her oturum açmada temiz bir ortam verir. Çalışma alanı RAM destekli olur ve konteyner durdurulunca kaldırılır. Varsayılan `persistent`, çalışma alanını korur.

## İlgili sayfalar

- [Hub](/en/docs/hub)
- [Hub OAuth](/en/docs/hub-oauth)
- [Hub işletimi](/en/docs/hub-operations)
