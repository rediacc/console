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
sourceHash: "4501bb7c04b05623"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Taşıma Rehberi

Geleneksel bir sunucudaki ya da bir geliştirme makinesindeki mevcut bir proje, altı adımda şifreli bir depoya taşınır: depoyu oluşturun, dosyaları yükleyin, sahipliği düzeltin, bir Rediaccfile ekleyin, compose dosyasını uyarlayın ve servisleri başlatın. Ön koşullar kurulu bir [rdc CLI](/en/docs/installation) ve [Makine Kurulumu](/en/docs/setup) adımlarından geçmiş bir makinedir.

Bir depo, uygulamayı ve verilerini barındırır. Kaynak sunucunun işletim sistemi taşınmaz.

## Önce uygulamayı denetleyin

`rdc repo import-check`, bir uygulamayı bugün çalıştığı yerde denetler ve taşınmasını hazırlar. Yalnızca okur: kaynakta hiçbir şeyi değiştirmez, oraya hiçbir şey kurmaz ve yazdırdığı adımların hiçbirini çalıştırmaz.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Kaynak, yapılandırmanın SSH anahtarını kabul eden bir Linux makinesidir. `rdc machine setup` gerektirmez. `-m` verilmezse komut üzerinde çalıştığı bilgisayarı, `--path <dir>` ile de bir kaynak kod ağacını denetler.

Rapor, her uygulama ve kararı için bir satırla başlar:

| Karar | Anlamı |
|---------|---------|
| ready | Depo, compose dosyasını olduğu gibi kabul eder |
| needs changes | Depo, listelenen değişikliklerden sonra kabul eder |
| needs a container first | Uygulama konteyner dışında çalışıyor veya kaynağında Dockerfile yok |
| cannot be moved as it is | Depo, uygulamanın kullandığı bir ayarı reddediyor veya uygulama yalnızca Windows'ta çalışıyor |
| unknown | Bir şey okunamadı; rapor neyin okunamadığını söyler |

Hazır olan veya değişiklik gerektiren bir uygulama için ayrıca bir depo boyutu, taslak bir Rediaccfile ve taşıma komutları sırasıyla verilir. Rapor gizli bilgilerin adlarını yazar, değerlerini asla göstermez. Sonunda neyin denetlenmediği belirtilir. `-o json` ile bir yapay zekâ ajanı aynı raporu okur.

Bir veritabanı, yazma sürerken dosya dosya kopyalanmamalıdır. Adımlar kopyalama için uygulamayı durdurur ve ardından yeniden başlatır.

Bir Windows makinesi incelenemez. Komut bunu söyler ve bunun yerine bir kontrol listesi yazdırır. `--path` ile bir kaynak kod ağacındaki .NET projelerini okur ve hangilerinin Linux üzerinde çalışabileceğini bildirir.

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

Makinedeki Rediacc ajanının komutu olan `renet compose --` kullanın, asla `docker compose` veya `sudo docker` kullanmayın. Sarmalayıcı, depoların dayandığı ana makine ağını, servis başına adresleri ve servis keşfini ekler ve çıplak bir `docker compose` doğrulama sırasında reddedilir. `sudo` ayrıca `DOCKER_HOST` değişkenini düşürür; bu da konteynerleri sistem daemon'una gönderir. Yaşam döngüsü ayrıntıları [Servisler](/en/docs/services) sayfasındadır.

## 5. Compose dosyasını uyarlama

`ports:` eşlemelerini ve `network_mode`'u kaldırın ve servisleri adlarıyla bağlayın. Ayrıntılar ve öncesi sonrası örneği [Compose Dosyalarını Taşıma](/en/docs/migration-compose) sayfasındadır.

## 6. Servisleri başlatma

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up`, depoyu bağlar, Docker daemon'unu başlatır ve Rediaccfile'lardaki `up()` işlevini çalıştırır. Servisleri bir sunucu yeniden başlatmasından sonra otomatik başlatmak için sunucuda bir anahtar saklayan ve root yetkisi olan herkesin depoyu bağlayabilmesini sağlayan `rdc repo admin autostart enable my-project` komutunu çalıştırın. Bkz. [Açılışta otomatik başlatma](/tr/docs/services-autostart).

## Veritabanları ve bağımlılıklar

MariaDB'li WordPress ya da Redis'li bir API gibi veritabanı olan projelerde dosyaları yükleyin, konteynerlerin veri dizinlerini oluşturması için `repo up` çalıştırın, ardından sahipliği düzeltin. Halihazırda veri içeren bir veritabanı, dosyaları kopyalanmadan önce kaynakta durdurulur veya kendi döküm (dump) aracıyla taşınır. Yüklemede `node_modules`'u atlayın ve bağımlılıkları `up()` içinde kurun.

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
