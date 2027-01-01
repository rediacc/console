---
title: Servisler
description: >-
  Konteynerli servisleri bir Rediaccfile ile dağıtın ve yönetin: başlatma,
  durdurma, toplu işlemler ve her servisin izlediği compose kuralları.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: tr
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Servisler

Servisler, bir deponun çalıştırdığı konteynerlerdir. Deponun içindeki bir Bash betiği olan **Rediaccfile**, onların nasıl başlayıp durduğunu tanımlar; makinedeki Rediacc ajanının komutu olan `renet compose` da onları deponun kendi Docker daemon'unda çalıştırır.

## Rediaccfile

Bir Rediaccfile `Rediaccfile` veya `rediaccfile` olarak adlandırılır ve deponun kökünde ya da ilk düzey bir alt dizinde durur. Gizli dizinler atlanır. Dosya kaynak olarak yüklenir; bu yüzden işlevleri tek bir kabuğu paylaşır ve dışa aktarılan ortamı görür.

| İşlev | Ne zaman çalışır | Başarısızlıkta |
|---|---|---|
| `up()` | Depo başladığında | Kökteki bir başarısızlık her şeyi durdurur. Bir alt dizindeki başarısızlık günlüğe yazılır ve diğerleri sürer |
| `down()` | Depo durduğunda | Elinden geleni yapar: her Rediaccfile denenir |
| `health()` | Bir sağlık denetimi çalıştığında | Çıkış `0` tamam, `1` uyarı, `2` hata, `75` hâlâ ısınıyor |
| `repair()` | `rdc repo repair` | Kendi `health()` işlevinin bildirdiğini düzeltir |

Her işlev isteğe bağlıdır. Asgari bir dosya:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

`docker compose` yerine `renet compose --` kullanın: ana makine ağını uygular, IP'leri atar ve vekil sunucunun ihtiyaç duyduğu etiketleri ekler; düz `docker compose` reddedilir. `sudo docker` kullanmayın: `sudo`, `DOCKER_HOST` değişkenini düşürür ve Rediacc onu engeller.

### Sıra ve düzen

`up`, önce kökü, ardından alt dizinleri A'dan Z'ye çalıştırır. `down`, alt dizinleri Z'den A'ya, ardından kökü çalıştırır. Bağımsız servis grupları, kendi Rediaccfile'ı ve compose dosyası olan bir alt dizin alır.

### Ortam

| Değişken | Açıklama |
|---|---|
| `REDIACC_WORKING_DIR` | Deponun bağlama yolu |
| `REDIACC_REPOSITORY` | Depo GUID'i |
| `REDIACC_NETWORK_ID` | Deponun yalıtılmış ortamının tanımlayıcısı |
| `DOCKER_HOST` | Deponun kendi Docker daemon'u |
| `{SERVICE}_IP` | `POSTGRES_IP` gibi her servisin adresi |

Sağlık, onarım, zaman aşımları ve kapanış davranışı [Rediaccfile yaşam döngüsü](/tr/docs/services-lifecycle) sayfasındadır.

## Başlatma ve durdurma

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up`, gerekirse depoyu bağlar, Docker daemon'unu başlatır, servis haritasını compose dosyalarından üretir ve her Rediaccfile'da `up()` çalıştırır. Çıktı ardından her servisin vekil sunucu rotalarını listeler ve özel alan adları birincil URL olarak görünür.

| Bayrak | Uygulandığı yer | Açıklama |
|---|---|---|
| `--no-start` | `up` | `up()` çalıştırmadan bağlar ve hazırlar |
| `--no-wait` | `up` | Konteynerler başlar başlamaz döner. Sağlık denetimleri arka planda biter |
| `--unmount` | `down` | Ayrıca Docker daemon'unu durdurur ve depoyu bağlantıdan keser |
| `--skip-router-restart` | ikisi | Vekil sunucu rotalarını yenilemez |

`up()` sonrasında her HTTP servisi bağlantı kabul edene kadar yoklanır; böylece ilk istek bir vekil sunucu 502'siyle karşılaşmaz. Yoklama 15 saniye sonra bırakılır ve `--no-wait` onu atlar.

## Toplu işlemler

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` fork'ları da durdurur. `up --all` fork'ları yalnızca `--include-forks` ile başlatır ve dışarıda bıraktığı her birini, onu başlatan komutla birlikte belirtir.

| Bayrak | Açıklama |
|---|---|
| `--include-forks` | Yalnızca `up`: fork'ları da başlatır |
| `--dry-run` | Neler olacağını gösterir |
| `--parallel` | Yalnızca `up`: işlemleri paralel çalıştırır |
| `--concurrency <n>` | Yalnızca `up`: eşzamanlı en fazla işlem (varsayılan 3) |

## Compose'da gizli değerler

Fork'lar devraldığı için gerçek kimlik bilgilerini compose dosyalarından ve depodaki `.env` dosyalarından uzak tutun. [Depo gizli değerleri](/tr/docs/repositories-secrets) dağıtım sırasında enjekte edilir ve fork'lara kopyalanmaz.

## İlgili sayfalar

- [Rediaccfile yaşam döngüsü](/tr/docs/services-lifecycle): sağlık, onarım, zaman aşımları
- [Ayrıcalıklar ve yetenekler](/tr/docs/services-privileges)
- [Servis ağ iletişimi](/tr/docs/services-networking)
- [Açılışta otomatik başlatma](/tr/docs/services-autostart)
- [Ağ İletişimi](/tr/docs/networking) ve [CLI ve sunucu ajanı](/tr/docs/cli-and-server-agent)
