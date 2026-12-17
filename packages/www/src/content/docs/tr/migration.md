---
title: "Taşıma Rehberi"
description: "Mevcut bir projeyi dosyaları, Docker servisleri ve veritabanlarıyla birlikte şifreli bir Rediacc deposuna taşıyın."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: tr
sourceHash: "5e57054e217a547b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Taşıma Rehberi

Geleneksel bir sunucudaki ya da bir geliştirme makinesindeki mevcut bir proje, altı adımda şifreli bir depoya taşınır: depoyu oluşturun, dosyaları yükleyin, sahipliği düzeltin, bir Rediaccfile ekleyin, compose dosyasını uyarlayın ve servisleri başlatın. Ön koşullar kurulu bir [rdc CLI](/en/docs/installation) ve [Makine Kurulumu](/en/docs/setup) adımlarından geçmiş bir makinedir.

## 1. Depo oluşturma

Boyutunu proje artı Docker imajları ve konteyner verisine göre belirleyin.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Durdurulmuş bir depo `rdc repo resize` ile, çalışan bir depo ise `rdc repo expand` ile büyütülebilir.

## 2. Dosyaları yükleme

Depoyu servisleri başlatmadan bağlayın, aktarımı önizleyin, ardından yükleyin.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Yerel dizinle tam olarak eşleşmesi gereken sonraki eşitlemeler, yerelde bulunmayan uzak dosyaları silen `--mirror` ekler. Önce `--dry-run` ile çalıştırın. Daha fazla seçenek [Araçlar](/en/docs/tools) sayfasındadır.

## 3. Dosya sahipliğini düzeltme

Yüklenen dosyalar yerel kullanıcının sahipliğini taşır. Depo dosyalarının tek bir ortak sahibi vardır; böylece VS Code, terminaller ve araçların hepsi aynı erişime sahip olur. Bu komut sahipliği uygular:

```bash
rdc repo admin ownership my-project
```

Docker konteynerleri varsa komut, yazılabilir veri dizinlerini algılar ve atlar; çünkü MariaDB veya Nextcloud gibi servisler dosyalarına kendi kullanıcılarıyla sahiptir.

- Yüklemeden sonra çalıştırın.
- Veri dizinlerinin hariç tutulması gerektiğinde ilk `repo up` işleminden sonra yeniden çalıştırın. Konteynerler çalışmadan önce hiçbir şey hariç tutulmaz ve konteynerler ilk başlatmada verilerini yeniden oluşturur.
- `--uid <uid>`, eski dosyalar için farklı bir sahip seçer. Yeni depolar için varsayılanı koruyun.

## 4. Rediaccfile ekleme

Proje kökündeki `Rediaccfile`, servislerin nasıl başlayıp durduğunu tanımlar.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

`renet compose --` kullanın, asla `docker compose` veya `sudo docker` kullanmayın. Sarmalayıcı, depoların dayandığı ana makine ağını, servis başına adresleri ve servis keşfini ekler ve çıplak bir `docker compose` doğrulama sırasında reddedilir. `sudo` ayrıca `DOCKER_HOST` değişkenini düşürür; bu da konteynerleri sistem daemon'una gönderir. Yaşam döngüsü ayrıntıları [Servisler](/en/docs/services) sayfasındadır.

## 5. Compose dosyasını uyarlama

`ports:` eşlemelerini ve `network_mode`'u kaldırın ve servisleri adlarıyla bağlayın. Ayrıntılar ve öncesi sonrası örneği [Compose Dosyalarını Taşıma](/en/docs/migration-compose) sayfasındadır.

## 6. Servisleri başlatma

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up`, depoyu bağlar, Docker daemon'unu başlatır ve Rediaccfile'lardaki `up()` işlevini çalıştırır. Servisleri bir sunucu yeniden başlatmasından sonra otomatik başlatmak için sunucuda bir anahtar saklayan ve root yetkisi olan herkesin depoyu bağlayabilmesini sağlayan `rdc repo admin autostart enable my-project` komutunu çalıştırın. Bkz. [Servisler](/en/docs/services-autostart).

## Veritabanları ve bağımlılıklar

MariaDB'li WordPress ya da Redis'li bir API gibi veritabanı olan projelerde dosyaları yükleyin, konteynerlerin veri dizinlerini oluşturması için `repo up` çalıştırın, ardından sahipliği düzeltin. Yüklemede `node_modules`'u atlayın ve bağımlılıkları `up()` içinde kurun.

## Sorun giderme

| Belirti | Çözüm |
|---------|-----|
| Yüklemeden sonra izin reddedildi | `rdc repo admin ownership my-project` çalıştırın |
| Sahiplik düzeltmesinden sonra bir konteyner çalışmayı bıraktı | `rdc repo down` ile durdurun, o konteynerin veri dizinini silin ve `rdc repo up` çalıştırın; konteyner onu yeniden oluşturur |
| Bir konteyner başlamıyor | `rdc repo logs my-project -c <container>` çıktısını okuyun ve servisin `renet compose` ile başladığını doğrulayın |

## İlgili sayfalar

- [Compose Dosyalarını Taşıma](/en/docs/migration-compose)
- [Servisler](/en/docs/services)
- [Rediacc Kuralları](/en/docs/rules-of-rediacc)
- [Yedekleme ve Geri Yükleme](/en/docs/backup-restore)
