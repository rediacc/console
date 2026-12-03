---
title: "Sunucu Başvurusu: Komutlar"
description: "Bir sunucudaki depolar, compose, daemon'lar, vekil sunucu, durum, kontrol noktaları ve bakım için renet komutları."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: tr
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Sunucu Başvurusu: Komutlar

`renet` sunucu tarafı ikili dosyasıdır ve root (`sudo`) gerektirir. Çoğu görevin, kimlik bilgilerini ve makine çözümlemesini ele alan ve bir iş istasyonundan tercih edilen bir `rdc` karşılığı vardır. Her bayrak için `renet <command> --help` çalıştırın. Düzen ve iş akışları için bkz. [Sunucu Başvurusu](/en/docs/server-reference).

## Depolar

| Görev | Komut |
|---|---|
| Listeleme | `renet repository list` |
| Ayrıntılar | `renet repository status --name {uuid}` |
| Oluşturma | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| Başlatma (bağla, sonra `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| Durdurma (`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| Fork (anlık, copy-on-write) | `renet repository fork --name {uuid} --tag {tag}` |
| Çalışırken büyütme | `renet repository expand --name {uuid} --size 4G` |
| Tüm veriyle silme | `renet repository delete --name {uuid} --network-id {id}` |

## Compose ve Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

Compose'u `docker-compose.yml` dosyasını içeren dizinden çalıştırın.

## Durum

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## Daemon'lar

Her deponun kendi Docker daemon'u vardır:

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## Vekil sunucu

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

Rotalar konteyner etiketlerinden gelir. Bkz. [Ağ İletişimi](/en/docs/networking).

## Kontrol noktaları

Kontrol noktaları çalışan konteynerlerin durumunu kaydeder (CRIU):

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## Yedekler

Kimlik bilgilerini ve makine çözümlemesini yönettikleri için `renet backup` komutları yerine `rdc backup snapshot` ile `rdc repo push` veya `rdc repo pull` kullanın. Bkz. [Yedekleme ve Geri Yükleme](/en/docs/backup-restore).

## Bakım

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## Dosya sistemi sandbox'ı

Bir depoya SSH oturumları bir Landlock dosya sistemi sandbox'ı içinde çalışır. `renet sandbox-exec --detect`, çekirdeğin bunu destekleyip desteklemediğini bildirir.

## Hub

`renet hub`, kullanıcı başına ortamları kurar ve yönetir. Bkz. [Hub](/en/docs/hub).

## İlgili sayfalar

- [Sunucu Başvurusu](/en/docs/server-reference)
- [Sunucu Başvurusu: depolama](/en/docs/server-reference-storage)
- [rdc vs renet](/en/docs/rdc-vs-renet)
