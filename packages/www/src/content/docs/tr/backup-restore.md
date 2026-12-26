---
title: "Yedekleme ve Geri Yükleme"
description: "Şifreli depoları, yalnızca değişen hücrelerin yüklendiği ve her anlık görüntünün doğrudan geri yüklendiği parça depolamaya anlık görüntüleyin ya da bir kopyayı başka bir makinede tutun."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: tr
sourceHash: "0d2da61a5cca09fd"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Yedekleme ve Geri Yükleme

Rediacc, şifreli depoları yedekler ve aynı makinede ya da farklı bir makinede geri yükler. Makineden çıkan şey şifreli veridir ve geri yüklemek için deponun yapılandırmadaki disk anahtarı gerekir.

İki bağımsız yol vardır. Bir yoldan yedeklenen depo, diğer yoldan yedeklenmiş sayılmaz.

| Yol | Komut | Kullanım |
|------|---------|-----|
| Parça depolamaya anlık görüntüler | `rdc backup snapshot` | Geriye gidilecek geçmiş. Ana yol |
| Başka bir makinedeki kopya | `rdc repo push`, `rdc repo pull` | Doğrudan denetlenen donanımda güncel durum. Bulut hesabı yok |

## Anlık görüntü alma

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

İlk çalıştırma yazılmış her hücreyi yükler. Sonraki çalıştırmalar yalnızca yedek deposunun zaten tutmadığı hücreleri yükler ve her anlık görüntü artım zinciri olmadan doğrudan geri yüklenir. Anlık görüntüler için makinenin ulaşabildiği bir hesap sunucusu ve lisanslı bir depo gerekir; bunlar olmadan komut, `--dry-run` dahil reddedilir. Bkz. [Anlık Görüntüler](/tr/docs/backup-restore-snapshots).

## Geri yükleme

`rdc backup restore`, bir yedeği canlı bir depoya dönüştürür. Parça depolama ve bir push'un makinede bıraktığı kopya için aynı komuttur.

**Kurtarmanın ilk kuralı:** Bir müşterinin tek kopyası üzerinde asla çalışmayın. Önce bir kopya alın ve yeni bir yere geri yükleyin.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Anlık görüntülerin tam kimliklerini `rdc backup manifests my-app -o json` ile listeleyin; tablo kısa bir biçim gösterir. Listede fork'larının ve daha önce bulunduğu makinelerin anlık görüntüleri de, her biri deposu ve makinesiyle birlikte yer alır.
2. Zaman noktasını, bir anlık görüntü kimliği veya bir RFC 3339 zamanı alan `--at` ile seçin. Bir zaman, bu deponun bu makineden alınmış, o zamandaki veya öncesindeki en yeni anlık görüntüsüne çözülür; öncesinde anlık görüntüsü olmayan bir zaman reddedilir. Geri yükleme, herhangi bir şey okumadan önce anlık görüntünün hangi depodan, hangi makineden ve hangi zamandan olduğunu söyler. Anlık görüntü fork gibi başka bir depoya aitse önce sorar, terminal yoksa durur.
3. Sonucu `--as` ile adlandırın. Yeni bir adla geri yükleme hiçbir şeyin üzerine yazmaz ve zaten var olan bir ad reddedilir.
4. Aktarımdan sonra depoyu dağıtmak için `--up` ekleyin.

Hiçbir şeyi yerleştirmeden önce geri yükleme, birleştirilmiş imajı yapılandırmadaki disk anahtarıyla deneme amaçlı açar. Başarısızlık hiçbir şey yerleştirmez ve indirmeyi yeniden deneme için hazırda tutar. `--allow-unopenable`, bir disk anahtarı değişikliğinden önceki imajı yerleştirir.

Rediacc'te saklanan gizli değerler geri yüklemeyle geri gelmez: `--up` seçeneğini kullanmayın, bunları `rdc repo secret set <repo> --key <KEY> --value - --current ""` ile yeniden ayarlayın, ardından depoyu `rdc repo up <repo>` ile başlatın. Bkz. [Depo gizli değerleri](/tr/docs/repositories-secrets).

