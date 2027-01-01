---
title: Hızlı Başlangıç
description: rdc'yi kurun, bir sunucu ekleyin ve şifreli bir depoda konteynerli bir servis çalıştırın.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: tr
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Hızlı Başlangıç

Rediacc, müşterinin sahip olduğu sunucularda şifreli, yalıtılmış konteyner ortamları çalıştırır. Depo diskte tek bir şifreli dosyadır; bağlandığında kendi Docker daemon'u ve uygulama verisi olan bir klasöre dönüşür. Bu sayfa, yeni bir iş istasyonundan çalışan bir servise ve onun bir fork'una gider.

İki araç söz konusudur. `rdc`, iş istasyonundaki CLI'dır. Rediacc ajanı sunucuda çalışır ve `rdc machine setup` tarafından kurulur; bu yüzden sunucuya elle hiçbir şey kurulmaz.

## CLI'ı kurma

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` araç zincirini ve SSH anahtarını denetler. Windows, paket yöneticileri ve Docker [Kurulum](/tr/docs/installation) sayfasında; sunucu gereksinimleri [Gereksinimler](/tr/docs/requirements) sayfasındadır.

## rdc'ye bir SSH anahtarı verme

Sunucu, iş istasyonunun açık anahtarına güvenmelidir.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Sunucuyu ekleme ve kurma

Hesabınız varsa, sunucu eklemeden önce `rdc auth login` ve ardından [`rdc vault enable`](/tr/docs/config-storage-sync) komutlarını çalıştırın. Böylece hesap portalı bu bilgisayarın sunucularını ve uygulamalarını listeler.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Kurulum ana makine anahtarlarını tarar, Rediacc ajanını yükler ve şifreli veri deposunu oluşturur. Seçenekler [Makine Kurulumu](/tr/docs/setup) sayfasındadır.

## Depo oluşturma ve başlatma

1. 2 GB'lık bir depo oluşturun. Depo bağlanır ve Docker daemon'u başlar:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Şablonları listeleyin ve birini uygulayın. Bir şey başlamadan önce depo için bir `docker-compose.yml` ve bir `Rediaccfile` gerekir:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Servisleri başlatın, ardından durumu denetleyin:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up`, gerektiğinde depoyu bağlar.

## Depo içinde çalışma

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code ve terminal, `docker ps` komutunun yalnızca bu deponun konteynerlerini listelediği depo sandbox'ının içinde açılır. Tünel, bir konteyner bağlantı noktasını `localhost`'a yönlendirir. Dosya aktarımı ve daha fazla seçenek [Araçlar](/tr/docs/tools) sayfasındadır.

## Depoyu fork'lama

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Fork, değişmeyen veriyi asılla paylaşan yalıtılmış bir kopyadır; bu yüzden depo ne kadar büyük olursa olsun saniyeler içinde hazır olur. Bir taşımayı veya yükseltmeyi denemek için güvenli bir yerdir. Fork'u silmek aslına dokunmaz.

## Yedekleme ve taşıma

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Anlık görüntüler parça deposuna gider ve bir hesap sunucusu ile lisanslı bir depo gerektirir. `repo push`, bir depoyu başka bir makineye kopyalar. Zamanlamalar, saklama ve geri yüklemeler için bkz. [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore).

## İlgili sayfalar

- Yeniden boyutlandırma, fork ve yükseltme için [Depolar](/tr/docs/repositories)
- Rediaccfile için [Servisler](/tr/docs/services)
- Alan adları ve TLS için [Ağ İletişimi](/tr/docs/networking)
- Yalıtım modeli için [Mimari](/tr/docs/architecture)
- Mevcut bir projeyi getirmek için [Taşıma Rehberi](/tr/docs/migration)
- İlk üretim dağıtımından önce [Rediacc Kuralları](/tr/docs/rules-of-rediacc)
- [Sorun Giderme](/tr/docs/troubleshooting)
