---
title: "Bulut Sağlama"
description: "rdc CLI'ından bir bulut sağlayıcısında sunucular oluşturun ve yok edin; kurulum ve vekil sunucu yapılandırması dahil."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: tr
sourceHash: "c11ae943b94e8040"
sourceCommit: "8f6b79c367106d4c05b4d70105b14fb132b0e08a"
---

# Bulut Sağlama

Bir sunucuyu elle oluşturmak yerine bir bulut sağlayıcısını bir kez kaydedin ve `rdc machine provision` sanal makineyi oluştursun, kaydetsin ve kursun. Sağlama, iş istasyonunda kurulu olması gereken [OpenTofu](https://opentofu.org/) üzerinden çalışır.

## Hazırlık

1. OpenTofu'yu [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/) adresinden kurun.
2. Yeni sunucuların güvenmesi için yapılandırmaya bir SSH anahtarı kaydedin:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Sağlayıcı API token'ını bir ortam değişkeninde dışa aktarın. Token asla komut satırında verilmez.

## Sağlayıcı ekleme

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Seçenek | Açıklama |
|--------|-------------|
| `--provider <source>` | `linode/linode` veya `hetznercloud/hcloud` gibi bilinen sağlayıcı. Yalnızca birkaçı test edildi. AWS, Azure ve Google Cloud ayarları henüz test edilmedi |
| `--source <source>` | Özel bir sağlayıcının OpenTofu kaynağı; eşlemek için `--resource`, `--ipv4-output` ve `--ssh-key-attr` ile birlikte |
| `--token-env <var>` | API token'ını tutan ortam değişkeni |
| `--region <region>`, `--type <type>`, `--image <image>` | Yeni makineler için varsayılanlar |
| `--ssh-user <user>` | SSH kullanıcısı, varsayılan olarak `root` |

`--provider` veya `--source` değerlerinden biri zorunludur. `rdc provider list` kayıtlı sağlayıcıları gösterir ve `rdc provider remove <name>` birini siler.

## Makine sağlama

```bash
rdc machine provision prod-2 --provider my-linode
```

Komut:

1. Sanal makineyi oluşturur.
2. SSH'yi bekler.
3. Makineyi yapılandırmaya kaydeder.
4. Rediacc ajanını ve bağımlılıklarını kurar.
5. Vekil sunucuyu ve DNS'i yapılandırır; `--base-domain` verilmedikçe temel alan adını kardeş makinelerden alır.

`--region`, `--type` ve `--image`, sağlayıcı varsayılanlarını tek bir makine için geçersiz kılar. `--no-infra`, vekil sunucu ve DNS adımını atlar ve `--debug` ayrıntılı çıktı yazdırır.

## Makine sağlamayı kaldırma

```bash
rdc machine deprovision prod-2
```

Komut sanal makineyi yok eder ve yapılandırmadan kaldırır. `--force` verilmedikçe onay ister ve yalnızca `machine provision` ile oluşturulan makineler için çalışır. `--archive-repos`, makineye yerleştirilen depoların yapılandırma girdilerini, kimlik bilgileri korunarak ve geri yüklenebilir olarak arşivler.

Komut önce makinedeki depoları listeler. Depolardan birinin adı mevcut yapılandırmada yoksa ya da liste okunamıyorsa, `--force` ile bile reddedilir, çünkü başka bir yapılandırmanın deposu kaybolurdu. Artık var olmayan veya yanıt vermeyen bir makine yapılandırmadan `rdc machine remove prod-2` ile çıkarılır; bu komut hiçbir şeyi yok etmez. Sunucu hâlâ duruyorsa ardından onu sağlayıcıda silin.

## İlgili sayfalar

- Elle oluşturulan sunucular için [Makine Kurulumu](/tr/docs/setup)
- Vekil sunucu ve DNS adımı için [Genel Trafik Kurulumu](/tr/docs/setup-infrastructure)
- Sağlamayı kaldırmadan önce depoları korumak için [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