| Bayrak | Etki |
|------|--------|
| `--from <storeId>` | Geri dönüş olmadan, adı verilen tek bir yedek deposunu okur. Bkz. [Yedekleme Hedefleri](/tr/docs/backup-destinations) |
| `--any-stream` | `--at` ile birlikte fork'ların ve diğer makinelerin yedeklerini de listeler ve hangisinin kullanılacağını sorar. Terminal yoksa komut listeyi gösterip durur; bir anlık görüntü kimliğiyle birlikte bu bayrak, başka bir deponun kastedildiğini onaylar |
| `--path <file-or-dir>` | `--at` ile yalnızca o yolu geri yükler |
| `--to <dir>` | `--path` ile nereye yerleştirileceği |
| `--no-seed` | Her parçayı yedek deposundan getirir; bu, yedek deposunun okunabilir olduğunu kanıtlar |
| `--salvage` | `--as` ile kayıp parçaların ötesine devam eder. Bkz. [Doğrulama ve onarım](/tr/docs/backup-restore-verify) |

[Yapılandırma depolama](/tr/docs/config-storage), disk anahtarını yeni bir makinede geri getirir.

Bir yedek yalnızca kendi deposunun disk anahtarıyla açılır ve hesap bu anahtara hiçbir zaman okunabilir biçimde sahip olmaz. Disk anahtarı, depoyu oluşturan iş istasyonunun yapılandırmasındadır.

- **Yapılandırma depolama ile.** `rdc auth login`, ardından `rdc vault enable` komutunu çalıştırın, yeni makineyi ekleyin ve geri yükleyin. Depolamayı bir kilit açma anahtarı veya kurtarma kodu açar.
- **Yapılandırma depolama olmadan.** Eski iş istasyonunun yapılandırma dosyasını veya o dosyanın bir yedeğini yapılandırma dizinine kopyalayın ve `--config <name>` ile belirtin. Hiçbir kopya kalmadıysa yedekleri kimse açamaz. `rdc vault enable`, kayıptan önce çalıştırılmış olması koşuluyla bu durumu önler.

## Saklama

Sunucu, anlık görüntüleri depo soy hattı başına bir saklama politikasına göre temizler. Bir tanesini `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4` ile tanımlayın. Kurallar, önizlemeler ve geciktirilmiş silme [Saklama ve depolama](/tr/docs/backup-restore-retention) sayfasındadır.

## Barındırılan yedek depolama

Portaldaki `/account/backup-storage` Depolama sayfası, barındırılan yedek kullanımını plan hakkına karşı ve onu kullanan depoları gösterir. Ücretsiz lisanslı bir makinenin barındırılan yedeği yoktur. Hakkın aşılması durumunda mevcut yedekler korunur ve kullanım düşene ya da plan büyüyene kadar yeni yüklemeler engellenir.

## Bu bölümde

- [Anlık görüntüler](/tr/docs/backup-restore-snapshots): nasıl çalıştıkları, maliyet ve sınırlar.
- [Soğuk anlık görüntüler](/tr/docs/backup-restore-cold): uygulama tutarlı çalıştırmalar.
- [Makineden makineye kopyalar](/tr/docs/backup-restore-machine-copy): push, pull ve taşıma.
- [Saklama ve depolama](/tr/docs/backup-restore-retention): politika, geciktirilmiş silme, kullanım.
- [Doğrulama ve onarım](/tr/docs/backup-restore-verify): basamaklar, disk anahtarı denetimi, kurtarma.
- [Kritik seviye yedekler](/tr/docs/backup-restore-critical): hedefler, kancalar, hücre boyutu.
- [Zamanlanmış yedekler](/tr/docs/backup-restore-schedules): stratejiler ve zamanlayıcılar.

## İlgili sayfalar

- [Yedekleme Hedefleri](/tr/docs/backup-destinations)
- [Yedek İndirme](/tr/docs/backup-download)
- [Temizleme](/tr/docs/pruning)
