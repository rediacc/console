---
title: "Sunucu Başvurusu: Komutlar"
description: "Bir sunucudaki depolar, compose, daemon'lar, vekil sunucu, durum ve bakım için rdc komutları ve sunucunun kendisinde çalışan birkaç komut."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: tr
sourceHash: "d732fc8522eecb7b"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Sunucu Başvurusu: Komutlar

Her sunucu görevi için iş istasyonundan çalışan, kimlik bilgilerini yöneten ve makineyi bulan bir `rdc` komutu vardır. Birkaç komut ise sunucunun kendisinde, bir Rediaccfile içinde veya `rdc term connect` ile açılan bir root kabuğunda çalışır. Tüm bayrakları görmek için herhangi bir komutu `--help` ile çalıştırın. İş akışları için bkz. [Sunucu Başvurusu](/tr/docs/server-reference).

## Depolar

| Görev | Komut |
|---|---|
| Listeleme | `rdc repo list -m server-1` |
| Ayrıntılar | `rdc repo status my-app` |
| Oluşturma | `rdc repo create my-app -m server-1 --size 2G` |
| Başlatma (bağla, sonra `up()`) | `rdc repo up my-app` |
| Durdurma (`down()`) | `rdc repo down my-app` |
| Fork (boyutu ne olursa olsun saniyeler içinde hazır) | `rdc repo fork my-app --tag {tag}` |
| Çalışırken büyütme | `rdc repo expand my-app --size 4G` |
| Silme, disk en az 7 gün saklanır | `rdc repo delete my-app` |
| Silinen bir uygulamayı geri getirme | `rdc repo undelete my-app` |

## Compose ve Docker

Bir Rediaccfile içinde `up()` ve `down()`, servisleri sunucudaki Rediacc ajanının bir komutu olan `renet compose` ile başlatır ve durdurur:

```bash
renet compose -- up -d
renet compose -- down
```

İş istasyonundan logları okumak ve bir konteynerde komut çalıştırmak için `rdc` kullanın:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Compose'u `docker-compose.yml` dosyasını içeren dizinden çalıştırın.

## Durum

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemon'lar

Her deponun, depoyla birlikte başlatılıp durdurulan kendi Docker daemon'u vardır:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Vekil sunucu

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Sunucuda `sudo renet proxy status`, `sudo renet proxy routes` ve `sudo renet proxy health` vekil sunucuyu, rotalarını ve bunların sağlığını bildirir. Rotalar konteyner etiketlerinden gelir. Bkz. [Ağ İletişimi](/tr/docs/networking).

## Yedekler

`rdc backup snapshot` ile `rdc repo push` veya `rdc repo pull` kullanın. Bunlar kimlik bilgilerini ve makine çözümlemesini yönetir. Bkz. [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore).

## Bakım

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Dosya sistemi sandbox'ı

Bir depoya `rdc term connect my-app` veya `rdc vscode connect my-app` ile açılan kabuk oturumları yalnızca o deponun dosyalarıyla sınırlıdır. Bu sınırlamayı sunucu uygular, yapılandırmanız gereken bir şey yoktur.

## Hub

`renet hub`, sunucuda kullanıcı başına ortamları kurar ve yönetir. Bkz. [Hub](/tr/docs/hub).

## İlgili sayfalar

- [Sunucu Başvurusu](/tr/docs/server-reference)
- [Sunucu Başvurusu: depolama](/tr/docs/server-reference-storage)
- [CLI ve sunucu ajanı](/tr/docs/cli-and-server-agent)
