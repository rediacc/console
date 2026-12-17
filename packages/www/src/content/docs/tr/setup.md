---
title: "Makine Kurulumu"
description: "Bir yapılandırma oluşturun, bir sunucuyu kaydedin ve şifreli depolar için hazırlayın."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: tr
sourceHash: "cf6f7b06bc6e5393"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Makine Kurulumu

Makine, depoları barındıran bir sunucudur. Birini kurmak üç komut alır: bir yapılandırma oluşturun, sunucuyu kaydedin ve hazırlayın. Genel trafik, depolama arka uçları ve bulut sağlama isteğe bağlıdır ve kendi sayfalarında anlatılır.

## Yapılandırma oluşturma

Yapılandırma, SSH ayarlarını, makineleri ve depo eşlemelerini tutan adlandırılmış bir dosyadır. `~/.config/rediacc/<name>.json` içinde saklanır; varsayılan yapılandırma `rediacc.json` dosyasıdır ve ilk kullanımda otomatik oluşturulur.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

`--renet-path <path>`, Rediacc ajanının uzak makinelerde nerede bulunacağını geçersiz kılar. Anahtarı sonradan değiştirmek için `rdc config ssh set --key <path>` çalıştırın.

## Makine ekleme

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Seçenek | Açıklama |
|--------|-------------|
| `--ip <address>` | Sunucunun IP adresi veya ana makine adı |
| `--user <username>` | `sudo` yetkisi gereken SSH kullanıcısı |
| `--port <port>` | SSH bağlantı noktası, varsayılan olarak `22` |

Komut, sunucunun SSH ana makine anahtarlarını getirir. Bir sunucu yeniden kurulduktan sonra bunları `rdc machine scan-keys server-1` ile yenileyin. Kayıtlı makineleri `rdc machine list` ile listeleyin.

## Makineyi hazırlama

```bash
rdc machine setup server-1
```

Komut, eşleşen Rediacc ajanını, Docker'ı, containerd'yi ve disk şifreleme araçlarını kurar, `rediacc` sistem kullanıcısını oluşturur ve şifreli depoları tutan veri deposunu hazırlar. Yeniden çalıştırmak güvenlidir.

| Seçenek | Açıklama |
|--------|-------------|
| `--datastore-path <path>` | Sunucudaki veri deposu dizini, varsayılan olarak `/mnt/rediacc` |
| `--datastore-size <size>` | Ayrılacak disk payı, varsayılan olarak `95%`; `50G` veya `1T` kabul eder |
| `--offline` | İnternete kapalı kurulum: paket yöneticisi çağrısı yoktur; bu yüzden Docker ve araçları zaten kurulu olmalıdır |
| `--no-converge` | Daha eski bir çalışma zamanı düzeninde çalışan depo daemon'larını yeniden başlatmayı atlar |
| `--debug` | Ayrıntılı çıktı |

Veri deposu arka uçları ve yeniden boyutlandırma [Veri Depoları](/en/docs/setup-datastore) sayfasındadır.

## Bağlantıyı doğrulama

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

İlk komut SSH üzerinden tek bir komut çalıştırır. `rdc doctor` yerel araç zincirini, SSH anahtarını ve yapılandırmayı denetler. Hatalar [Sorun Giderme](/en/docs/troubleshooting) sayfasında açıklanır.

## Altyapı yapılandırması

Genel trafiği sunan bir makine bir temel alan adına, genel adreslere ve bir TLS iletişim kişisine ihtiyaç duyar. Bunlar `rdc machine infra set` ile ayarlanır ve `rdc machine infra push` ile push edilir. Seçenekler ve DNS davranışı [Genel Trafik Kurulumu](/en/docs/setup-infrastructure) sayfasındadır.

## Birden fazla yapılandırma

Ortam başına bir yapılandırma tutun ve herhangi bir komutta `--config` ile seçin:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` etkin yapılandırmayı yazdırır. `REDIACC_CONFIG` ortam değişkeni, bütün bir kabuk için birini seçer.

## İlgili sayfalar

- Yerel ve Ceph depolama için [Veri Depoları](/en/docs/setup-datastore)
- Alan adları, TLS ve DNS için [Genel Trafik Kurulumu](/en/docs/setup-infrastructure)
- Bir sağlayıcıdan sunucu oluşturmak için [Bulut Sağlama](/en/docs/setup-cloud-provisioning)
- Desteklenen sunucu işletim sistemleri için [Gereksinimler](/en/docs/requirements)
- Sonraki adım için [Depolar](/en/docs/repositories)
